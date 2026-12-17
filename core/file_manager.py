import re
import shutil
import string
import sys
from dataclasses import dataclass
from pathlib import Path


# ========== 类 ==========
@dataclass
class FileNode:
    """文件树节点数据结构，前端渲染目录树用"""
    name: str
    path: str
    is_dir: bool


class FileManager:
    """文件与工作区管理器：所有文件系统操作统一入口"""

    def __init__(self, default_workspace: Path):
        self.workspace: Path = default_workspace
        self._clipboard: Path | None = None
        self._clipboard_is_cut: bool = False

    # ---------- 内部方法 ----------
    def _unique_dest(self, target: Path, name: str, is_dir: bool) -> Path:
        """在目标目录下生成不冲突的路径，重名时追加(1)/(2)... 序号"""
        stem = Path(name).stem
        suffix = Path(name).suffix
        candidate = target / name
        counter = 1
        while candidate.exists():
            new_name = f"{stem} ({counter})" if is_dir else f"{stem} ({counter}){suffix}"
            candidate = target / new_name
            counter += 1
        return candidate

    # ---------- 导出方法 ----------
    def set_workspace(self, path: str | Path) -> bool:
        """设置工作区目录，返回是否成功"""
        target = Path(path).resolve()
        if not target.exists():
            return False
        self.workspace = target
        return True

    def set_workspace_from_file(self, file_path: str | Path) -> bool:
        """将文件所在目录或指定目录设为工作区"""
        target = Path(file_path).resolve()
        if not target.exists():
            return False
        # 传入目录则直接使用，传入文件则取其父目录
        workspace_dir = target if target.is_dir() else target.parent
        return self.set_workspace(workspace_dir)

    def list_directory(self, dir_path: str | Path = None) -> tuple[list[FileNode], str]:
        """遍历指定目录，返回 (节点列表, 错误信息)；默认遍历工作区根目录"""
        try:
            if dir_path:
                # 规范化 Windows 盘符路径：D: → D:\
                m = re.match(r"^([A-Za-z]):$", str(dir_path))
                if m:
                    dir_path = f"{m.group(1)}:\\"

            target = Path(dir_path).resolve() if dir_path else self.workspace
            if not target.exists() or not target.is_dir():
                return [], f"Directory does not exist: {target}"

            nodes = []
            # 目录在前、文件在后，按名称小写排序
            items = sorted(target.iterdir(), key=lambda x: (not x.is_dir(), x.name.lower()))
            for item in items:
                nodes.append(FileNode(
                    name=item.name,
                    path=str(item),
                    is_dir=item.is_dir()
                ))
            return nodes, ""
        except PermissionError:
            return [], "Permission denied"
        except Exception as e:
            return [], str(e)

    def read_file(self, file_path: str | Path) -> tuple[bool, str, str]:
        """读取文件内容，返回 (成功, 内容, 错误信息)"""
        try:
            path = Path(file_path).resolve()
            content = path.read_text(encoding="utf-8")
            return True, content, ""
        except Exception as e:
            return False, "", str(e)

    def save_file(self, file_path: str | Path, content: str) -> tuple[bool, str]:
        """保存文件内容，返回 (成功, 错误信息)"""
        try:
            path = Path(file_path).resolve()
            path.write_text(content, encoding="utf-8")
            return True, ""
        except Exception as e:
            return False, str(e)

    def create_file(self, parent_dir: str | Path = None, name: str = "New File", content: str = "") -> tuple[
        bool, str]:
        """新建文件"""
        try:
            parent = Path(parent_dir).resolve() if parent_dir else self.workspace
            file_path = parent / name
            if file_path.exists():
                return False, "File already exists"
            file_path.write_text(content, encoding="utf-8")
            return True, ""
        except Exception as e:
            return False, str(e)

    def create_directory(self, parent_dir: str | Path = None, name: str = "New Folder") -> tuple[bool, str]:
        """新建文件夹"""
        try:
            parent = Path(parent_dir).resolve() if parent_dir else self.workspace
            dir_path = parent / name
            if dir_path.exists():
                return False, "Directory already exists"
            dir_path.mkdir()
            return True, ""
        except Exception as e:
            return False, str(e)

    def delete(self, path: str | Path) -> tuple[bool, str]:
        """删除文件或文件夹（递归）"""
        try:
            target = Path(path).resolve()
            if target.is_dir():
                shutil.rmtree(target)
            else:
                target.unlink()
            return True, ""
        except Exception as e:
            return False, str(e)

    def rename(self, path: str | Path, new_name: str) -> tuple[bool, str]:
        """重命名文件或文件夹"""
        try:
            target = Path(path).resolve()
            new_path = target.parent / new_name
            if new_path.exists():
                return False, "Target name already exists"
            target.rename(new_path)
            return True, ""
        except Exception as e:
            return False, str(e)

    def copy_to_clipboard(self, path: str | Path, is_cut: bool = False):
        """复制/剪切文件到剪贴板"""
        self._clipboard = Path(path).resolve()
        self._clipboard_is_cut = is_cut

    def paste_from_clipboard(self, target_dir: str | Path) -> tuple[bool, str]:
        """从剪贴板粘贴到目标目录"""
        if not self._clipboard or not self._clipboard.exists():
            return False, "Clipboard is empty"
        try:
            target = Path(target_dir).resolve()
            is_dir = self._clipboard.is_dir()
            dest_path = self._unique_dest(target, self._clipboard.name, is_dir)

            if is_dir:
                shutil.copytree(self._clipboard, dest_path)
            else:
                shutil.copy2(self._clipboard, dest_path)

            if self._clipboard_is_cut:
                self._clipboard.unlink()
                self._clipboard = None
                self._clipboard_is_cut = False
            return True, dest_path.name
        except Exception as e:
            return False, str(e)

    def get_available_drives(self) -> list[str]:
        """获取Windows系统可用盘符列表，非Windows平台返回空列表"""
        if not sys.platform.startswith("win"):
            return []
        drives = []
        for letter in string.ascii_uppercase:
            drive_path = Path(f"{letter}:\\")
            try:
                if drive_path.exists():
                    drives.append(str(drive_path))
            except PermissionError:
                continue
        return drives
