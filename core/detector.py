import sys
import shutil
from .config import LanguageRule

# ========== 类 ==========
class InterpreterDetector:
    """解释器探测器：在系统PATH中查找匹配规则的可执行文件"""

    # ---------- 导出方法 ----------
    @property
    def current_platform(self):
        """获取当前平台标识，与规则文件中的key对应"""
        if sys.platform.startswith("win"):
            return "windows"
        elif sys.platform.startswith("darwin"):
            return "macos"
        else:
            return "linux" # todo: 未来可能涉及其它操作系统

    def detect_one(self, rule: LanguageRule) -> str | None:
        """探测单个规则对应的解释器路径，返回第一个匹配结果"""
        exec_names = rule.exec_names.get(self.current_platform, [])
        for exec_name in exec_names:
            found_path = shutil.which(exec_name)
            if found_path:
                return found_path
        return None

    def detect_all(self, rules: list[LanguageRule]) -> dict[str, str]:
        """批量探测所有规则，返回{规则唯一名称: 可执行路径} 的字典"""
        result = {}
        for rule in rules:
            path = self.detect_one(rule)
            if path:
                result[rule.full_name] = path
        return result