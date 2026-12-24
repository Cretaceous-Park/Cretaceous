#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
构建 Cretaceous 的 Windows 便携版（PyInstaller onedir + zip）。

用法：
    python build_win.py                # 打包 + 打 zip
    python build_win.py --no-zip       # 只打包，不打 zip
    python build_win.py --console      # 带控制台构建，排障用（能看到 traceback）
    python build_win.py --test         # 打包后启动一次，确认进程能活过 8 秒
    python build_win.py --clean-only   # 只清理 build/ dist/

产物：
    dist/Cretaceous/                      可直接运行的目录
    dist/Cretaceous-<version>-win64.zip   分发用压缩包

刻意的取舍：
  - onedir 而不是 onefile。onefile 每次启动都要把几十 MB 解到临时目录，
    冷启动慢好几秒，对 IDE 是每天要忍受的体验成本。
  - 不内置 SBCL。同一份构建将来要驱动 ECL 或别的方言，
    把一种解释器塞进分发包等于把这个决定永久定死。
"""
import os
import re
import shutil
import subprocess
import sys
import time
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
APP_NAME = "Cretaceous"
DIST = ROOT / "dist"
BUILD = ROOT / "build"

# 随包一起分发的静态资源目录（相对项目根 → 包内目标）
DATA_DIRS = ["static", "rules", "backends"]

# 明显用不到、又会显著増加体积的模块
EXCLUDES = [
    "tkinter", "unittest", "pydoc_data",
    "PIL", "numpy", "pandas", "matplotlib", "scipy",
    "PyQt5", "PyQt6", "PySide2", "PySide6", "wx",
    "IPython", "pytest", "notebook",
]

# 放进发布包根目录的文档（GPL 分发要求附许可）
EXTRA_DOCS = ["LICENSE", "README.md", "README.zh-CN.md", "THIRD-PARTY-NOTICES.md", "docs/MANUAL.md"]


def read_version() -> str:
    """从唯一来源 pages.js 读版本号，避免包里包外不一致。"""
    page = ROOT / "static" / "js" / "core" / "pages.js"
    try:
        text = page.read_text(encoding="utf-8")
        m = re.search(r"const VERSION\s*=\s*'([^']+)'", text)
        if m:
            return m.group(1)
    except OSError:
        pass
    return "0.0.0"


def pick_python() -> Path:
    """优先用项目 venv 的解释器，保证依赖集合和开发时一致。"""
    for cand in (ROOT / "venv" / "Scripts" / "python.exe", ROOT / "venv" / "bin" / "python"):
        if cand.exists():
            return cand
    return Path(sys.executable)


def human(n: int) -> str:
    for unit in ("B", "KB", "MB", "GB"):
        if n < 1024 or unit == "GB":
            return "%.1f %s" % (n, unit)
        n /= 1024.0
    return str(n)


def dir_size(path: Path) -> int:
    return sum(f.stat().st_size for f in path.rglob("*") if f.is_file())


def clean():
    for d in (DIST, BUILD):
        if d.exists():
            print("  清理 " + str(d))
            shutil.rmtree(d, ignore_errors=True)


def build(version: str, console: bool) -> Path:
    py = pick_python()
    print("\n[1/4] PyInstaller 打包")
    print("      解释器: %s" % py)

    cmd = [
        str(py), "-m", "PyInstaller",
        "--noconfirm", "--clean",
        "--onedir",
        "--console" if console else "--windowed",
        "--name", APP_NAME,
        "--icon", str(ROOT / "static" / "img" / "icon.ico"),
        "--distpath", str(DIST),
        "--workpath", str(BUILD),
        "--specpath", str(BUILD),
        "--noupx",
    ]
    sep = ";" if os.name == "nt" else ":"
    for d in DATA_DIRS:
        cmd += ["--add-data", "%s%s%s" % (ROOT / d, sep, d)]
    for m in EXCLUDES:
        cmd += ["--exclude-module", m]
    cmd.append(str(ROOT / "main.py"))

    r = subprocess.run(cmd, cwd=str(ROOT))
    if r.returncode != 0:
        sys.exit("打包失败，退出码 %d" % r.returncode)

    app_dir = DIST / APP_NAME
    exe = app_dir / (APP_NAME + ".exe")
    if not exe.exists():
        sys.exit("打包结束但没找到 %s" % exe)
    return app_dir


def verify_layout(app_dir: Path):
    """确认 data 文件真的进了包——这条最容易静默失败。"""
    print("\n[2/4] 校验包内结构")
    internal = app_dir / "_internal"
    base = internal if internal.is_dir() else app_dir

    checks = [
        ("前端入口", base / "static" / "index.html"),
        ("语言包", base / "static" / "lang" / "zh-CN.js"),
        ("CodeMirror", base / "static" / "lib" / "codemirror" / "codemirror.js"),
        ("规则 yaml", base / "rules" / "common_lisp_sbcl.yaml"),
        ("后端 lisp", base / "backends" / "common_lisp_sbcl.lisp"),
    ]
    bad = []
    for label, p in checks:
        ok = p.exists()
        print("      %s %-12s %s" % ("[v]" if ok else "[x]", label, p.relative_to(app_dir)))
        if not ok:
            bad.append(label)
    if bad:
        sys.exit("包内缺少：%s" % "、".join(bad))


def copy_docs(app_dir: Path):
    print("\n[3/4] 附带文档")
    for rel in EXTRA_DOCS:
        src = ROOT / rel
        if not src.exists():
            print("      [skip] " + rel)
            continue
        dst = app_dir / Path(rel).name
        shutil.copy2(src, dst)
        print("      [v] %s → %s" % (rel, dst.name))


def make_zip(app_dir: Path, version: str) -> Path:
    print("\n[4/4] 打包 zip")
    out = DIST / ("%s-%s-win64.zip" % (APP_NAME, version))
    if out.exists():
        out.unlink()

    files = sorted(p for p in app_dir.rglob("*") if p.is_file())
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        for f in files:
            arc = Path(APP_NAME) / f.relative_to(app_dir)
            z.write(f, arc.as_posix())
    print("      %d 个文件，%s" % (len(files), human(out.stat().st_size)))
    return out


def smoke_test(app_dir: Path):
    print("\n[*] 冒烟测试：启动 exe 并观察 8 秒")
    exe = app_dir / (APP_NAME + ".exe")
    proc = subprocess.Popen([str(exe)], cwd=str(app_dir))
    time.sleep(8)
    code = proc.poll()
    if code is None:
        print("      [v] 进程存活，窗口应已出现")
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
        return True
    print("      [x] 进程已退出，退出码 %s" % code)
    return False


def main():
    args = sys.argv[1:]
    version = read_version()

    print("Cretaceous 便携版构建")
    print("  版本   : %s" % version)
    print("  项目根 : %s" % ROOT)

    if "--clean-only" in args:
        clean()
        return 0

    clean()
    app_dir = build(version, console="--console" in args)
    verify_layout(app_dir)
    copy_docs(app_dir)

    size = dir_size(app_dir)
    print("\n  目录体积: %s" % human(size))

    ok = True
    if "--test" in args:
        ok = smoke_test(app_dir)

    zp = None
    if "--no-zip" not in args:
        zp = make_zip(app_dir, version)

    print("\n完成：")
    print("  目录 : %s" % app_dir)
    if zp:
        print("  压缩包: %s  (%s)" % (zp, human(zp.stat().st_size)))
    if not ok:
        print("\n注意：冒烟测试未通过，请用 --console 重新构建查看 traceback")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
