from pathlib import Path
from dataclasses import dataclass
import sys
import yaml


# ========== 类 ==========
@dataclass
class LanguageRule:
    """语言规则数据结构，对应单个解释器的完整配置"""
    kind: str  # 规则类型，目前只有 interpreter
    language: str  # 语言名称
    interpreter: str  # 解释器名称
    exec_names: dict  # 各平台可执行文件名，key为平台标识
    backend_file: str  # 对应后端脚本文件名
    load_script_args: list  # 解释器加载后端脚本的参数前缀
    startup_args: list  # 解释器启动默认参数
    description: str  # 描述信息
    supported_extensions: list  # 该语言支持的代码文件扩展名
    capabilities: list  # 该解释器支持的扩展能力列表
    editor: dict = None  # 编辑器配置（缩进、格式化等规则）
    extends: str = None  # 继承的语言族规则（相对 rules 目录，可不带 .yaml）
    source: str = None  # 来源文件名，报错定位用

    @property
    def full_name(self):
        """规则唯一标识，对应文件命名"""
        return f"{self.language}_{self.interpreter}"


class RuleManager:
    """规则管理器：扫描并加载所有语言规则文件"""

    def __init__(self, rules_dir: Path):
        self.rules_dir = rules_dir  # 规则目录
        self.rules = []  # 规则集合
        self.warnings = []  # 加载过程中的警告
        self._lib_cache = {}  # 语言族规则缓存：key=绝对路径

        self._load_all_rules()  # 加载所有规则

    # ---------- 内部方法 ----------
    def _warn(self, message: str):
        self.warnings.append(message)
        print(f"[rules] {message}", file=sys.stderr)

    def _read_yaml(self, path: Path) -> dict:
        """读取单个规则文件，返回顶层映射"""
        try:
            with open(path, "r", encoding="utf-8") as f:
                data = yaml.safe_load(f) or {}
        except yaml.YAMLError as e:
            raise ValueError(f"规则文件 YAML 解析失败：{path}\n{e}")

        if not isinstance(data, dict):
            raise ValueError(f"规则文件顶层必须是映射：{path}")
        return data

    def _load_lib(self, ref: str, from_file: Path, chain: tuple) -> dict:
        """加载 extends 引用的语言族规则，并递归合并它自己的 extends"""
        rel = ref if ref.endswith(".yaml") else f"{ref}.yaml"
        path = (self.rules_dir / rel).resolve()

        if not path.exists():
            raise FileNotFoundError(
                f"{from_file.name} 的 extends 指向不存在的规则文件：{rel}"
            )

        key = str(path)
        if key in chain:
            raise ValueError(f"规则继承出现循环：{' -> '.join(chain + (key,))}")

        if key in self._lib_cache:
            return self._lib_cache[key]

        data = self._read_yaml(path)
        parent = data.get("extends")
        if parent:
            data = _deep_merge(self._load_lib(parent, path, chain + (key,)), data)

        data.pop("extends", None)
        self._lib_cache[key] = data
        return data

    def _validate(self, data: dict, path: Path, merged: bool):
        """校验合并后的解释器规则"""
        name = path.name
        missing = [
            key for key in ("language", "interpreter", "exec_names", "backend_file")
            if not data.get(key)
        ]
        if missing:
            raise ValueError(f"{name} 缺少必填字段：{', '.join(missing)}")

        if not data.get("supported_extensions"):
            hint = "（extends 引用的语言族规则里也没有）" if merged else ""
            raise ValueError(f"{name} 没有声明 supported_extensions{hint}")

        for key in ("load_script_args", "startup_args", "capabilities", "supported_extensions"):
            if not isinstance(data.get(key, []), list):
                raise ValueError(f"{name} 的 {key} 必须是列表")

        if "editor" in data and data["editor"] is not None and not isinstance(data["editor"], dict):
            raise ValueError(f"{name} 的 editor 必须是映射")

    def _load_all_rules(self):
        """扫描 rules 目录下所有 yaml 文件并加载"""
        if not self.rules_dir.exists() or not (self.rules_dir.is_dir()):
            return

        seen_full_names = {}  # full_name -> 文件名
        claimed_exts = {}  # 扩展名 -> 语言

        for yaml_file in sorted(self.rules_dir.glob("*.yaml")):
            data = self._read_yaml(yaml_file)

            kind = data.get("kind", "interpreter")
            if kind != "interpreter":
                # 语言族公共规则应放在 rules/lib/ 下，由 extends 引用
                self._warn(f"{yaml_file.name} 的 kind 是 {kind}，已跳过（语言族规则请放 rules/lib/）")
                continue

            parent = data.get("extends")
            if parent:
                base = self._load_lib(parent, yaml_file, (str(yaml_file.resolve()),))
                data = _deep_merge(base, data)

            self._validate(data, yaml_file, parent is not None)

            rule = LanguageRule(
                kind=kind,
                language=data["language"],
                interpreter=data["interpreter"],
                exec_names=data["exec_names"],
                backend_file=data["backend_file"],
                load_script_args=data.get("load_script_args", []),
                startup_args=data.get("startup_args", []),
                description=data.get("description", ""),
                supported_extensions=data.get("supported_extensions", []),
                capabilities=data.get("capabilities", []),
                editor=data.get("editor"),
                extends=parent,
                source=yaml_file.name,
            )

            if rule.full_name in seen_full_names:
                raise ValueError(
                    f"解释器标识重复：{rule.full_name}"
                    f"（{seen_full_names[rule.full_name]} 与 {yaml_file.name}）"
                )
            seen_full_names[rule.full_name] = yaml_file.name

            for ext in rule.supported_extensions:
                owner = claimed_exts.get(ext)
                if owner and owner != rule.language:
                    self._warn(
                        f"扩展名 {ext} 同时被 {owner} 和 {rule.language} 声明（{yaml_file.name}）"
                    )
                claimed_exts[ext] = rule.language

            self.rules.append(rule)

    # ---------- 导出方法 ----------
    def get_rule_by_name(self, full_name: str):
        """根据完整名称查找对应规则"""
        for rule in self.rules:
            if rule.full_name == full_name:
                return rule
        return None

    def get_all_supported_extensions(self) -> list[str]:
        """获取所有已加载语言支持的文件扩展名，去重排序"""
        exts = set()
        for rule in self.rules:
            exts.update(rule.supported_extensions)
        return sorted(exts)

# ========== 函数 ==========
def _deep_merge(base: dict, override: dict) -> dict:
    """深合并两份规则：映射递归合并，列表与标量整体覆盖（不做隐式拼接）"""
    if not isinstance(base, dict) or not isinstance(override, dict):
        return override

    result = dict(base)
    for key, value in override.items():
        if key in result and isinstance(result[key], dict) and isinstance(value, dict):
            result[key] = _deep_merge(result[key], value)
        else:
            result[key] = value
    return result