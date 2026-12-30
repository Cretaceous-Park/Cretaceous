"""
用户设置持久化
===============================================================================
存放位置（按平台惯例，放在用户配置目录而不是程序目录，便于以后打包分发）：
  Windows : %APPDATA%\\Cretaceous\\settings.json
  macOS   : ~/Library/Application Support/Cretaceous/settings.json
  Linux   : $XDG_CONFIG_HOME/Cretaceous/settings.json（未设置则 ~/.config/...）

三条原则：
  1. 读不坏启动：文件缺失 / JSON 损坏 / 类型不对，一律回落到默认值；
     损坏的文件先备份成 settings.json.bak，不悄悄丢掉用户数据。
  2. 写不半截：先写临时文件再 os.replace，避免写到一半断电留下坏文件。
  3. 只认白名单：外部传进来的键必须在 DEFAULTS 里有，未知键直接丢弃，
     数值超范围夹紧。这样前端传脏数据也污染不了配置。
"""

import json
import os
import shutil
import sys
from pathlib import Path

# ========== 全局常量 ==========
# 默认设置。新增设置项只要往这里加一条，前后端都能自动认到。
DEFAULTS = {
    "editor": {
        "fontSize": 14,          # 编辑器字号（px）
        "tabSize": 2,            # Tab 宽度
        "wordWrap": True,        # 自动换行
        "lineNumbers": True,     # 显示行号（默认开：Lisp 里 goto line 是常用动作）
        "autoComplete": True,    # 输入时自动弹出补全
    },
    "ui": {
        "leftSidebarOpen": False,   # 启动时展开左栏
        "rightSidebarOpen": False,  # 启动时展开右栏
        "language": "auto",         # 界面语言：auto / zh-CN / en-US
    },
    "history": {
        "enabled": True,            # 记录最近打开的文件/文件夹（欢迎页 Recent 列表）
    },
    "session": {
        "enabled": True,            # 自动保存会话，下次启动还原上次开着的标签
    },
}

# 数值类设置的合法区间，越界就夹紧
LIMITS = {
    ("editor", "fontSize"): (10, 28),
    ("editor", "tabSize"): (1, 8),
}

# 枚举类设置：只认列表里的值，其他一律回落默认
ENUMS = {
    ("ui", "language"): ("auto", "zh-CN", "en-US"),
}

# ========== 函数 ==========
def config_dir() -> Path:
    """返回用户配置目录（不保证存在）"""
    if sys.platform == "win32":
        base = os.environ.get("APPDATA")
        if base:
            return Path(base) / "Cretaceous"
        return Path.home() / "AppData" / "Roaming" / "Cretaceous"
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "Cretaceous"
    base = os.environ.get("XDG_CONFIG_HOME")
    return (Path(base) if base else Path.home() / ".config") / "Cretaceous"


def settings_path() -> Path:
    """返回设置文件完整路径"""
    return config_dir() / "settings.json"


def defaults() -> dict:
    """返回一份默认设置的深拷贝"""
    return json.loads(json.dumps(DEFAULTS))


def sanitize(raw) -> dict:
    """把任意来源的数据收敛成合法设置"""
    raw = raw if isinstance(raw, dict) else {}
    out = {}

    for section, section_defaults in DEFAULTS.items():
        src = raw.get(section)
        src = src if isinstance(src, dict) else {}
        values = {}

        for key, default in section_defaults.items():
            value = src.get(key, default)

            if isinstance(default, bool):
                # 只认真正的布尔值，字符串 "false" 之类一律回默认
                values[key] = value if isinstance(value, bool) else default

            elif isinstance(default, int):
                lo, hi = LIMITS.get((section, key), (0, 100000))
                if isinstance(value, bool) or not isinstance(value, (int, float)):
                    values[key] = default
                else:
                    values[key] = max(lo, min(hi, int(value)))

            else:
                values[key] = value if isinstance(value, type(default)) else default
                allowed = ENUMS.get((section, key))
                if allowed and values[key] not in allowed:
                    values[key] = default

        out[section] = values

    return out


def merge(base: dict, patch) -> dict:
    """按 section 浅合并：只覆盖 patch 里出现的键"""
    result = {k: dict(v) for k, v in base.items()}
    if isinstance(patch, dict):
        for section, values in patch.items():
            if section in result and isinstance(values, dict):
                result[section].update(values)
    return result


# ========== 类 ==========
class SettingsStore:
    """设置读写器"""

    def __init__(self, path: Path = None):
        self.path = Path(path) if path else settings_path()
        self.data = self._load()

    # ---------- 内部 ----------
    def _load(self) -> dict:
        if not self.path.exists():
            return defaults()

        try:
            raw = json.loads(self.path.read_text(encoding="utf-8"))
        except Exception as e:
            print(f"[settings] 读取设置失败，改用默认值：{e}", file=sys.stderr)
            # 备份坏文件，方便用户或我们事后排查
            try:
                shutil.copy2(self.path, self.path.with_suffix(".json.bak"))
            except Exception:
                pass
            return defaults()

        return sanitize(raw)

    # ---------- 导出 ----------
    def get(self) -> dict:
        """当前设置（深拷贝，防止调用方改到内部状态）"""
        return json.loads(json.dumps(self.data))

    def save(self, patch) -> tuple:
        """合并并落盘，返回 (成功, 错误信息)"""
        merged = sanitize(merge(self.data, patch))
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.path.with_suffix(".json.tmp")
            tmp.write_text(
                json.dumps(merged, ensure_ascii=False, indent=2),
                encoding="utf-8",
            )
            os.replace(tmp, self.path)
        except Exception as e:
            return False, f"保存设置失败：{e}"

        self.data = merged
        return True, ""
