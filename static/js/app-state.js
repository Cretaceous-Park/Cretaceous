/* ==========================================================================
 * Cretaceous — 全局常量与全局状态
 *
 * 本文件是普通脚本，没有 IIFE，
 * 与 app-state.js / app-utils.js / features/*.js 共享同一个全局作用域：
 * 全局变量和函数在其它文件里可以直接用，不需要 import。
 * ========================================================================== */

/* ========== 全局常量 ========== */

// i18n 取词：i18n.js 未加载时原样返回 key，绝不抛错
const tr = function (key, params) {
    return (typeof window.t === 'function') ? window.t(key, params) : key;
};
const leftSidebar = document.getElementById('left-sidebar'); // 左边栏对象
const rightSidebar = document.getElementById('right-sidebar'); // 右边栏对象
const toggleLeftBtn = document.getElementById('toggle-left-btn'); // 左边栏隐藏-显示切换按钮对象
const toggleRightBtn = document.getElementById('toggle-right-btn'); // 右边栏隐藏-显示切换按钮对象

const splitter = document.getElementById('vertical-splitter'); // 中间分栏对象
const editorPanel = document.getElementById('editor-panel'); // 编辑区对象
const replPanel = document.getElementById('repl-panel'); // REPL区对象
const centerArea = document.querySelector('.center-area'); // 中间区域对象

const fileTreeEl = document.getElementById('file-tree'); // 文件树对象
const filePathDisplay = document.getElementById('file-path-display'); // 文件路径显示对象

const editorEl = document.getElementById('editor-textarea'); // 编辑区对象

const menuItems = document.querySelectorAll('.menu-item'); // 菜单栏选项对象

const DRIVES_VIEW = '__drives__'; // 盘符列表层的占位标记，避免与 null（工作区根）混淆

const contextMenuEl = document.getElementById('context-menu'); // 全局右键菜单对象

const replInput = document.getElementById('repl-input'); // REPL输入区对象
const replCopyBtn = document.getElementById('repl-copy-btn'); // REPL输入区复制按钮
const replPasteBtn = document.getElementById('repl-paste-btn'); // REPL输入区粘贴按钮

const packageSymbolCache = {}; // 包符号内存缓存，key=包名，value=符号数组
const symbolLoadFailed = new Set(); // 拉取符号失败过的包，避免自动反复重试

const DEFAULT_FORMAT_RULE = {
    default_indent: 2,
    body_indent: 2,
    call_arg_indent: 4,
    align_close_paren: false,
    max_line_length: 100,
    string_break_indent: 2,
    special_forms_body: [],
    special_forms_conditional: [],
    special_forms_call: [],
    special_forms_loop: []
};

/* ========== 全局变量 ========== */
let isDragging = false; // 是否点击了中间分栏准备拖动
let startY = 0; // 中间分栏拖动的起点纵坐标
let startEditorFlex = 0; // 中间分栏拖动的起点编辑区比例
let startReplFlex = 0; // 中间分栏拖动的启动REPL区比例

let currentDir = null; // 当前目录
let workspacePath = null; // 当前工作区绝对路径，用于目录导航

let modalCallback = null; // 弹窗回调

let fileSelectMode = 'file'; // 文件/目录打开选择模式
let fileSelectCallback = null; // 文件/目录打开选择回调
let fileSelectCurrentDir = null; // 文件/目录打开弹窗当前目录
let fileSelectSelectedPath = null; // 文件/目录打开弹窗选择路径

let openTabs = []; // 打开的标签
let activeTab = null; // 当前激活的标签

let confirmCallback = null; // 当前确认按钮

let replSessions = {}; // REPL会话缓存：key=id, value={output, status}
let activeReplId = null; // 当前活动REPL ID

let expandedPackages = new Set(); // 已展开的包（仅用于查看符号）
let selectedPackages = new Set(); // 勾选加入补全的包
let allPackages = [];               // 当前包列表快照，供重绘使用

let currentDebugErrorId = null;

let availableInterpretersMap = {}; // 解释器信息缓存：key=fullName，存 capabilities 等信息

let asdfSystemsCache = [];

let codeEditor = null; // CodeMirror 实例

let envRefreshTimer = null; // 环境浏览器刷新防抖定时器

let autoCompleteSymbols = []; // 代码补全符号缓存（扁平名字列表）
let packageNames = [];       // 包名快照，供 pkg: / pkg:: 限定补全用
let hintTimer = null; // 补全防抖定时器
let errorLineMarkers = []; // 错误行标记
let suppressDirtyMark = false; // 载入标签内容期间抑制标脏，避免"一打开就变成未保存"
let errorLineRange = { from: 0, to: 0 }; // 当前显示的错误范围（1 起，含两端）
let execContext = null;     // 最近一次代码提交的来源：{ replId, tab, startLine }

let languageProfiles = {};     // 语言级编辑器配置：key=language
let extensionToLanguage = {};  // 扩展名 → 语言
let replLanguageMap = {};      // 会话标识（full_name）→ 语言

/* ========== 函数 ========== */
