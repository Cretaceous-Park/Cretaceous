"""
Cretaceous 后端调用统一出口。

约定
----
所有暴露给前端的 API 方法：
  - 成功：原样返回（dict / list / str 都可以，前端拿到什么就是什么）
  - 失败：{"success": False, "message": "...", "kind": "api" | "unexpected"}

harden_api(api) 在每个公开方法外面套一层兜底，把未捕获异常转成上面的
失败结构，同时把完整 traceback 打到 stderr，避免"界面没反应、后端也没
打印"的哑失败。
"""

from __future__ import annotations

import functools
import sys
import traceback

# ========== 全局常量 ==========
__all__ = ["ApiError", "expose", "harden_api"]

# ========== 类 ==========
class ApiError(Exception):
    """可预期的业务错误。message 会原样展示给用户，且不打印 traceback。"""

    def __init__(self, message: str, **extra):
        super().__init__(message)

        self.message = message
        self.extra = extra

# ========== 函数 ==========
def _payload(exc: Exception) -> dict:
    if isinstance(exc, ApiError):
        payload = {"success": False, "message": exc.message, "kind": "api"}
        payload.update(exc.extra)
        return payload

    tb_lines = traceback.format_exc().strip().splitlines()
    return {
        "success": False,
        "message": "{}: {}".format(type(exc).__name__, exc),
        "kind": "unexpected",
        "detail": "\n".join(tb_lines[-8:]),
    }

def _log(name: str, exc: Exception) -> None:
    if isinstance(exc, ApiError):
        print("[api] {} 业务错误: {}".format(name, exc.message), file=sys.stderr)
        return
    print("[api] {} 未捕获异常:".format(name), file=sys.stderr)
    traceback.print_exc(file=sys.stderr)

def expose(fn):
    """单方法兜底装饰器。想对某个方法精确控制时可以显式加上。"""

    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        try:
            return fn(*args, **kwargs)
        except Exception as exc:  # noqa: BLE001
            _log(getattr(fn, "__name__", "?"), exc)
            return _payload(exc)

    return wrapper

def _wrap(bound, name: str):
    @functools.wraps(bound)
    def wrapper(*args, **kwargs):
        try:
            return bound(*args, **kwargs)
        except Exception as exc:  # noqa: BLE001
            _log(name, exc)
            return _payload(exc)

    return wrapper

def harden_api(api_obj, skip=("set_window",)):
    """
    给整个 API 实例套兜底，就地替换实例方法并返回同一个对象。

    main.py 里只需要在 create_window 之前调用一次，40 多个方法一个都不用改。
    幂等：重复调用不会套两层。
    """
    if getattr(api_obj, "_bridge_hardened", False):
        return api_obj

    wrapped = 0
    for name in dir(api_obj):
        if name.startswith("_") or name in skip:
            continue
        try:
            attr = getattr(api_obj, name)
        except Exception:  # noqa: BLE001  property 之类取值出错就跳过
            continue
        if not callable(attr):
            continue
        setattr(api_obj, name, _wrap(attr, name))
        wrapped += 1

    try:
        api_obj._bridge_hardened = True
    except Exception:  # noqa: BLE001
        pass

    print("[bridge] 已加固 {} 个后端方法".format(wrapped), file=sys.stderr)
    return api_obj