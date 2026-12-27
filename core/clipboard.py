"""
系统剪贴板读写。

Windows 上直接用 Win32 剪贴板 API（ctypes），不碰 tkinter。原因有两条：

  1. 打包时 tkinter 被排除在 EXCLUDES 之外是为了省体积（Tcl/Tk 一整座
     解释器加资源文件），一旦某条路径还依赖它，便携版就会在运行时抛
     ModuleNotFoundError —— 右键粘贴正是这条路径。
  2. 每次粘贴都新建一个 Tk 根窗口再销毁，要几百毫秒，右键菜单粘贴会顿一下。

其它平台没有这个约束，仍旧回退到 tkinter；tkinter 不可用时返回空字符串，
不抛异常（粘贴失败比让整个 API 调用崩掉好）。
"""

import sys

_CF_UNICODETEXT = 13
_GMEM_MOVEABLE = 0x0002


def _load_win32():
    import ctypes
    from ctypes import wintypes

    user32 = ctypes.WinDLL("user32", use_last_error=True)
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)

    user32.OpenClipboard.argtypes = [wintypes.HWND]
    user32.OpenClipboard.restype = wintypes.BOOL
    user32.CloseClipboard.argtypes = []
    user32.CloseClipboard.restype = wintypes.BOOL
    user32.EmptyClipboard.argtypes = []
    user32.EmptyClipboard.restype = wintypes.BOOL
    user32.GetClipboardData.argtypes = [wintypes.UINT]
    user32.GetClipboardData.restype = wintypes.HANDLE
    user32.SetClipboardData.argtypes = [wintypes.UINT, wintypes.HANDLE]
    user32.SetClipboardData.restype = wintypes.HANDLE

    kernel32.GlobalAlloc.argtypes = [wintypes.UINT, ctypes.c_size_t]
    kernel32.GlobalAlloc.restype = wintypes.HGLOBAL
    kernel32.GlobalLock.argtypes = [wintypes.HGLOBAL]
    kernel32.GlobalLock.restype = wintypes.LPVOID
    kernel32.GlobalUnlock.argtypes = [wintypes.HGLOBAL]
    kernel32.GlobalUnlock.restype = wintypes.BOOL
    kernel32.GlobalFree.argtypes = [wintypes.HGLOBAL]
    kernel32.GlobalFree.restype = wintypes.HGLOBAL

    return ctypes, user32, kernel32


def _win_open(user32, tries=10):
    """剪贴板是独占资源，别的进程开着就 Open 失败。短暂重试几次。"""
    import time

    for _ in range(tries):
        if user32.OpenClipboard(None):
            return True
        time.sleep(0.02)
    return False


def _get_win(user32, kernel32, ctypes):
    if not _win_open(user32):
        return ""
    try:
        handle = user32.GetClipboardData(_CF_UNICODETEXT)
        if not handle:
            return ""
        ptr = kernel32.GlobalLock(handle)
        if not ptr:
            return ""
        try:
            return ctypes.wstring_at(ptr)
        finally:
            kernel32.GlobalUnlock(handle)
    finally:
        user32.CloseClipboard()


def _set_win(user32, kernel32, ctypes, text):
    data = text.encode("utf-16-le") + b"\x00\x00"
    if not _win_open(user32):
        return False
    try:
        if not user32.EmptyClipboard():
            return False
        handle = kernel32.GlobalAlloc(_GMEM_MOVEABLE, len(data))
        if not handle:
            return False
        ptr = kernel32.GlobalLock(handle)
        if not ptr:
            kernel32.GlobalFree(handle)
            return False
        ctypes.memmove(ptr, data, len(data))
        kernel32.GlobalUnlock(handle)
        # SetClipboardData 成功后内存归系统所有，不能自己 GlobalFree
        if not user32.SetClipboardData(_CF_UNICODETEXT, handle):
            kernel32.GlobalFree(handle)
            return False
        return True
    finally:
        user32.CloseClipboard()


def get_text() -> str:
    """读取剪贴板文本；没有文本或平台不支持时返回空字符串。"""
    if sys.platform == "win32":
        try:
            ctypes, user32, kernel32 = _load_win32()
            return _get_win(user32, kernel32, ctypes)
        except Exception:
            return ""
    return _get_tk()


def set_text(text: str) -> bool:
    """写入剪贴板文本；成功返回 True。"""
    if sys.platform == "win32":
        try:
            ctypes, user32, kernel32 = _load_win32()
            return _set_win(user32, kernel32, ctypes, text)
        except Exception:
            return False
    return _set_tk(text)


# ---------- 非 Windows 回退 ----------

def _get_tk() -> str:
    try:
        import tkinter as tk
    except Exception:
        return ""
    try:
        root = tk.Tk()
        root.withdraw()
        try:
            text = root.clipboard_get()
        except tk.TclError:
            text = ""
        root.destroy()
        return text
    except Exception:
        return ""


def _set_tk(text: str) -> bool:
    try:
        import tkinter as tk
    except Exception:
        return False
    try:
        root = tk.Tk()
        root.withdraw()
        root.clipboard_clear()
        root.clipboard_append(text)
        root.update()
        root.destroy()
        return True
    except Exception:
        return False
