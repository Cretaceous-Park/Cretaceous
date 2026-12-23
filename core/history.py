"""
打开历史（最近文件 / 最近工作区）持久化
===============================================================================
存放位置与 settings.json 同目录：
  Windows : %APPDATA%\\Cretaceous\\history.json

设计要点
  1. 只是"辅助记忆"，坏文件一律当空历史处理，绝不因为历史损坏启动不了
  2. 写不半截：先写 .json.tmp 再 os.replace
  3. 读取时顺手过滤掉已经不存在的路径，避免列出死链接
  4. 路径去重按 normcase(abspath)，Windows 下大小写不敏感
"""

import json
import os
import time
from pathlib import Path

from .settings import config_dir

# ========== 全局常量 ==========
MAX_FILES = 12        # 最多记多少个文件
MAX_WORKSPACES = 6    # 最多记多少个工作区

EMPTY = {"recentFiles": [], "recentWorkspaces": []}

MAX_SESSION_TABS = 20                    # 最多恢复多少个标签
MAX_BUFFER_CHARS = 256 * 1024            # 单个缓冲区内容上限（字符）

# ========== 函数 ==========
def history_path() -> Path:
    """返回历史文件路径（不保证存在）"""
    return config_dir() / "history.json"


def _key(path: str) -> str:
    """路径归一键：Windows 大小写不敏感，统一成小写绝对路径"""
    return os.path.normcase(os.path.abspath(path))

def session_path() -> Path:
    """返回会话快照文件路径（不保证存在）"""
    return config_dir() / "session.json"

# ========== 类 ==========
class HistoryStore:
    """最近打开记录：内存里维护一份，变更即落盘"""

    def __init__(self, path: Path | None = None):
        self.path = Path(path) if path else history_path()
        self._data = {"recentFiles": [], "recentWorkspaces": []}
        self.load()

    # ---------- 读写 ----------
    def load(self):
        """从磁盘读取；任何异常都回落到空历史"""
        try:
            raw = json.loads(self.path.read_text(encoding="utf-8"))
        except Exception:
            self._data = {"recentFiles": [], "recentWorkspaces": []}
            return
        self._data = self._sanitize(raw)

    @staticmethod
    def _sanitize(raw) -> dict:
        """把磁盘上的内容收敛成可信结构"""
        out = {"recentFiles": [], "recentWorkspaces": []}
        if not isinstance(raw, dict):
            return out

        for key, limit in (("recentFiles", MAX_FILES), ("recentWorkspaces", MAX_WORKSPACES)):
            items = raw.get(key)
            if not isinstance(items, list):
                continue
            seen = set()
            for item in items:
                if isinstance(item, str):          # 兼容只存路径的旧格式
                    item = {"path": item}
                if not isinstance(item, dict):
                    continue
                p = item.get("path")
                if not isinstance(p, str) or not p.strip():
                    continue
                k = _key(p)
                if k in seen:
                    continue
                seen.add(k)
                ts = item.get("ts")
                out[key].append({
                    "path": p,
                    "name": item.get("name") or Path(p).name,
                    "ts": int(ts) if isinstance(ts, (int, float)) else 0,
                })
                if len(out[key]) >= limit:
                    break
        return out

    def _flush(self):
        """原子写入：临时文件 + os.replace"""
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.path.with_name(self.path.name + ".tmp")
            tmp.write_text(json.dumps(self._data, ensure_ascii=False, indent=2), encoding="utf-8")
            os.replace(tmp, self.path)
        except Exception as e:
            print(f"[history] 写入失败: {e}")

    # ---------- 记录 ----------
    def _add(self, key: str, path: str, limit: int):
        try:
            p = str(Path(path))
        except Exception:
            return
        if not p:
            return
        k = _key(p)
        items = [i for i in self._data[key] if _key(i["path"]) != k]
        items.insert(0, {"path": p, "name": Path(p).name, "ts": int(time.time())})
        self._data[key] = items[:limit]
        self._flush()

    def add_file(self, path: str):
        """记录一个刚打开的文件（同路径会挪到最前）"""
        self._add("recentFiles", path, MAX_FILES)

    def add_workspace(self, path: str):
        """记录一个刚设置的工作区"""
        self._add("recentWorkspaces", path, MAX_WORKSPACES)

    def forget_file(self, path: str):
        """从最近文件里删掉一条（文件已被删除时用）；本来就没有则什么都不做"""
        try:
            k = _key(path)
        except Exception:
            return
        before = len(self._data["recentFiles"])
        self._data["recentFiles"] = [
            i for i in self._data["recentFiles"] if _key(i["path"]) != k
        ]
        if len(self._data["recentFiles"]) != before:
            self._flush()

    # ---------- 查询 ----------
    def get(self) -> dict:
        """返回给前端；顺手丢掉已经不存在的路径"""
        out = {"recentFiles": [], "recentWorkspaces": []}
        for key in ("recentFiles", "recentWorkspaces"):
            for item in self._data[key]:
                try:
                    if Path(item["path"]).exists():
                        out[key].append(dict(item))
                except Exception:
                    continue
        return out

    def clear(self):
        """清空历史"""
        self._data = {"recentFiles": [], "recentWorkspaces": []}
        self._flush()

