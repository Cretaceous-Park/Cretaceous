import base64
import socket
import subprocess
import threading
import json
from dataclasses import dataclass
from pathlib import Path

from .config import LanguageRule


# ========== 类 ==========
@dataclass
class SessionStatus:
    """会话状态枚举"""

    IDLE = "idle"
    STARTING = "starting"
    READY = "ready"
    ERROR = "error"
    CLOSED = "closed"


class ReplSession:
    """单个REPL会话：管理解释器进程与后端TCP连接"""

    def __init__(self, rule: LanguageRule, interpreter_path: str, backend_dir: Path, workspace: Path):
        self.rule = rule  # 当前REPL规则
        self.interpreter_path = interpreter_path  # 解释器路径
        self.backend_script = backend_dir / rule.backend_file  # 后端脚本
        self.workspace = workspace  # 工作区路径

        self.status = SessionStatus.IDLE  # 状态

        self._process: subprocess.Popen | None = None  # 当前进程
        self._socket: socket.socket | None = None  # 当前连接
        self._port: int | None = None  # 当前端口
        self._stdout_thread: threading.Thread | None = None  # 当前输出线程
        self._listener_thread: threading.Thread | None = None  # 消息监听线程
        self._port_detected = threading.Event()  # 探测的端口
        self._running = False  # 监听线程运行标记

        self.message_callback = None  # 消息回调函数，接收后端返回文本

        self._env_result = None # 环境查询结果
        self._env_event = threading.Event()
        # env_query 是"一个请求一个等待槽位"的同步通道，而 js_api 是多线程调用的，
        # 并发请求会互相覆盖结果（后到的请求读走别人先回的数据），必须串行化。
        self._env_lock = threading.Lock()

        self.debug_callback = None # 调试事件回调

        # ---------- 特殊功能支持 ----------
        self._asdf_result = None
        self._asdf_event = threading.Event()
        self._asdf_lock = threading.Lock()


    # ---------- 内部方法 ----------
    def _read_stdout(self):
        """后台线程读取解释器标准输出，捕获后端端口号"""
        if not self._process or not self._process.stdout:
            return

        for line in self._process.stdout:
            line = line.strip()
            if line.startswith("CRETACEOUS_PORT:"):
                self._port = int(line.split(":")[1])
                self._port_detected.set()
            # 其他输出可后续接入日志系统

    def _connect_backend(self):
        """与后端TCP服务建立连接"""
        self._socket = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        self._socket.connect(("127.0.0.1", self._port))
        self._socket.settimeout(0.5)  # 短超时，便于监听线程循环检测退出标记

    def _message_listener(self):
        """后台监听线程：持续接收后端消息，通过回调推送出去"""
        buffer = b""
        while self._running and self._socket:
            try:
                chunk = self._socket.recv(4096)
                if not chunk:
                    break
                buffer += chunk
                # 按行解析完整消息
                while b"\n" in buffer:
                    line, buffer = buffer.split(b"\n", 1)
                    encoded_result = line.decode("utf-8").strip()
                    if not encoded_result:
                        continue
                    
                    # 单条消息处理全部包裹异常捕获，避免单条坏消息废掉整个会话
                    try:
                        result_text = base64.b64decode(encoded_result).decode("utf-8")
                        
                        # 环境查询结果单独走同步通道
                        if result_text.startswith("ENV_RESULT|"):
                            self._env_result = result_text[len("ENV_RESULT|"):]
                            self._env_event.set()
                            continue

                        # ASDF 查询结果单独走同步通道
                        if result_text.startswith("ASDF_RESULT|"):
                            self._asdf_result = result_text[len("ASDF_RESULT|"):]
                            self._asdf_event.set()
                            continue
                        
                        # 调试事件单独走回调通道
                        if result_text.startswith("DEBUG_EVENT|"):
                            debug_data = result_text[len("DEBUG_EVENT|"):]
                            if self.debug_callback:
                                try:
                                    import json
                                    self.debug_callback(json.loads(debug_data))
                                except:
                                    pass
                            continue
                        
                        # 普通输出走回调
                        if self.message_callback:
                            self.message_callback(result_text)
                    except Exception:
                        # 单条消息解析/处理失败，直接跳过，继续下一条
                        continue
                        
            except socket.timeout:
                # 超时是正常的，继续循环检测退出标记
                continue
            except Exception:
                # socket 层面致命错误才退出循环
                break


    # ---------- 导出方法 ----------
    def start(self):
        """启动解释器进程并等待后端服务就绪"""
        if self.status != SessionStatus.IDLE:
            return

        self.status = SessionStatus.STARTING

        # 构造启动命令，加载后端脚本
        cmd = [self.interpreter_path]
        cmd.extend(self.rule.startup_args)  # 解释器原生参数前置，确保被解释器识别
        # 脚本加载参数 + 脚本路径
        cmd.extend(self.rule.load_script_args)
        cmd.append(str(self.backend_script))

        try:
            # 启动子进程，工作目录设为工作区根目录
            self._process = subprocess.Popen(
                cmd,
                cwd=str(self.workspace),
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                # Windows 下隐藏控制台窗口；该常量只在 Windows 存在，其它平台传 0
                creationflags=(subprocess.CREATE_NO_WINDOW
                               if hasattr(subprocess, "CREATE_NO_WINDOW") else 0)
            )
        except Exception as e:
            self.status = SessionStatus.ERROR
            raise RuntimeError(f"Failed to start session: {e}")

        # 启动后台线程读取stdout，捕获端口号
        self._stdout_thread = threading.Thread(target=self._read_stdout, daemon=True)
        self._stdout_thread.start()

        # 等待端口探测完成，超时5秒
        if not self._port_detected.wait(timeout=5):
            self.stop()
            self.status = SessionStatus.ERROR
            raise RuntimeError("Backend service start timeout")

        # 建立TCP连接并启动消息监听线程
        self._connect_backend()
        self._running = True
        self._listener_thread = threading.Thread(target=self._message_listener, daemon=True)
        self._listener_thread.start()
        self.status = SessionStatus.READY

    def execute(self, code: str):
        """
        发送代码到后端执行，立即返回，结果通过回调异步推送
        协议格式：指令|长度\n内容(Base64)
        """
        if self.status != SessionStatus.READY or not self._socket:
            raise RuntimeError("Session is not ready")
        encoded = base64.b64encode(code.encode("utf-8")).decode("ascii")
        length = len(encoded)
        command = f"EXEC|{length}\n{encoded}\n"
        self._socket.sendall(command.encode("utf-8"))

    def send_input(self, text: str):
        """向解释器标准输入发送数据，支持read/read-line"""
        if self.status != SessionStatus.READY or not self._socket:
            raise RuntimeError("Session is not ready")

        encoded = base64.b64encode(text.encode("utf-8")).decode("ascii")
        length = len(encoded)
        command = f"INPUT|{length}\n{encoded}\n"
        self._socket.sendall(command.encode("utf-8"))

    def interrupt(self) -> None:
        """中断当前正在执行的代码"""
        if self.status != SessionStatus.READY or not self._socket:
            raise RuntimeError("Session is not ready")
        command = "INTERRUPT|0\n\n"
        self._socket.sendall(command.encode("utf-8"))

    def stop(self):
        """关闭连接，终止解释器进程"""
        self._running = False

        if self._socket:
            try:
                self._socket.close()
            except:
                pass
            self._socket = None

        if self._process:
            try:
                self._process.terminate()
                self._process.wait(timeout=2)
            except:
                self._process.kill()
            self._process = None

        self.status = SessionStatus.CLOSED

    def restart(self):
        """重启当前解释器会话，保留会话对象复用"""
        self.stop()
        self.status = SessionStatus.IDLE
        self._port = None
        self._port_detected.clear()
        self.start()

    def set_workspace(self, path: str):
        """同步修改后端解释器的工作目录"""
        if self.status != SessionStatus.READY or not self._socket:
            raise RuntimeError("Session is not ready")

        encoded = base64.b64encode(path.encode("utf-8")).decode("ascii")
        length = len(encoded)
        command = f"SET_WORKSPACE|{length}\n{encoded}\n"
        self._socket.sendall(command.encode("utf-8"))
        self.workspace = Path(path).resolve()

    def env_query(self, command: str, params: list[str] = None) -> dict:
        """同步环境查询，返回结构化结果

        这是"一个请求一个等待槽位"的同步通道（_env_event / _env_result 各只有一份），
        而 js_api 是多线程调用的：两个请求并发进来会互相覆盖槽位，
        先回来的结果被后发的请求读走，另一份数据直接丢失。
        因此整段收发必须持锁，天然变成串行队列。
        """
        if self.status != SessionStatus.READY or not self._socket:
            raise RuntimeError("Session is not ready")

        params = params or []
        payload = "|".join([command] + params)
        encoded = base64.b64encode(payload.encode("utf-8")).decode("ascii")
        length = len(encoded)
        cmd = f"ENV|{length}\n{encoded}\n"

        with self._env_lock:
            self._env_event.clear()
            self._env_result = None
            self._socket.sendall(cmd.encode("utf-8"))

            if not self._env_event.wait(timeout=10):
                raise RuntimeError("Environment query timeout")

            result = self._env_result

        if result is None:
            return {}
        try:
            return json.loads(result)
        except json.JSONDecodeError:
            return {}

    def debug_action(self, error_id: str, restart_name: str):
        """发送调试重启动作到后端"""
        if self.status != SessionStatus.READY or not self._socket:
            raise RuntimeError("Session is not ready")
        payload = f"{error_id}|{restart_name}"
        encoded = base64.b64encode(payload.encode("utf-8")).decode("ascii")
        length = len(encoded)
        cmd = f"DEBUG|{length}\n{encoded}\n"
        self._socket.sendall(cmd.encode("utf-8"))

    def asdf_query(self, command: str, params: list[str] = None) -> dict:
        """同步 ASDF 操作，返回结构化结果

        与 env_query 同理：槽位只有一份，必须持锁串行。
        """
        if self.status != SessionStatus.READY or not self._socket:
            raise RuntimeError("Session is not ready")

        params = params or []
        payload = "|".join([command] + params)
        encoded = base64.b64encode(payload.encode("utf-8")).decode("ascii")
        length = len(encoded)
        cmd = f"ASDF|{length}\n{encoded}\n"

        with self._asdf_lock:
            self._asdf_event.clear()
            self._asdf_result = None
            self._socket.sendall(cmd.encode("utf-8"))

            if not self._asdf_event.wait(timeout=30):  # ASDF 加载可能较慢
                raise RuntimeError("ASDF operation timeout")

            result = self._asdf_result

        if result is None:
            return {}
        try:
            return json.loads(result)
        except json.JSONDecodeError:
            return {}
