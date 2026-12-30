"""
Cretaceous IDE — 宿主进程入口。

职责：
  - 创建窗口与 WebView，加载 static/index.html
  - 按 rules/ 下的语言规则探测解释器，拉起对应的语言后端进程
  - 以「长度前缀 + Base64」的行协议与后端双向通信，转发执行结果与调试事件
  - 向前端暴露 pywebview API：文件系统、工作区、环境内省、ASDF、设置、历史、会话

语言后端位于 backends/，只用目标语言的标准库实现，不污染用户的解释器环境。
"""

import os
import sys
import time
from pathlib import Path

import webview

from core.config import RuleManager
from core.detector import InterpreterDetector
from core.session import ReplSession, SessionStatus
from core.file_manager import FileManager
from core.bridge import harden_api
from core.settings import SettingsStore, defaults
from core.history import HistoryStore, SessionStore
from core import clipboard as clipboard_io

# PyInstaller 的 --windowed 构建下 sys.stdout / sys.stderr 是 None，
# 任何 print 都会抛 AttributeError。这里兜住，日志静默丢弃。
for _stream in ("stdout", "stderr"):
    if getattr(sys, _stream) is None:
        setattr(sys, _stream, open(os.devnull, "w", encoding="utf-8"))

# ========== 类 ==========
class CretaceousAPI:
    """暴露给前端的Python API接口"""

    def __init__(self):

        # 初始化规则管理器，加载所有语言规则
        # 打包后资源随 exe 放在 sys._MEIPASS（onedir 布局下即 _internal/）
        base_dir = Path(getattr(sys, "_MEIPASS", Path(__file__).parent))  # 获取根目录
        self.rule_manager = RuleManager(base_dir / "rules")
        self.detector = InterpreterDetector()

        # 探测所有可用解释器
        self.available_interpreters = self.detector.detect_all(self.rule_manager.rules)

        # 会话管理：key 为规则 full_name，每种解释器最多一个实例
        self.sessions: dict[str, ReplSession] = {}
        self.active_session_id: str | None = None
        self._backend_dir = base_dir / "backends"
        # 默认工作区：用户桌面，后续迭代支持自定义选择
        # 桌面可能被 OneDrive 重定向、也可能不存在，兜底回用户目录
        _desktop = Path.home() / "Desktop"
        self._default_workspace = _desktop if _desktop.is_dir() else Path.home()
        self._window = None  # 窗口对象引用，用于向前端推送消息
        # 文件与工作区管理器
        self.file_manager = FileManager(self._default_workspace)
        # 用户设置（字号、Tab 宽、侧栏展开状态等）
        self.settings = SettingsStore()
        # 最近打开的文件 / 工作区（历史记录）
        self.history = HistoryStore()
        # 上次退出时的标签页快照（会话恢复）
        self.session_state = SessionStore()
        # 工作区文件索引缓存（快速打开 Ctrl+P 用）
        self._file_index = None

    # ---------- 历史记录（受设置里"文件历史"开关控制）----------
    def _history_enabled(self) -> bool:
        """设置里是否允许记录最近打开的文件/文件夹"""
        try:
            return bool(self.settings.data.get("history", {}).get("enabled", True))
        except Exception:
            return True

    def _record_file(self, path) -> None:
        if self._history_enabled():
            self.history.add_file(str(path))

    def _record_workspace(self, path) -> None:
        if self._history_enabled():
            self.history.add_workspace(str(path))

    # ---------- 内部方法 ----------
    def _on_repl_message(self, session_id: str, text: str):
        """会话消息回调：将后端返回推送到前端，携带会话ID"""
        if not self._window:
            return
        try:
            escaped = self._safe_js_string(text)
            js_code = f"window.onReplResult('{session_id}', '{escaped}')"
            self._window.evaluate_js(js_code)
        except Exception:
            pass

    def _on_debug_message(self, session_id: str, debug_data: dict):
        """调试事件回调：结构化推送到前端"""
        if not self._window:
            return
        try:
            import json
            data_str = json.dumps(debug_data, ensure_ascii=False)
            escaped = self._safe_js_string(data_str)
            self._window.evaluate_js(f"window.onDebugEvent('{session_id}', '{escaped}')")
        except Exception:
            pass

    def _get_active_session(self) -> ReplSession | None:
        """获取当前活动会话"""
        if not self.active_session_id:
            return None
        return self.sessions.get(self.active_session_id)

    def _sync_workspace_to_sessions(self):
        """将当前工作区同步到所有活跃会话"""
        ws = str(self.file_manager.workspace)
        for session in self.sessions.values():
            if session.status == SessionStatus.READY:
                try:
                    session.set_workspace(ws)
                except:
                    pass

    def _safe_js_string(self, text: str) -> str:
        """安全转义字符串，确保可安全嵌入 JS 单引号字符串中"""
        if not text:
            return ""
        # 按优先级转义特殊字符
        text = text.replace("\\", "\\\\")
        text = text.replace("'", "\\'")
        text = text.replace("\n", "\\n")
        text = text.replace("\r", "\\r")
        text = text.replace("\t", "\\t")
        return text

    # ---------- 导出方法 ----------
    def _set_window(self, window):
        """注入窗口对象，用于JS回调"""
        self._window = window

    def get_available_interpreters(self):
        """前端调用：获取当前系统可用的解释器列表"""
        result = []
        for full_name, path in self.available_interpreters.items():
            rule = self.rule_manager.get_rule_by_name(full_name)
            if rule:
                result.append({
                    "language": rule.language,
                    "interpreter": rule.interpreter,
                    "path": path,
                    "description": rule.description,
                    "capabilities": rule.capabilities,
                    "supported_extensions": rule.supported_extensions,
                    "editor": rule.editor or {}
                })
        return result

    def get_language_profiles(self) -> dict:
        """前端调用：按语言聚合编辑器配置（编辑器规则属于语言，不属于具体解释器）"""
        profiles = {}
        for rule in self.rule_manager.rules:
            language = rule.language
            if language in profiles:
                continue  # 同语言的多个解释器共用一份编辑器配置
            profiles[language] = {
                "language": language,
                "supported_extensions": rule.supported_extensions,
                "editor": rule.editor or {},
            }
        return {"success": True, "profiles": profiles}

    def list_sessions(self) -> dict:
        """获取所有会话状态列表"""
        result = []
        for full_name, session in self.sessions.items():
            rule = self.rule_manager.get_rule_by_name(full_name)
            result.append({
                "full_name": full_name,
                "language": rule.language if rule else "",
                "interpreter": rule.interpreter if rule else "",
                "status": session.status,
                "active": full_name == self.active_session_id
            })
        return {"success": True, "sessions": result}

    def set_active_session(self, full_name: str) -> dict:
        """切换活动会话"""
        if full_name not in self.sessions:
            return {"success": False, "message": "Session not found"}
        self.active_session_id = full_name
        return {"success": True}

    def stop_session(self, full_name: str) -> dict:
        """停止并移除指定会话"""
        if full_name not in self.sessions:
            return {"success": False, "message": "Session not found"}
        try:
            self.sessions[full_name].stop()
            del self.sessions[full_name]
            if self.active_session_id == full_name:
                remaining = list(self.sessions.keys())
                self.active_session_id = remaining[0] if remaining else None
            return {"success": True}
        except Exception as e:
            return {"success": False, "message": str(e)}

    def start_repl(self, rule_full_name: str) -> dict:
        """前端调用：启动指定解释器的REPL会话，每种解释器最多一个实例"""
        # 已存在则直接激活，不重复创建
        if rule_full_name in self.sessions:
            self.active_session_id = rule_full_name
            return {"success": True, "message": "Session already running", "already_exists": True}

        rule = self.rule_manager.get_rule_by_name(rule_full_name)
        if not rule:
            return {"success": False, "message": f"Rule not found: {rule_full_name}"}
        interpreter_path = self.available_interpreters.get(rule_full_name)
        if not interpreter_path:
            return {"success": False, "message": f"Interpreter not found: {rule_full_name}"}

        try:
            session = ReplSession(
                rule=rule,
                interpreter_path=interpreter_path,
                backend_dir=self._backend_dir,
                workspace=self.file_manager.workspace
            )
            # 绑定带会话ID的闭包回调，正确传递会话标识到前端
            session_id = rule_full_name
            session.message_callback = lambda text, sid=session_id: self._on_repl_message(sid, text)
            session.debug_callback = lambda data, sid=session_id: self._on_debug_message(sid, data)
            session.start()
            self.sessions[session_id] = session
            self.active_session_id = session_id
            return {"success": True, "message": "REPL started successfully"}
        except Exception as e:
            return {"success": False, "message": str(e)}

    def execute_code(self, code: str) -> dict:
        """发送代码执行，立即返回，结果通过onReplResult异步推送"""
        session = self._get_active_session()
        if not session or session.status != SessionStatus.READY:
            return {"success": False, "message": "No active REPL session"}
        try:
            session.execute(code)
            return {"success": True, "message": "Code submitted"}
        except Exception as e:
            return {"success": False, "message": str(e)}

    def send_input(self, text: str) -> dict:
        """向当前活动会话发送标准输入"""
        session = self._get_active_session()
        if not session or session.status != SessionStatus.READY:
            return {"success": False, "message": "No active REPL session"}
        try:
            session.send_input(text)
            return {"success": True, "message": "Input sent"}
        except Exception as e:
            return {"success": False, "message": str(e)}

    def interrupt_repl(self) -> dict:
        """中断当前活动会话"""
        session = self._get_active_session()
        if not session or session.status != SessionStatus.READY:
            return {"success": False, "message": "No active REPL session"}
        try:
            session.interrupt()
            return {"success": True, "result": "Interrupt signal sent"}
        except Exception as e:
            return {"success": False, "message": str(e)}

    def restart_repl(self) -> dict:
        """重启当前活动会话"""
        session = self._get_active_session()
        if not session:
            return {"success": False, "message": "No active REPL session"}
        try:
            session.restart()
            return {"success": True, "message": "REPL restarted successfully"}
        except Exception as e:
            return {"success": False, "message": str(e)}

    def select_workspace_folder(self) -> dict:
        """前端调用：弹出目录选择框，设置当前工作区"""
        if not self._window:
            return {"success": False, "message": "Window not ready"}

        result = self._window.create_file_dialog(webview.FileDialog.FOLDER)

        if not result:
            return {"success": False, "message": "Cancelled"}
        folder = Path(result[0])

        success = self.file_manager.set_workspace(folder)
        if success:
            self._record_workspace(self.file_manager.workspace)
            self._sync_workspace_to_sessions()
            return {"success": True, "workspace": str(self.file_manager.workspace)}
        else:
            return {"success": False, "message": "Invalid workspace folder"}

    def open_code_file(self) -> dict:
        """前端调用：弹出文件选择框，读取代码文件内容"""
        if not self._window:
            return {"success": False, "message": "Window not ready"}

        # 从所有语言规则自动生成文件过滤器
        exts = self.rule_manager.get_all_supported_extensions()
        ext_pattern = ";".join(f"*{ext}" for ext in exts)

        file_types = [
            f"Code Files ({ext_pattern})",
            "All Files (*.*)"
        ]

        result = self._window.create_file_dialog(
            webview.FileDialog.OPEN,
            file_types=file_types
        )

        if not result:
            return {"success": False, "message": "Cancelled"}

        file_path = Path(result[0])

        success, content, err = self.file_manager.read_file(file_path)
        if success:
            self._record_file(file_path)
            return {
                "success": True,
                "path": str(file_path),
                "name": file_path.name,
                "content": content
            }
        else:
            return {"success": False, "message": err}

    def list_directory(self, dir_path: str = None) -> dict:
        """遍历目录，返回文件节点列表；失败时携带错误信息"""
        nodes, err = self.file_manager.list_directory(dir_path)

        if err:
            return {"success": False, "message": err, "files": []}

        return {
            "success": True,
            "files": [
                {"name": n.name, "path": n.path, "is_dir": n.is_dir}
                for n in nodes
            ]
        }

    def index_workspace_files(self, max_files: int = 4000, refresh: bool = False) -> dict:
        """前端调用：扫描工作区文件索引（快速打开 Ctrl+P 用）

        5 秒内重复调用走缓存，连续敲键盘不会反复打盘；传 refresh=True 强制重扫。
        """
        root = str(self.file_manager.workspace)
        try:
            limit = max(1, min(int(max_files), 20000))
        except (TypeError, ValueError):
            limit = 4000

        cached = self._file_index
        now = time.time()
        if (not refresh and cached and cached.get("root") == root
                and now - cached.get("at", 0) < 5):
            payload = dict(cached["payload"])
            payload["cached"] = True
            return payload

        files, truncated = self.file_manager.index_files(root=root, max_files=limit)
        payload = {
            "success": True,
            "root": root,
            "files": files,
            "count": len(files),
            "truncated": truncated,
            "cached": False,
        }
        self._file_index = {"root": root, "at": now, "payload": payload}
        return payload

    def save_file(self, file_path: str, content: str) -> dict:
        """保存文件内容"""
        success, err = self.file_manager.save_file(file_path, content)
        return {"success": success, "message": err}

    def create_file(self, parent_dir: str, name: str) -> dict:
        """新建文件"""
        success, err = self.file_manager.create_file(parent_dir, name)
        return {"success": success, "message": err}

    def create_directory(self, parent_dir: str, name: str) -> dict:
        """新建文件夹"""
        success, err = self.file_manager.create_directory(parent_dir, name)
        return {"success": success, "message": err}

    def delete_file(self, path: str) -> dict:
        """删除文件或文件夹"""
        success, err = self.file_manager.delete(path)
        return {"success": success, "message": err}

    def rename_file(self, path: str, new_name: str) -> dict:
        """重命名文件或文件夹"""
        success, err = self.file_manager.rename(path, new_name)
        return {"success": success, "message": err}

    def copy_file(self, path: str) -> dict:
        """复制文件到剪贴板"""
        self.file_manager.copy_to_clipboard(path, is_cut=False)
        return {"success": True, "message": "Copied"}

    def cut_file(self, path: str) -> dict:
        """剪切文件到剪贴板"""
        self.file_manager.copy_to_clipboard(path, is_cut=True)
        return {"success": True, "message": "Cut"}

    def paste_file(self, target_dir: str) -> dict:
        """粘贴文件到目标目录"""
        success, err = self.file_manager.paste_from_clipboard(target_dir)
        return {"success": success, "message": err}

    def set_workspace_from_file(self, file_path: str) -> dict:
        """将当前文件所在目录设为工作区"""
        success = self.file_manager.set_workspace_from_file(file_path)
        if success:
            self._record_workspace(self.file_manager.workspace)
            self._sync_workspace_to_sessions()
            return {"success": True, "workspace": str(self.file_manager.workspace)}
        else:
            return {"success": False, "message": "Failed to set workspace"}

    def get_workspace(self) -> dict:
        """获取当前工作区路径"""
        return {"success": True, "workspace": str(self.file_manager.workspace)}

    def get_history(self) -> dict:
        """前端调用：最近打开的文件与工作区（已过滤掉不存在的路径）"""
        return {"success": True, "history": self.history.get()}

    def get_session(self) -> dict:
        """前端调用：取上次退出时的标签页快照"""
        return {"success": True, "session": self.session_state.get()}

    def save_session(self, data: dict) -> dict:
        """前端调用：保存当前标签页快照（内容会过白名单与大小检查）"""
        self.session_state.save(data)
        return {"success": True}

    def clear_session(self) -> dict:
        """前端调用：丢弃会话快照（下次启动就是干净状态）"""
        self.session_state.clear()
        return {"success": True}
    
    def clear_history(self) -> dict:
        """前端调用：清空历史记录"""
        self.history.clear()
        return {"success": True}

    def read_file_by_path(self, file_path: str) -> dict:
        """前端调用：按指定路径读取文件内容

        文件可能在 IDE 开着的时候被删掉/被挪走，这里显式判定一次，
        让前端能区分"文件没了"（notFound）和"读取出错"（io），
        而不是只拿到一句英文异常去猜。
        """
        try:
            path = Path(file_path)
            if not path.exists():
                return {
                    "success": False,
                    "notFound": True,
                    "message": f"File not found: {path}",
                }
            if path.is_dir():
                return {
                    "success": False,
                    "notFound": False,
                    "message": f"Not a file: {path}",
                }
        except OSError as e:
            return {"success": False, "notFound": False, "message": str(e)}

        success, content, err = self.file_manager.read_file(file_path)
        if success:
            self._record_file(file_path)
            path = Path(file_path)
            return {
                "success": True,
                "path": str(path),
                "name": path.name,
                "content": content
            }
        return {"success": False, "notFound": False, "message": err}

    def forget_history_file(self, file_path: str) -> dict:
        """前端调用：删掉一条已失效的最近打开记录"""
        self.history.forget_file(file_path)
        return {"success": True, "history": self.history.get()}

    def save_file_dialog(self) -> dict:
        """前端调用：弹出保存文件对话框"""
        if not self._window:
            return {"success": False, "message": "Window not ready"}
        exts = self.rule_manager.get_all_supported_extensions()
        ext_pattern = ";".join(f"*{ext}" for ext in exts)
        file_types = [
            f"Code Files ({ext_pattern})",
            "All Files (*.*)"
        ]
        result = self._window.create_file_dialog(
            webview.FileDialog.SAVE,
            file_types=file_types
        )
        if not result:
            return {"success": False, "message": "Cancelled"}
        return {"success": True, "path": result[0]}

    def get_available_drives(self) -> dict:
        """获取系统可用盘符列表（Windows专用）"""
        drives = self.file_manager.get_available_drives()
        return {"success": True, "drives": drives}

    def get_clipboard_text(self) -> dict:
        """读取系统剪贴板文本，绕过浏览器权限提示"""
        # 走 core/clipboard.py 的 Win32 实现：便携版里 tkinter 被排除，
        # 用它会在右键粘贴时抛 ModuleNotFoundError；而且每次粘贴都建一个
        # Tk 根窗口要几百毫秒，菜单会明显顿一下。
        return {"success": True, "text": clipboard_io.get_text()}

    def set_clipboard_text(self, text: str) -> dict:
        """写入文本到系统剪贴板"""
        return {"success": True, "ok": clipboard_io.set_text(text)}

    def set_window_title(self, title: str) -> dict:
        """前端调用：把窗口标题改成当前文件（pywebview 不会自己跟随页面标题）"""
        if not self._window:
            return {"success": False, "message": "window not ready"}
        try:
            self._window.title = str(title or "Cretaceous IDE")
            return {"success": True}
        except Exception as e:
            return {"success": False, "message": str(e)}

    def env_list_packages(self) -> dict:
        """获取所有包列表"""
        session = self._get_active_session()
        if not session:
            return {"success": False, "message": "No active session"}
        try:
            data = session.env_query("LIST_PACKAGES")
            return {"success": True, "packages": data}
        except Exception as e:
            return {"success": False, "message": str(e)}

    def env_list_symbols(self, package: str) -> dict:
        """获取指定包的符号列表"""
        session = self._get_active_session()
        if not session:
            return {"success": False, "message": "No active session"}
        try:
            data = session.env_query("LIST_SYMBOLS", [package])
            return {"success": True, "symbols": data}
        except Exception as e:
            return {"success": False, "message": str(e)}

    def env_symbol_info(self, package: str, symbol: str) -> dict:
        """获取符号详细信息"""
        session = self._get_active_session()
        if not session:
            return {"success": False, "message": "No active session"}
        try:
            data = session.env_query("SYMBOL_INFO", [package, symbol])
            return {"success": True, "info": data}
        except Exception as e:
            return {"success": False, "message": str(e)}

    def debug_action(self, error_id: str, restart_name: str) -> dict:
        """前端调用：执行调试重启动作"""
        session = self._get_active_session()
        if not session:
            return {"success": False, "message": "No active session"}
        try:
            session.debug_action(error_id, restart_name)
            return {"success": True}
        except Exception as e:
            return {"success": False, "message": str(e)}

    def asdf_list_systems(self) -> dict:
        """获取已加载的ASDF系统列表"""
        session = self._get_active_session()
        if not session:
            return {"success": False, "message": "No active session"}
        try:
            data = session.asdf_query("LIST_SYSTEMS")
            return {"success": True, "systems": data}
        except Exception as e:
            return {"success": False, "message": str(e)}
    
    def asdf_load_system(self, system_name: str) -> dict:
        """加载指定ASDF系统"""
        session = self._get_active_session()
        if not session:
            return {"success": False, "message": "No active session"}
        try:
            result = session.asdf_query("LOAD_SYSTEM", [system_name])
            return {"success": result.get("success") == "true",
                    "message": result.get("message", "")}
        except Exception as e:
            return {"success": False, "message": str(e)}
    
    def asdf_load_asd_file(self, file_path: str) -> dict:
        """加载指定.asd文件"""
        session = self._get_active_session()
        if not session:
            return {"success": False, "message": "No active session"}
        try:
            result = session.asdf_query("LOAD_ASD_FILE", [file_path])
            return {"success": result.get("success") == "true",
                    "message": result.get("message", "")}
        except Exception as e:
            return {"success": False, "message": str(e)}

    def get_settings(self) -> dict:
        """前端调用：读取用户设置（缺项已补默认值）"""
        return {
            "success": True,
            "settings": self.settings.get(),
            "path": str(self.settings.path),
        }

    def save_settings(self, data: dict) -> dict:
        """前端调用：保存设置。只认白名单键，类型不符回默认值，数值越界夹紧"""
        ok, err = self.settings.save(data)
        if not ok:
            return {"success": False, "message": err}
        return {"success": True, "settings": self.settings.get()}

    def get_settings_defaults(self) -> dict:
        """前端调用：取一份默认设置，供 Restore Defaults 预填表单"""
        return {"success": True, "settings": defaults()}

    
    def open_external_url(self, url: str) -> dict:
        """前端调用：用系统默认浏览器打开链接（只允许 http/https）"""
        import webbrowser
        if not isinstance(url, str) or not url.lower().startswith(("http://", "https://")):
            return {"success": False, "message": "Only http/https URLs are allowed"}
        try:
            opened = webbrowser.open(url)
            return {"success": bool(opened), "message": "" if opened else "No browser available"}
        except Exception as e:
            return {"success": False, "message": str(e)}

# ========== 函数 ==========
def get_static_path():
    """获取前端静态资源路径，兼容开发与打包环境"""
    if getattr(sys, "frozen", False):
        # PyInstaller打包后的运行环境
        base_path = Path(sys._MEIPASS)
    else:
        # 开发环境
        base_path = Path(__file__).parent
    return base_path / "static" / "index.html"


# ========== 运行 ==========
if __name__ == "__main__":
    api = CretaceousAPI()
    harden_api(api)
    window = webview.create_window(
        "Cretaceous IDE",
        url=str(get_static_path()),
        js_api=api,
        width=1200,
        height=800,
        min_size=(800, 600)
    )
    api._set_window(window)
    # 需要前端开发者工具时设置环境变量 CRETACEOUS_DEBUG=1 再启动
    debug = os.environ.get("CRETACEOUS_DEBUG") == "1"
    gui = 'edgechromium' if sys.platform == 'win32' else None
    webview.start(debug=debug, gui=gui)