class SessionStore:
    """上次退出时的标签页快照，供启动时恢复

    注意这里**不**过滤不存在的文件：恢复逻辑在前端，逐个读、读不到就跳过。
    这样即使文件被临时移走（比如 U 盘），快照本身也不会被悄悄丢掉。
    """

    def __init__(self, path: Path | None = None):
        self.path = Path(path) if path else session_path()
        self._data = {"workspace": None, "activeIndex": 0, "tabs": []}
        self.load()

    # ---------- 读写 ----------
    def load(self):
        try:
            raw = json.loads(self.path.read_text(encoding="utf-8"))
        except Exception:
            self._data = {"workspace": None, "activeIndex": 0, "tabs": []}
            return
        self._data = self._sanitize(raw)

    @staticmethod
    def _sanitize(raw) -> dict:
        out = {"workspace": None, "activeIndex": 0, "tabs": []}
        if not isinstance(raw, dict):
            return out

        ws = raw.get("workspace")
        if isinstance(ws, str) and ws.strip():
            out["workspace"] = ws

        try:
            idx = int(raw.get("activeIndex") or 0)
        except Exception:
            idx = 0
        out["activeIndex"] = max(0, idx)

        tabs = raw.get("tabs")
        if not isinstance(tabs, list):
            return out

        for item in tabs[:MAX_SESSION_TABS]:
            if not isinstance(item, dict):
                continue
            p = item.get("path")
            name = item.get("name")
            content = item.get("content")
            dirty = bool(item.get("dirty"))

            if isinstance(p, str) and p.strip():
                tab = {
                    "path": p,
                    "name": name if isinstance(name, str) and name else Path(p).name,
                    "dirty": dirty,
                }
                # 只有"有未保存修改"才带内容，且限制大小
                if dirty and isinstance(content, str) and len(content) <= MAX_BUFFER_CHARS:
                    tab["content"] = content
                out["tabs"].append(tab)
            elif isinstance(content, str):
                out["tabs"].append({
                    "name": name if isinstance(name, str) and name else "untitled",
                    "content": content[:MAX_BUFFER_CHARS],
                    "dirty": dirty,
                })

        if out["activeIndex"] >= len(out["tabs"]):
            out["activeIndex"] = max(0, len(out["tabs"]) - 1)
        return out

    def _flush(self):
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.path.with_name(self.path.name + ".tmp")
            tmp.write_text(json.dumps(self._data, ensure_ascii=False, indent=2), encoding="utf-8")
            os.replace(tmp, self.path)
        except Exception as e:
            print(f"[session] 写入失败: {e}")

    # ---------- 接口 ----------
    def get(self) -> dict:
        return self._data

    def save(self, data):
        self._data = self._sanitize(data)
        self._flush()

    def clear(self):
        self._data = {"workspace": None, "activeIndex": 0, "tabs": []}
        self._flush()

# ========== 自测 ==========
if __name__ == "__main__":
    import tempfile

    with tempfile.TemporaryDirectory() as td:
        p = Path(td) / "history.json"
        store = HistoryStore(p)
        me = Path(__file__).resolve()
        store.add_file(str(me))
        store.add_file(str(me))          # 重复应去重
        store.add_workspace(str(Path(td)))
        data = store.get()
        print("files:", [i["name"] for i in data["recentFiles"]])
        print("workspaces:", len(data["recentWorkspaces"]))
        print("文件存在:", p.exists())
        # 坏文件回落
        p.write_text("{ not json", encoding="utf-8")
        bad = HistoryStore(p)
        print("坏文件回落:", bad.get())
