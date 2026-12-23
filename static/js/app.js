/* ========== 全局常量 ========== */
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

let autoCompleteSymbols = []; // 代码补全符号缓存
let hintTimer = null; // 补全防抖定时器
let errorLineMarkers = []; // 错误行标记
let suppressDirtyMark = false; // 载入标签内容期间抑制标脏，避免"一打开就变成未保存"
let errorLineRange = { from: 0, to: 0 }; // 当前显示的错误范围（1 起，含两端）
let execContext = null;     // 最近一次代码提交的来源：{ replId, tab, startLine }

let languageProfiles = {};     // 语言级编辑器配置：key=language
let extensionToLanguage = {};  // 扩展名 → 语言
let replLanguageMap = {};      // 会话标识（full_name）→ 语言

/* ========== 函数 ========== */
/* 通用工具 */

// 合并输出
function appendOutput(text, isError = false) {
    const output = document.getElementById('repl-output');
    const line = document.createElement('div');

    line.textContent = text;
    if (isError) {
        line.classList.add('error');
    }

    output.appendChild(line);
    output.scrollTop = output.scrollHeight;
}

// 设置状态
function setStatus(text, isError = false) {
    const statusEl = document.getElementById('status-text');
    statusEl.textContent = text;
    statusEl.style.color = isError ? '#ff4466' : 'var(--text-dim)';
}

// 解析路径父目录，跨平台兼容斜杠/反斜杠；根目录返回 null
function getParentDir(dirPath) {
    if (!dirPath) {
        return null;
    }

    const p = dirPath.replace(/[\\/]+$/, '');
    const idx = Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\'));

    if (idx <= 0) {
        return null;
    }

    return normalizeDrivePath(p.substring(0, idx));
}

// 判断是否为Windows盘符根目录（如 C:\ 或 D:）
function isWindowsRoot(dirPath) {
    if (!dirPath) return false;
    return /^[A-Za-z]:[\\/]?$/.test(dirPath);
}

// 规范化 Windows 盘符根目录：D: / D:/ → D:\
function normalizeDrivePath(dirPath) {
    if (!dirPath) {
        return dirPath;
    }
    return dirPath.replace(/^([A-Za-z]):[\\/]?$/, '$1:\\');
}

/* 右键菜单相关 */
function showContextMenu(e, items) {
    e.preventDefault();
    e.stopPropagation();
    // 生成菜单项
    contextMenuEl.innerHTML = '';
    items.forEach(item => {
        if (item.divider) {
            const div = document.createElement('div');
            div.className = 'context-menu-divider';
            contextMenuEl.appendChild(div);
            return;
        }
        const el = document.createElement('div');
        el.className = 'context-menu-item' + (item.disabled ? ' disabled' : '');
        el.textContent = item.label;
        if (!item.disabled && item.action) {
            el.addEventListener('click', () => {
                hideContextMenu();
                item.action();
            });
        }
        contextMenuEl.appendChild(el);
    });

    // 边界适配，避免超出视口
    const menuWidth = 180;
    const menuHeight = items.length * 28;
    const x = Math.min(e.clientX, window.innerWidth - menuWidth);
    const y = Math.min(e.clientY, window.innerHeight - menuHeight);
    contextMenuEl.style.left = x + 'px';
    contextMenuEl.style.top = y + 'px';
    contextMenuEl.classList.add('show');
}

function hideContextMenu() {
    contextMenuEl.classList.remove('show');
}

/* 左侧文件浏览器 */

// 渲染文件树
function renderFileTree(files) {
    fileTreeEl.innerHTML = '';

    if (files.length === 0) {
        fileTreeEl.innerHTML = '<p style="padding: 10px; color: var(--text-muted);">Empty directory</p>';
        return;
    }

    files.forEach(file => {
        const node = document.createElement('div');
        node.className = `file-node ${file.is_dir ? 'dir' : 'file'}`;
        node.dataset.path = file.path;
        node.innerHTML = `
            <span class="file-node-icon">${file.is_dir ? '▸' : '•'}</span>
            <span>${file.name}</span>
        `;
        node.addEventListener('click', () => {
            if (file.is_dir) {
                loadDirectory(file.path);
            }
        });
        node.addEventListener('dblclick', () => {
            if (!file.is_dir) {
                openFileFromPath(file.path);
            }
        });
        node.addEventListener('contextmenu', (e) => {
            const items = [];
            if (file.is_dir) {
                items.push({ label: 'Open', action: () => loadDirectory(file.path) });
                items.push({ divider: true });
                items.push({
                    label: 'New File', action: () => {
                        showCreateModal('New File', (name) => {
                            window.pywebview.api.create_file(file.path, name).then(res => {
                                if (res.success) loadDirectory(currentDir); else setStatus('Create failed: ' + res.message, true);
                            });
                        });
                    }
                });
                items.push({
                    label: 'New Folder', action: () => {
                        showCreateModal('New Folder', (name) => {
                            window.pywebview.api.create_directory(file.path, name).then(res => {
                                if (res.success) loadDirectory(currentDir); else setStatus('Create failed: ' + res.message, true);
                            });
                        });
                    }
                });
                items.push({ divider: true });
                items.push({
                    label: 'Rename', action: () => {
                        showCreateModal('Rename Folder', (newName) => {
                            window.pywebview.api.rename_file(file.path, newName).then(res => {
                                if (res.success) loadDirectory(currentDir); else setStatus('Rename failed: ' + res.message, true);
                            });
                        });
                    }
                });
                items.push({
                    label: 'Delete', action: () => {
                        showConfirm(`Delete folder "${file.name}"?`, () => {
                            window.pywebview.api.delete_file(file.path).then(res => {
                                if (res.success) loadDirectory(currentDir); else setStatus('Delete failed: ' + res.message, true);
                            });
                        });
                    }
                });

                items.push({ divider: true });
                items.push({
                    label: 'Copy', action: () => {
                        window.pywebview.api.copy_file(file.path).then(() => setStatus('Copied to clipboard'));
                    }
                });
                items.push({
                    label: 'Cut', action: () => {
                        window.pywebview.api.cut_file(file.path).then(() => setStatus('Cut to clipboard'));
                    }
                });
                items.push({
                    label: 'Paste', action: () => {
                        window.pywebview.api.paste_file(file.path).then(res => {
                            if (res.success) loadDirectory(currentDir); else setStatus('Paste failed: ' + res.message, true);
                        });
                    }
                });
                items.push({ divider: true });
                items.push({
                    label: 'Set as Workspace', action: () => {
                        window.pywebview.api.set_workspace_from_file(file.path).then(res => {
                            if (res.success) {
                                setStatus('Workspace: ' + res.workspace);
                                workspacePath = res.workspace;
                                updateWorkspaceDisplay(res.workspace);
                                loadDirectory(res.workspace);
                            } else {
                                setStatus('Failed: ' + res.message, true);
                            }
                        });
                    }
                });
            } else {
                items.push({ label: 'Open', action: () => openFileFromPath(file.path) });
                items.push({
                    label: 'Run in REPL', action: () => {
                        openFileFromPath(file.path);
                        runFile();
                    }
                });
                items.push({ divider: true });
                items.push({
                    label: 'Rename', action: () => {
                        showCreateModal('Rename File', (newName) => {
                            window.pywebview.api.rename_file(file.path, newName).then(res => {
                                if (res.success) loadDirectory(currentDir); else setStatus('Rename failed: ' + res.message, true);
                            });
                        });
                    }
                });
                items.push({
                    label: 'Delete', action: () => {
                        showConfirm(`Delete file "${file.name}"?`, () => {
                            window.pywebview.api.delete_file(file.path).then(res => {
                                if (res.success) loadDirectory(currentDir); else setStatus('Delete failed: ' + res.message, true);
                            });
                        });
                    }
                });
                items.push({ divider: true });
                items.push({
                    label: 'Copy', action: () => {
                        window.pywebview.api.copy_file(file.path).then(() => setStatus('Copied to clipboard'));
                    }
                });
                items.push({
                    label: 'Cut', action: () => {
                        window.pywebview.api.cut_file(file.path).then(() => setStatus('Cut to clipboard'));
                    }
                });
                items.push({ divider: true });
                items.push({
                    label: 'Load ASD System',
                    action: () => {
                        setStatus('Loading ASD: ' + file.name);
                        window.pywebview.api.asdf_load_asd_file(file.path).then(res => {
                            if (res.success) {
                                setStatus('ASD loaded: ' + file.name);
                                loadAsdfSystems();
                                loadEnvPackages();
                            } else {
                                setStatus('Load failed: ' + res.message, true);
                            }
                        });
                    }
                });
                items.push({ divider: true });
                items.push({
                    label: 'Set Parent as Workspace', action: () => {
                        window.pywebview.api.set_workspace_from_file(file.path).then(res => {
                            if (res.success) {
                                setStatus('Workspace: ' + res.workspace);
                                workspacePath = res.workspace;
                                updateWorkspaceDisplay(res.workspace);
                                loadDirectory(res.workspace);
                            } else {
                                setStatus('Failed: ' + res.message, true);
                            }
                        });
                    }
                });
            }
            showContextMenu(e, items);
        });
        fileTreeEl.appendChild(node);
    });
}

// 加载盘符列表到左侧文件树
function loadDriveTree() {
    window.pywebview.api.get_available_drives().then(res => {
        if (!res.success) return;
        currentDir = DRIVES_VIEW;
        filePathDisplay.textContent = 'My Computer';
        renderDriveTree(res.drives);
    });
}

// 渲染左侧盘符树
function renderDriveTree(drives) {
    fileTreeEl.innerHTML = '';
    drives.forEach(drive => {
        const node = document.createElement('div');
        node.className = 'file-node dir';
        node.dataset.path = drive;
        node.innerHTML = `
            <span class="file-node-icon">🖴</span>
            <span>${drive.replace(/\\$/, '')}</span>
        `;
        node.addEventListener('click', () => {
            loadDirectory(drive);
        });
        fileTreeEl.appendChild(node);
    });
}

// 载入目录
function loadDirectory(dirPath = null) {
    window.pywebview.api.list_directory(dirPath).then(res => {
        if (!res.success) {
            filePathDisplay.textContent = res.message || 'Load failed';
            renderFileTree([]);
            return;
        }

        currentDir = dirPath;
        filePathDisplay.textContent = dirPath || 'workspace root';
        renderFileTree(res.files);
    });
}

// 从目录打开文件
function openFileFromPath(filePath) {
    window.pywebview.api.read_file_by_path(filePath).then(res => {
        if (res.success) {
            openFileInTab(res.path, res.name, res.content);
            setStatus('Opened: ' + res.path);
            return;
        }
        // 文件在 IDE 开着的时候被删掉了：把这条死记录摘掉，别一直挂在最近打开里
        if (res.notFound) {
            if (window.Cretaceous && window.Cretaceous.Pages) {
                window.Cretaceous.Pages.dropRecentFile(filePath);
            }
            setStatus('File no longer exists: ' + filePath, true);
            return;
        }
        setStatus('Open failed: ' + res.message, true);
    }).catch(err => {
        // 兜底：桥接层出异常也不能变成控制台里的 Uncaught (in promise)
        console.error('[open] read_file_by_path 失败', err);
        setStatus('Open failed: ' + err, true);
    });
}

// 更新工作区显示条
function updateWorkspaceDisplay(path) {
    const el = document.getElementById('workspace-path-text');
    el.textContent = path || 'not set';
    el.title = path || '';
    // 工作区变了，快速打开的文件索引也失效
    if (window.Cretaceous && window.Cretaceous.QuickOpen) window.Cretaceous.QuickOpen.invalidate();
}

/* 新建弹窗 */

// 显示弹窗
function showCreateModal(title, callback) {
    document.getElementById('create-modal-title').textContent = title;
    document.getElementById('create-modal-path').textContent = 'In: ' + (currentDir || 'workspace root');
    const input = document.getElementById('create-modal-input');
    input.value = '';
    modalCallback = callback;
    document.getElementById('create-modal').classList.add('show');
    input.focus();
}

// 关闭弹窗
function closeCreateModal() {
    document.getElementById('create-modal').classList.remove('show');
    modalCallback = null;
}

// 创建文件
function createFile() {
    showCreateModal('New File', (name) => {
        const parent = currentDir || workspacePath;
        window.pywebview.api.create_file(parent, name).then(res => {
            if (res.success) {
                loadDirectory(currentDir);
                setStatus('File created: ' + name);
                // 新建后自动打开到编辑器
                const fullPath = parent.endsWith('\\') || parent.endsWith('/')
                    ? parent + name
                    : parent + (parent.includes('\\') ? '\\' : '/') + name;
                openFileFromPath(fullPath);
            } else {
                setStatus('Create failed: ' + res.message, true);
            }
        });
    });
}

// 创建目录
function createFolder() {
    showCreateModal('New Folder', (name) => {
        window.pywebview.api.create_directory(currentDir, name).then(res => {
            if (res.success) {
                loadDirectory(currentDir);
                setStatus('Folder created: ' + name);
            } else {
                setStatus('Create failed: ' + res.message, true);
            }
        });
    });
}

/* 文件/目录选择弹窗 */

// 显示文件/目录选择弹窗
function showFileSelectDialog(title, mode, callback, defaultName = '') {
    fileSelectMode = mode;
    fileSelectCallback = callback;
    fileSelectSelectedPath = null;
    document.getElementById('file-select-title').textContent = title;
    // 保存模式显示文件名输入框
    const saveRow = document.getElementById('file-save-name-row');
    if (mode === 'save') {
        saveRow.style.display = 'block';
        document.getElementById('file-save-name-input').value = defaultName;
    } else {
        saveRow.style.display = 'none';
    }
    // 初始定位到工作区
    fileSelectCurrentDir = workspacePath;
    loadFileSelectList(workspacePath);
    document.getElementById('file-select-modal').classList.add('show');
}

// 关闭文件/目录选择弹窗
function closeFileSelectDialog() {
    document.getElementById('file-select-modal').classList.remove('show');
    fileSelectCallback = null;
}

// 加载文件选择列表
function loadFileSelectList(dirPath) {
    fileSelectSelectedPath = null;
    window.pywebview.api.list_directory(dirPath).then(res => {
        if (!res.success) {
            document.getElementById('file-select-path').textContent = res.message || 'Load failed';
            renderFileSelectList([]);
            return;
        }
        fileSelectCurrentDir = normalizeDrivePath(dirPath);
        document.getElementById('file-select-path').textContent = fileSelectCurrentDir || 'workspace root';
        renderFileSelectList(res.files);
        document.getElementById('file-select-up').disabled = false
    });
}

// 渲染文件选择列表
function renderFileSelectList(files) {
    const listEl = document.getElementById('file-select-list');
    listEl.innerHTML = '';
    const items = fileSelectMode === 'folder' ? files.filter(f => f.is_dir) : files;

    if (items.length === 0) {
        listEl.innerHTML = '<p style="padding: 10px; color: var(--text-muted);">Empty directory</p>';
        return;
    }

    items.forEach(file => {
        const item = document.createElement('div');
        item.className = `file-select-item ${file.is_dir ? 'dir' : 'file'}`;
        item.dataset.path = file.path;
        item.innerHTML = `
            <span class="file-node-icon">${file.is_dir ? '▸' : '•'}</span>
            <span>${file.name}</span>
        `;
        item.addEventListener('click', () => {
            if (file.is_dir) {
                if (fileSelectMode === 'folder') {
                    listEl.querySelectorAll('.file-select-item').forEach(i => i.classList.remove('selected'));
                    item.classList.add('selected');
                    fileSelectSelectedPath = file.path;
                } else {
                    loadFileSelectList(file.path);
                }
            } else {
                listEl.querySelectorAll('.file-select-item').forEach(i => i.classList.remove('selected'));
                item.classList.add('selected');
                fileSelectSelectedPath = file.path;
            }
        });
        item.addEventListener('dblclick', () => {
            if (file.is_dir) {
                loadFileSelectList(file.path);
            } else if (fileSelectCallback) {
                fileSelectSelectedPath = file.path;
                fileSelectCallback(fileSelectSelectedPath);
                closeFileSelectDialog();
            }
        });
        listEl.appendChild(item);
    });
}

// 渲染盘符选择列表
function renderDriveList(drives) {
    const listEl = document.getElementById('file-select-list');
    listEl.innerHTML = '';
    drives.forEach(drive => {
        const item = document.createElement('div');
        item.className = 'file-select-item dir';
        item.dataset.path = drive;
        item.innerHTML = `
            <span class="file-node-icon">🖴</span>
            <span>${drive.replace(/\\$/, '')}</span>
        `;
        // 单击选中盘符
        item.addEventListener('click', () => {
            listEl.querySelectorAll('.file-select-item').forEach(i => i.classList.remove('selected'));
            item.classList.add('selected');
            fileSelectSelectedPath = drive;
        });
        // 双击进入盘符根目录
        item.addEventListener('dblclick', () => {
            loadFileSelectList(drive);
        });
        listEl.appendChild(item);
    });
}

// 加载盘符选择界面
function loadDriveSelectList() {
    window.pywebview.api.get_available_drives().then(res => {
        if (!res.success) return;
        fileSelectCurrentDir = DRIVES_VIEW;
        fileSelectSelectedPath = null;
        document.getElementById('file-select-path').textContent = 'My Computer';
        renderDriveList(res.drives);
        document.getElementById('file-select-up').disabled = true;
    });
}

/* 编辑器标签 */

// 按路径查找标签
function findTab(path) {
    return openTabs.find(t => t.path === path);
}

// 渲染标签栏
function renderTabs() {
    const container = document.getElementById('editor-tabs');
    container.innerHTML = '';
    openTabs.forEach(tab => {
        const el = document.createElement('div');
        el.className = 'tab' + (tab === activeTab ? ' active' : '');
        const label = (tab.dirty ? '*' : '') + tab.name;
        el.innerHTML = `<span>${label}</span><span class="tab-close">×</span>`;
        el.addEventListener('click', () => switchTab(tab));
        el.querySelector('.tab-close').addEventListener('click', (e) => {
            e.stopPropagation();
            closeTab(tab);
        });
        container.appendChild(el);
    });

    // 欢迎页只在"没有文件、只剩一个空缓冲区"时出现
    if (window.Cretaceous && window.Cretaceous.Pages) window.Cretaceous.Pages.syncWelcome();

    // 标签状态变了就排队落盘（1.2s 去抖；启动恢复完成前 touch 无效）
    if (window.Cretaceous && window.Cretaceous.Session) window.Cretaceous.Session.touch();
}

// 切换标签：先把草稿存回当前标签
function switchTab(tab) {
    // 先把当前编辑器内容存回上一个标签
    if (activeTab && codeEditor) {
        activeTab.content = codeEditor.getValue();
    }
    activeTab = tab;


    // setValue 会重建整个文档，旧的标记必然失效，先丢弃句柄
    errorLineMarkers = [];
    // 载入内容期间抑制标脏：setValue 触发的中途态会把标签误标成"已修改"。
    // 但载入之后不能再强清 dirty —— 从上次会话恢复的未保存标签会被悄悄洗白。
    suppressDirtyMark = true;
    codeEditor.setValue(tab.content);
    codeEditor.clearHistory();
    suppressDirtyMark = false;

    renderTabs();

    // 按当前标签的语言重设编辑器（模式、缩进、格式化器）
    applyEditorProfile();

    // 恢复这个标签自己的错误高亮
    restoreErrorLineForTab(activeTab);
}

// 打开文件到标签（已打开则直接切换）
function openFileInTab(path, name, content) {
    const existing = findTab(path);
    if (existing) {
        switchTab(existing);
        return;
    }
    const tab = { path, name, content, dirty: false, language: languageForPath(path) };
    openTabs.push(tab);
    switchTab(tab);
}

// 标记当前标签已修改
function markDirty() {
    if (!activeTab || !codeEditor) return;
    activeTab.dirty = true;
    activeTab.content = codeEditor.getValue();
    renderTabs();
}

// 关闭标签（未保存先确认）
function closeTab(tab) {
    if (tab.dirty) {
        showConfirm(`Close unsaved changes to "${tab.name}"?`, () => doCloseTab(tab));
    } else {
        doCloseTab(tab);
    }
}

function doCloseTab(tab) {
    // 先移除目标标签
    openTabs = openTabs.filter(t => t !== tab);

    // 处理活动标签切换
    if (activeTab === tab) {
        if (openTabs.length > 0) {
            // 还有剩余标签，切换到最后一个
            activeTab = openTabs[openTabs.length - 1];
        } else {
            // 没有剩余标签，新建空白标签
            activeTab = { path: null, name: 'untitled', content: '', dirty: false };
            openTabs.push(activeTab);
        }
        // 同步编辑器内容
        errorLineMarkers = [];
        suppressDirtyMark = true;
        codeEditor.setValue(activeTab.content);
        codeEditor.clearHistory();
        suppressDirtyMark = false;
        restoreErrorLineForTab(activeTab);

    }

    renderTabs();
}

// 生成不重复的临时缓冲区名称，规则：untitled → untitled (1) → untitled (2)
function getUniqueUntitledName() {
    let counter = 0;
    let name = 'untitled';
    while (openTabs.some(tab => tab.name === name)) {
        counter++;
        name = `untitled (${counter})`;
    }
    return name;
}

// 新建编辑器标签（临时缓冲区）
function createNewEditorTab() {
    const name = getUniqueUntitledName();
    const tab = { path: null, name, content: '', dirty: false };
    openTabs.push(tab);
    switchTab(tab);
}

/* 内置确认弹窗 */
function showConfirm(message, callback) {
    document.getElementById('confirm-modal-message').textContent = message;
    confirmCallback = callback;
    document.getElementById('confirm-modal').classList.add('show');
}

function closeConfirmModal() {
    document.getElementById('confirm-modal').classList.remove('show');
    confirmCallback = null;
}

/* REPL多标签管理 */
function renderReplTabs() {
    const container = document.getElementById('repl-tabs');
    container.innerHTML = '';
    Object.keys(replSessions).forEach(id => {
        const el = document.createElement('div');
        el.className = 'tab' + (id === activeReplId ? ' active' : '');
        el.innerHTML = `<span>${id}</span><span class="tab-close">×</span>`;
        el.addEventListener('click', () => switchReplSession(id));
        el.querySelector('.tab-close').addEventListener('click', (e) => {
            e.stopPropagation();
            closeReplSession(id);
        });
        container.appendChild(el);
    });
}

function switchReplSession(id) {
    if (!replSessions[id]) return;
    activeReplId = id;
    // 切换输出显示
    const outputEl = document.getElementById('repl-output');
    outputEl.innerHTML = replSessions[id].output;
    outputEl.scrollTop = outputEl.scrollHeight;
    // 同步输入框状态
    const ready = replSessions[id].status === 'ready';
    document.getElementById('repl-input').disabled = !ready;
    document.getElementById('run-btn').disabled = !ready;
    document.getElementById('repl-copy-btn').disabled = !ready;
    document.getElementById('repl-paste-btn').disabled = !ready;
    renderReplTabs();
    // 通知后端切换活动会话
    window.pywebview.api.set_active_session(id);
    // 切换会话后刷新环境浏览器
    loadEnvPackages();
    // 根据会话能力显示/隐藏 ASDF 面板
    const capabilities = replSessions[id]?.capabilities || [];
    const asdfSection = document.getElementById('asdf-section');
    if (asdfSection) {
        asdfSection.style.display =
            capabilities.includes('asdf') ? 'block' : 'none';
    }
    if (capabilities.includes('asdf')) {
        loadAsdfSystems();
    }
    applyEditorProfile();
}

function appendReplOutput(id, text, isError = false) {
    if (!replSessions[id]) return;
    const line = document.createElement('div');
    line.textContent = text;
    if (isError) line.classList.add('error');
    // 追加到缓存
    const wrapper = document.createElement('div');
    wrapper.appendChild(line);
    replSessions[id].output += wrapper.innerHTML;
    // 活动会话同步刷新显示
    if (id === activeReplId) {
        const outputEl = document.getElementById('repl-output');
        outputEl.appendChild(line);
        outputEl.scrollTop = outputEl.scrollHeight;
    }

}

function closeReplSession(id) {
    showConfirm(`Stop REPL session "${id}"?`, () => {
        window.pywebview.api.stop_session(id).then(res => {
            if (res.success) {
                delete replSessions[id];
                if (activeReplId === id) {
                    const remaining = Object.keys(replSessions);
                    activeReplId = remaining[0] || null;
                    const outputEl = document.getElementById('repl-output');
                    outputEl.innerHTML = activeReplId ? replSessions[activeReplId].output : '';
                }
                renderReplTabs();
            }
        });
    });
}

/* 启动REPL选择弹窗 */
function showReplSelectDialog() {
    window.pywebview.api.get_available_interpreters().then(list => {
        const listEl = document.getElementById('repl-select-list');
        listEl.innerHTML = '';
        list.forEach(item => {
            const fullName = `${item.language}_${item.interpreter}`;
            const running = !!replSessions[fullName];
            const el = document.createElement('div');
            el.className = 'repl-select-item' + (running ? ' disabled' : '');
            el.innerHTML = `
                <div>
                    <div>${item.description}</div>
                    <div class="repl-select-status ${running ? 'running' : ''}">
                        ${running ? 'Already running' : item.path}
                    </div>
                </div>
                ${!running ? '<span>▶</span>' : ''}
            `;
            if (!running) {
                el.addEventListener('click', () => {
                    startReplSession(fullName);
                    closeReplSelectDialog();
                });
            }
            listEl.appendChild(el);
        });
        document.getElementById('repl-select-modal').classList.add('show');
    });
}

function closeReplSelectDialog() {
    document.getElementById('repl-select-modal').classList.remove('show');
}

function startReplSession(fullName) {
    window.pywebview.api.start_repl(fullName).then(res => {
        if (res.success) {
            if (!replSessions[fullName]) {
                const interpreterInfo = availableInterpretersMap[fullName] || {};
                replSessions[fullName] = {
                    output: '',
                    status: 'ready',
                    capabilities: interpreterInfo.capabilities || []
                };
                appendReplOutput(fullName, ';; REPL session started\n');
            }
            switchReplSession(fullName);
            setStatus('REPL started: ' + fullName);
        } else {
            setStatus('Start failed: ' + res.message, true);
        }
    });
}

/* 环境浏览器 */
function loadEnvPackages() {
    window.pywebview.api.env_list_packages().then(res => {
        if (!res.success) return;
        renderEnvPackages(res.packages);
    });
}

// 全部加入补全
function selectAllPackages() {
    allPackages.forEach(pkg => {
        if (!selectedPackages.has(pkg)) {
            selectedPackages.add(pkg);
            if (!packageSymbolCache[pkg]) loadEnvSymbols(pkg, null);
        }
    });
    refreshPackageChecks();
    rebuildAutoCompleteCache();
    setStatus('All packages added to autocomplete');
}

// 全部移出补全
function deselectAllPackages() {
    selectedPackages.clear();
    refreshPackageChecks();
    rebuildAutoCompleteCache();
    setStatus('All packages removed from autocomplete');
}

// 切换单个包的补全勾选（右键菜单 & 点击标记都走这里）
function togglePackageSelect(pkg) {
    if (selectedPackages.has(pkg)) {
        selectedPackages.delete(pkg);
        setStatus(pkg + ': removed from autocomplete');
    } else {
        selectedPackages.add(pkg);
        if (!packageSymbolCache[pkg]) loadEnvSymbols(pkg, null);
        setStatus(pkg + ': added to autocomplete');
    }
    refreshPackageChecks();
    rebuildAutoCompleteCache();
}

// 刷新所有包的勾选标记（不重建 DOM，保留展开状态与滚动位置）
function refreshPackageChecks() {
    document.querySelectorAll('.env-package').forEach(item => {
        updatePackageCheck(item, item.dataset.package);
    });
}

// 更新单个包的勾选标记
function updatePackageCheck(item, pkg) {
    const check = item.querySelector('.env-package-check');
    if (!check) return;
    const on = selectedPackages.has(pkg);
    check.textContent = on ? '☑' : '☐';
    check.classList.toggle('checked', on);
    check.title = on
        ? 'Included in autocomplete — click to exclude'
        : 'Excluded from autocomplete — click to include';
}

function renderEnvPackages(packages) {
    const container = document.getElementById('env-package-list');
    container.innerHTML = '';

    if (!Array.isArray(packages)) {
        console.warn('Packages data is not an array:', packages);
        return;
    }
    // 保存完整列表快照（未过滤），供勾选/全选重绘使用
    allPackages = packages.slice();

    const keyword = (document.getElementById('env-search')?.value || '').trim().toUpperCase();

    packages.forEach(pkg => {
        if (keyword && !pkg.toUpperCase().includes(keyword)) return;

        const item = document.createElement('div');
        item.className = 'env-package';
        item.dataset.package = pkg;
        item.innerHTML = `
            <span class="env-package-check"></span>
            <span class="env-package-name"></span>
            <span class="env-package-arrow">▸</span>
        `;
        item.querySelector('.env-package-name').textContent = pkg;
        updatePackageCheck(item, pkg);

        const symbolList = document.createElement('div');
        symbolList.className = 'env-symbol-list';
        symbolList.dataset.package = pkg;

        // 左键：点在勾选方框上 → 切换补全范围；点其它位置 → 展开/收起符号
        item.addEventListener('click', (e) => {
            if (e.target.closest('.env-package-check')) {
                togglePackageSelect(pkg);
                return;
            }
            const arrow = item.querySelector('.env-package-arrow');
            if (symbolList.classList.contains('open')) {
                symbolList.classList.remove('open');
                arrow.textContent = '▸';
                expandedPackages.delete(pkg);
            } else {
                if (!symbolList.children.length) loadEnvSymbols(pkg, symbolList);
                symbolList.classList.add('open');
                arrow.textContent = '▾';
                expandedPackages.add(pkg);
            }
        });

        // 右键：补全范围管理菜单
        item.addEventListener('contextmenu', (e) => {
            e.stopPropagation();
            const items = [
                {
                    label: selectedPackages.has(pkg) ? 'Remove from autocomplete' : 'Add to autocomplete',
                    action: () => togglePackageSelect(pkg)
                },
                { divider: true },
                { label: 'Add all to autocomplete', action: selectAllPackages },
                { label: 'Remove all from autocomplete', action: deselectAllPackages }
            ];
            showContextMenu(e, items);
        });

        container.appendChild(item);
        container.appendChild(symbolList);
    });

    const pkgCountEl = document.getElementById('pkg-count');
    if (pkgCountEl) pkgCountEl.textContent = packages.length;

    // 仅恢复用户此前手动展开过的包，不再默认展开 COMMON-LISP
    expandedPackages.forEach(pkg => {
        const item = container.querySelector(`.env-package[data-package="${pkg}"]`);
        if (!item) return;
        const listEl = item.nextElementSibling;
        if (!listEl || !listEl.classList.contains('env-symbol-list')) return;
        if (!listEl.children.length) loadEnvSymbols(pkg, listEl);
        listEl.classList.add('open');
        item.querySelector('.env-package-arrow').textContent = '▾';
    });

    rebuildAutoCompleteCache();
}

function loadEnvSymbols(pkg, container) {
    window.pywebview.api.env_list_symbols(pkg).then(res => {
        if (!res.success) return;
        // 存入内存缓存，供补全使用（不依赖DOM）
        packageSymbolCache[pkg] = res.symbols.map(s => s.name);

        // 渲染DOM（仅展开时显示）
        if (container) {
            container.innerHTML = '';
            res.symbols.forEach(sym => {
                const isExported = sym.exported === "true";
                const el = document.createElement('div');
                el.className = `env-symbol ${isExported ? '' : 'env-symbol-internal'}`;
                el.innerHTML = `
                    <span>${sym.name}${isExported ? '' : ' <span style="font-size:10px;">[int]</span>'}</span>
                    <span class="env-symbol-type">${sym.type}</span>
                `;
                el.addEventListener('click', () => showSymbolInfo(pkg, sym.name));
                container.appendChild(el);
            });
        }
        rebuildAutoCompleteCache();
    });
}

function showSymbolInfo(pkg, name) {
    window.pywebview.api.env_symbol_info(pkg, name).then(res => {
        if (!res.success) return;
        const info = res.info;
        document.getElementById('symbol-info-title').textContent = info.name;

        const meta = document.getElementById('symbol-info-meta');
        meta.innerHTML = '';
        (info.types || []).forEach(t => {
            const tag = document.createElement('span');
            tag.className = 'symbol-info-tag';
            tag.textContent = t;
            meta.appendChild(tag);
        });
        const pkgTag = document.createElement('span');
        pkgTag.className = 'symbol-info-tag';
        pkgTag.textContent = 'package: ' + info.package;
        meta.appendChild(pkgTag);

        document.getElementById('symbol-info-arglist').textContent = info.arglist || '-';
        const doc = info.documentation || info.variable_doc || 'No documentation.';
        document.getElementById('symbol-info-doc').textContent = doc;

        document.getElementById('symbol-info-modal').classList.add('show');
    });
}

function closeSymbolInfo() {
    document.getElementById('symbol-info-modal').classList.remove('show');
}

/* ASDF 系统管理 */
function loadAsdfSystems() {
    window.pywebview.api.asdf_list_systems().then(res => {
        if (!res.success) {
            setStatus('ASDF list failed: ' + (res.message || ''), true);
            return;
        }
        asdfSystemsCache = Array.isArray(res.systems) ? res.systems : [];
        renderAsdfSystems();
    });
}

function renderAsdfSystems() {
    const container = document.getElementById('asdf-system-list');
    const countEl = document.getElementById('asdf-count');
    const keyword = document.getElementById('asdf-input').value.trim().toLowerCase();

    // 统一成 {name, loaded} 结构，兼容后端返回纯字符串的旧格式
    const items = asdfSystemsCache.map(it => typeof it === 'string'
        ? { name: it, loaded: false }
        : { name: it.name, loaded: it.loaded === 'true' || it.loaded === true });

    if (countEl) countEl.textContent = items.length;
    container.innerHTML = '';

    const visible = keyword ? items.filter(it => it.name.toLowerCase().includes(keyword)) : items;
    if (!visible.length) {
        container.innerHTML = `<div class="asdf-hint" style="padding:8px 12px;">${items.length ? 'No match' : 'No systems registered'}</div>`;
        return;
    }

    visible.forEach(it => {
        const el = document.createElement('div');
        el.className = 'asdf-item' + (it.loaded ? ' loaded' : '');
        el.dataset.name = it.name;
        el.title = it.loaded ? 'Already loaded · click to reload' : 'Click to load';

        const nameEl = document.createElement('span');
        nameEl.className = 'asdf-name';
        nameEl.textContent = it.name;

        const stateEl = document.createElement('span');
        stateEl.className = 'asdf-state';
        stateEl.textContent = it.loaded ? '✓ loaded' : '↓';

        el.append(nameEl, stateEl);
        el.addEventListener('click', () => loadAsdfSystem(it.name, el, stateEl));
        container.appendChild(el);
    });
}

function loadAsdfSystem(name, itemEl, stateEl) {
    if (!name) return;
    if (itemEl) {
        itemEl.classList.add('loading');
        stateEl.textContent = '…';
    }
    setStatus('Loading ASDF system: ' + name);

    window.pywebview.api.asdf_load_system(name).then(res => {
        if (itemEl) itemEl.classList.remove('loading');

        if (res.success) {
            setStatus('Loaded: ' + name);
            if (itemEl) {
                itemEl.classList.add('loaded');
                stateEl.textContent = '✓ loaded';
            }
            // 只刷新包列表，不重排系统列表，避免视觉上"没反应"
            loadEnvPackages();
        } else {
            setStatus('Load failed: ' + (res.message || name), true);
            if (itemEl) {
                itemEl.classList.add('error');
                stateEl.textContent = '✗';
                setTimeout(() => {
                    itemEl.classList.remove('error');
                    stateEl.textContent = '↓';
                }, 2000);
            }
        }
    }).catch(err => {
        if (itemEl) itemEl.classList.remove('loading');
        setStatus('Load failed: ' + err, true);
    });
}

/* 调试错误弹窗 */
function resolveErrorRange(data) {
    if (!data) return null;

    // 首选：顶层表单定位（form_line / form_line_end 是"本次提交代码"里的行号）
    if (typeof data.form_line === 'number' && data.form_line > 0) {
        if (!execContext || !execContext.tab) return null;

        const from = execContext.startLine + data.form_line - 1;
        let to = from;
        if (typeof data.form_line_end === 'number' && data.form_line_end >= data.form_line) {
            to = execContext.startLine + data.form_line_end - 1;
        }
        const range = { from, to };

        if (execContext.tab === activeTab) {
            return range;
        }
        // 用户切到了别的标签：只记录，等切回去再画
        execContext.tab.errorRange = range;
        return null;
    }

    // 兜底：文件:行号。目前后端只在 load/ASDF 的代码上才可能有值
    const loc = (data.source_location || '').trim();
    if (!loc) return null;
    const m = loc.match(/:(\d+)(?::\d+)?\s*$/);
    if (m) {
        const n = parseInt(m[1], 10) || 0;
        return { from: n, to: n };
    }
    if (/^\d+$/.test(loc)) {
        const n = parseInt(loc, 10) || 0;
        return { from: n, to: n };
    }
    return null;
}

function showDebugModal(sessionId, data) {
    // 解析并标记错误范围
    const errRange = resolveErrorRange(data);
    if (errRange && errRange.from > 0) {
        setErrorRange(errRange.from, errRange.to);
    }

    currentDebugErrorId = data?.error_id || 'unknown';
    // 错误信息兜底
    document.getElementById('debug-error-message').textContent =
        data?.message || 'Unknown runtime error occurred';
    // 源码位置兜底
    const formSpan = (typeof data?.form_line === 'number')
        ? (typeof data?.form_line_end === 'number' && data.form_line_end > data.form_line
            ? `form ${data.form_index} · line ${data.form_line}–${data.form_line_end}`
            : `form ${data.form_index} · line ${data.form_line}`)
        : null;
    const locText = (data?.source_location && data.source_location.trim())
        ? data.source_location
        : (formSpan || '-');
    document.getElementById('debug-source-loc').textContent = locText;
    // 调用栈兜底
    document.getElementById('debug-backtrace').textContent =
        data?.backtrace || 'Backtrace unavailable';

    // 重启按钮渲染，空数组也不会完全空白
    const restartsContainer = document.getElementById('debug-restarts');
    restartsContainer.innerHTML = '';
    const rawRestarts = Array.isArray(data?.restarts) ? data.restarts : [];

    // 按名称去重，保留第一个
    const seen = new Set();
    const restarts = rawRestarts.filter(r => {
        if (seen.has(r.name)) return false;
        seen.add(r.name);
        return true;
    });

    if (restarts.length === 0) {
        const tip = document.createElement('span');
        tip.style.color = 'var(--text-muted)';
        tip.style.fontSize = '11px';
        tip.textContent = 'No restart options available';
        restartsContainer.appendChild(tip);
    } else {
        restarts.forEach(r => {
            const btn = document.createElement('button');
            btn.className = 'debug-restart-btn';
            btn.textContent = r?.name || 'RESTART';
            btn.title = r?.report || '';
            btn.addEventListener('click', () => {
                window.pywebview.api.debug_action(data.error_id, r.name).then(res => {
                    if (res.success) closeDebugModal();
                });
            });
            restartsContainer.appendChild(btn);
        });
    }

    document.getElementById('debug-modal').classList.add('show');
}

function closeDebugModal() {
    document.getElementById('debug-modal').classList.remove('show');
    currentDebugErrorId = null;
}

/* 编辑器相关 */
function formatCurrentCode() {
    if (!codeEditor) return;

    const rule = getCurrentFormatRule();
    const mod = getActiveEditorModule();
    if (!rule || !mod || !mod.format) {
        setStatus('No formatter for this file type', true);
        return;
    }

    const text = codeEditor.getValue();
    const formatted = mod.format(text, rule);

    if (formatted === text) {
        setStatus('Code already formatted');
        return;
    }

    // 用 replaceRange 整文档替换：操作进入撤销历史栈，可撤销/重做
    codeEditor.operation(() => {
        const lastLine = codeEditor.lastLine();
        const lastCh = codeEditor.getLine(lastLine).length;
        codeEditor.replaceRange(
            formatted,
            { line: 0, ch: 0 },
            { line: lastLine, ch: lastCh }
        );
    });
    setStatus('Code formatted');
}

// 扩展名 → 语言
function languageForPath(path) {
    if (!path) return null;
    const dot = path.lastIndexOf('.');
    if (dot < 0) return null;
    return extensionToLanguage[path.slice(dot).toLowerCase()] || null;
}

// 无扩展名的临时缓冲区：跟随当前活动 REPL 的语言；只有一种语言时直接用它
function fallbackLanguage() {
    const fromSession = replLanguageMap[activeReplId];
    if (fromSession) return fromSession;
    const langs = Object.keys(languageProfiles);
    return langs.length === 1 ? langs[0] : null;
}

// 当前标签生效的语言 profile（未知文件类型返回 null）
function getActiveProfile() {
    if (!activeTab) return null;

    // 有路径的文件：语言只由扩展名决定，认不出来就是纯文本
    if (activeTab.path) {
        return activeTab.language ? (languageProfiles[activeTab.language] || null) : null;
    }

    // 无路径的临时缓冲区：跟随当前 REPL 的语言，或唯一的语言
    const lang = fallbackLanguage();
    return lang ? (languageProfiles[lang] || null) : null;
}

// 当前标签的格式化规则；没有语言 profile 时返回 null
function getCurrentFormatRule() {
    const formatting = getActiveProfile()?.editor?.formatting;
    if (!formatting) return null;
    return { ...DEFAULT_FORMAT_RULE, ...formatting };
}

// 当前标签对应的语言插件
function getActiveEditorModule() {
    const name = getActiveProfile()?.editor?.module;
    if (!name || typeof EditorRegistry === 'undefined') return null;
    return EditorRegistry.get(name);
}

// 把当前标签的语言配置应用到编辑器
function applyEditorProfile() {
    if (!codeEditor) return;

    const editorCfg = getActiveProfile()?.editor || {};
    const mod = getActiveEditorModule();

    codeEditor.setOption('mode', (mod && mod.createMode) ? mod.createMode() : null);
    codeEditor.setOption('tabSize', editorCfg.tab_size || 2);
    codeEditor.setOption('indentUnit', editorCfg.indent_unit || 2);
    codeEditor.setOption('indentWithTabs', editorCfg.use_spaces === false);
}

/* 代码补全 */
function rebuildAutoCompleteCache() {
    const seen = new Set();
    autoCompleteSymbols = [];

    // 1. 加入所有已勾选包的符号（从内存缓存读取，不依赖DOM展开）
    selectedPackages.forEach(pkg => {
        const symbols = packageSymbolCache[pkg];
        if (!symbols) return;
        symbols.forEach(name => {
            const key = name.toLowerCase();
            if (!seen.has(key)) {
                seen.add(key);
                autoCompleteSymbols.push(name);
            }
        });
    });

    // 2. 加入所有包名（用于包名补全）
    document.querySelectorAll('.env-package-name').forEach(el => {
        const name = el.textContent.trim();
        if (!name) return;
        const key = name.toLowerCase();
        if (!seen.has(key)) {
            seen.add(key);
            autoCompleteSymbols.push(name);
        }
    });
}

function lispAutoComplete(cm) {
    const cursor = cm.getCursor();
    const line = cm.getLine(cursor.line);
    const ch = cursor.ch;

    // 向前匹配标识符
    let start = ch;
    while (start > 0 && /[a-zA-Z0-9\-+*=<>?/:%&$#]/.test(line.charAt(start - 1))) {
        start--;
    }
    const prefix = line.slice(start, ch);
    if (prefix.length < 1) return null;

    // 判断前缀的大小写模式
    const isAllLower = /^[a-z0-9\-+*=<>?/:%&$#]+$/.test(prefix);
    const isAllUpper = /^[A-Z0-9\-+*=<>?/:%&$#]+$/.test(prefix);

    // 过滤匹配（不区分大小写）
    const prefixLower = prefix.toLowerCase();
    const matches = autoCompleteSymbols.filter(s =>
        s.toLowerCase().startsWith(prefixLower)
    ).slice(0, 20);

    if (matches.length === 0) return null;

    // 根据前缀模式转换补全文本的大小写
    const list = matches.map(text => {
        let result = text;
        if (isAllLower) {
            result = text.toLowerCase();
        } else if (isAllUpper) {
            result = text.toUpperCase();
        }
        return { text: result };
    });

    return {
        list: list,
        from: CodeMirror.Pos(cursor.line, start),
        to: CodeMirror.Pos(cursor.line, ch)
    };
}

/* 错误行标记（整段顶层表单范围） */
/* 高亮"钉"在行号上：编辑代码时不跟文本移动；按标签各自保存，切换标签后恢复；
   下次提交执行时清除。 */

// 只清除视觉标记，不动 errorLineRange 和标签记录
function clearErrorLineMarker() {
    if (!codeEditor) return;
    for (const h of errorLineMarkers) {
        try {
            codeEditor.removeLineClass(h, 'background', 'error-line');
        } catch (e) {
            // 文档被 setValue 整体替换后句柄可能已失效，忽略
        }
    }
    errorLineMarkers = [];
}

// 把标记画到 [from, to] 这段行上（1 起，含两端），scroll 为 true 时滚到范围上沿
function paintErrorRange(from, to, scroll) {
    clearErrorLineMarker();
    if (!codeEditor || !from || from <= 0) return;

    const last = codeEditor.lastLine();
    let a = from - 1;
    let b = (to && to >= from ? to : from) - 1;
    if (a < 0) a = 0;
    if (b > last) b = last;
    if (a > last || b < a) return;

    for (let i = a; i <= b; i++) {
        try {
            errorLineMarkers.push(codeEditor.addLineClass(i, 'background', 'error-line'));
        } catch (e) {
            console.error('Failed to paint error line:', e);
            break;
        }
    }

    if (scroll) {
        codeEditor.scrollIntoView({ line: Math.max(0, a - 3), ch: 0 }, 100);
    }
}

// 设置错误范围：同时记到当前标签，供切换标签后恢复
function setErrorRange(from, to) {
    errorLineRange = {
        from: from > 0 ? from : 0,
        to: (to && to >= from) ? to : (from > 0 ? from : 0)
    };
    if (activeTab) activeTab.errorRange = { ...errorLineRange };
    paintErrorRange(errorLineRange.from, errorLineRange.to, true);
    if (codeEditor) codeEditor.refresh();
}

// 清除错误标记：视觉 + 状态 + 标签记录
function clearErrorLine() {
    errorLineRange = { from: 0, to: 0 };
    if (activeTab) activeTab.errorRange = { from: 0, to: 0 };
    clearErrorLineMarker();
}

// 按标签记录重画（不滚动，避免切标签时视口乱跳）
function restoreErrorLineForTab(tab) {
    const r = tab && tab.errorRange ? tab.errorRange : null;
    // errorLine 是上一版单行状态的兼容字段
    const from = (r && r.from) || (tab && tab.errorLine) || 0;
    const to = (r && r.to) || from;
    errorLineRange = { from, to };
    paintErrorRange(from, to, false);
}

/* ========== 事件 ========== */
/* 面板折叠与分栏拖拽 */
toggleLeftBtn.onclick = () => {
    leftSidebar.classList.toggle('collapsed');
    toggleLeftBtn.classList.toggle('active');
};

toggleRightBtn.onclick = () => {
    rightSidebar.classList.toggle('collapsed');
    toggleRightBtn.classList.toggle('active');
};

splitter.addEventListener('mousedown', (e) => {
    isDragging = true;
    startY = e.clientY;
    startEditorFlex = parseFloat(getComputedStyle(editorPanel).flexGrow);
    startReplFlex = parseFloat(getComputedStyle(replPanel).flexGrow);
    document.body.style.userSelect = 'none';
    e.preventDefault();
});

document.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    const deltaY = e.clientY - startY;
    const centerHeight = centerArea.clientHeight;
    const deltaRatio = deltaY / centerHeight;
    const newEditorFlex = Math.max(0.5, Math.min(5, startEditorFlex + deltaRatio));
    const newReplFlex = Math.max(0.5, Math.min(5, startReplFlex - deltaRatio));
    editorPanel.style.flex = newEditorFlex.toString();
    replPanel.style.flex = newReplFlex.toString();
});

document.addEventListener('mouseup', () => {
    if (isDragging) {
        isDragging = false;
        document.body.style.userSelect = '';
    }
});

/* 菜单栏 */
menuItems.forEach(item => {
    const menu = item.querySelector('.dropdown-menu');
    if (!menu) return;
    item.addEventListener('click', (e) => {
        e.stopPropagation();
        menuItems.forEach(other => {
            if (other !== item) other.classList.remove('open');
        });
        item.classList.toggle('open');
    });
});

document.addEventListener('click', () => {
    menuItems.forEach(item => item.classList.remove('open'));
});

// 禁用原生右键菜单，为后续自定义右键菜单做准备
document.addEventListener('contextmenu', (e) => e.preventDefault());

// 点击页面任意位置关闭右键菜单
document.addEventListener('click', hideContextMenu);
document.addEventListener('mousedown', (e) => {
    if (!contextMenuEl.contains(e.target)) hideContextMenu();
});

// 文件树空白处右键菜单
fileTreeEl.addEventListener('contextmenu', (e) => {
    if (e.target !== fileTreeEl && !e.target.closest('.file-tree')) return;
    const items = [
        { label: 'New File', action: createFile },
        { label: 'New Folder', action: createFolder },
        { divider: true },
        {
            label: 'Paste', action: () => {
                window.pywebview.api.paste_file(currentDir).then(res => {
                    if (res.success) loadDirectory(currentDir); else setStatus('Paste failed: ' + res.message, true);
                });
            }
        },
        { divider: true },
        {
            label: 'Set as Workspace', action: () => {
                window.pywebview.api.set_workspace_from_file(currentDir).then(res => {
                    if (res.success) {
                        setStatus('Workspace: ' + res.workspace);
                        workspacePath = res.workspace;
                        updateWorkspaceDisplay(res.workspace);
                        loadDirectory(res.workspace);
                    } else {
                        setStatus('Failed: ' + res.message, true);
                    }
                });
            }
        },
        { divider: true },
        { label: 'Refresh', action: () => loadDirectory(currentDir) }
    ];
    showContextMenu(e, items);
});

/* 确认弹窗 */
document.getElementById('confirm-modal-cancel').onclick = closeConfirmModal;
document.getElementById('confirm-modal-ok').onclick = () => {
    if (confirmCallback) confirmCallback();
    closeConfirmModal();
};

/* 初始化（等待 PyWebView API 就绪） */
window.addEventListener('pywebviewready', async function () {
    // 先读用户设置，再建编辑器，避免"先按默认渲染再跳一下"
    if (window.Cretaceous && window.Cretaceous.Settings) {
        await window.Cretaceous.Settings.load();
    }

    /* ---------- 函数 ---------- */
    function runCode() {
        clearErrorLine();
        execContext = null; // 来自 REPL 输入框，不是编辑器里的代码，不标记

        const input = document.getElementById('repl-input');
        const code = input.value.trim();
        if (!code) return;
        appendReplOutput(activeReplId, '>> ' + code);
        input.value = '';
        window.pywebview.api.execute_code(code).then(res => {
            if (!res.success) {
                appendReplOutput(activeReplId, res.message, true);
            }
        });
        // 执行完成后延迟刷新环境
        setTimeout(() => loadEnvPackages(), 300);
    }

    function sendInput() {
        const input = document.getElementById('repl-input');
        const text = input.value;
        if (!text) return;
        window.pywebview.api.send_input(text + '\n');
        appendOutput('<< ' + text);
        input.value = '';
    }

    function loadFileToEditor() {
        showFileSelectDialog('Open File', 'file', (filePath) => openFileFromPath(filePath));
    }

    function runFile() {
        clearErrorLine();

        // 整缓冲区提交，代码第 1 行就是编辑器第 1 行
        execContext = { replId: activeReplId, tab: activeTab, startLine: 1 };

        const code = codeEditor.getValue();
        if (!code.trim()) {
            return;
        }
        appendReplOutput(activeReplId, `>> ; Run file: ${activeTab ? activeTab.name : 'untitled'}`);
        window.pywebview.api.execute_code(code).then(res => {
            if (!res.success) {
                appendReplOutput(activeReplId, res.message, true);
            }
        });
        // 执行完成后延迟刷新环境
        setTimeout(() => loadEnvPackages(), 300);
    }

    function runSelection() {
        clearErrorLine();

        const sel = codeEditor.getSelection();
        const code = sel || codeEditor.getValue();
        if (!code.trim()) {
            return;
        }
        // 有选区时，提交代码的第 1 行对应选区起始行；没选区就退回整缓冲区
        execContext = {
            replId: activeReplId,
            tab: activeTab,
            startLine: sel ? codeEditor.getCursor('from').line + 1 : 1
        };

        appendReplOutput(activeReplId, '>> ; Run selection');
        window.pywebview.api.execute_code(code).then(res => {
            if (!res.success) {
                appendReplOutput(activeReplId, res.message, true);
            }
        });
        // 执行完成后延迟刷新环境
        setTimeout(() => loadEnvPackages(), 300);
    }

    function saveCurrentFile() {
        if (!activeTab) return;
        if (!activeTab.path) {
            saveFileAs();
            return;
        }
        // 同步最新内容
        activeTab.content = codeEditor.getValue();
        window.pywebview.api.save_file(activeTab.path, activeTab.content).then(res => {
            if (res.success) {
                activeTab.dirty = false;
                renderTabs();
                setStatus('Saved: ' + activeTab.path);
            } else {
                setStatus('Save failed: ' + res.message, true);
            }
        });
    }

    function saveFileAs() {
        const defaultName = activeTab && activeTab.name !== 'untitled' ? activeTab.name : 'untitled.lisp';
        showFileSelectDialog('Save As', 'save', (fullPath) => {
            activeTab.path = fullPath;
            activeTab.name = fullPath.split(/[\\/]/).pop();
            activeTab.language = languageForPath(fullPath);
            applyEditorProfile();
            saveCurrentFile();
        }, defaultName);
    }

    /* ---------- 事件 ---------- */
    // 解释器列表（后续迁移到选择入口）
    window.pywebview.api.get_available_interpreters().then(list => {
        console.log('Detected interpreters:', list);
        // 缓存解释器信息，方便后续按名称查能力
        list.forEach(item => {
            const fullName = `${item.language}_${item.interpreter}`;
            availableInterpretersMap[fullName] = item;
            replLanguageMap[fullName] = item.language;
        });
        // 初始无会话，默认隐藏 ASDF 面板
        const asdfSection = document.getElementById('asdf-section');
        if (asdfSection) asdfSection.style.display = 'none';
    });

    // 语言级编辑器配置（来自 rules/lib/*.yaml）
    window.pywebview.api.get_language_profiles().then(res => {
        if (!res || !res.success) return;
        languageProfiles = res.profiles || {};

        extensionToLanguage = {};
        for (const lang in languageProfiles) {
            const exts = languageProfiles[lang].supported_extensions || [];
            for (const ext of exts) {
                extensionToLanguage[String(ext).toLowerCase()] = lang;
            }
        }

        // profile 是异步拿到的，加载完给当前标签补设一次
        applyEditorProfile();
    });

    window.onReplResult = function (sessionId, text) {
        appendReplOutput(sessionId, text.trim());
    };

    window.onDebugEvent = function (sessionId, dataStr) {
        try {
            const data = typeof dataStr === 'string' ? JSON.parse(dataStr) : dataStr;
            showDebugModal(sessionId, data);
        } catch (e) {
            console.error('Debug event parse failed:', e);
        }
    };

    document.getElementById('debug-close-btn').onclick = closeDebugModal;

    // REPL 事件绑定
    document.getElementById('run-btn').onclick = runCode;

    document.getElementById('repl-input').addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey) {
            e.preventDefault();
            runCode();
        }
        if (e.key === 'Enter' && e.ctrlKey) {
            e.preventDefault();
            sendInput();
        }
    });

    document.getElementById('new-repl-btn').onclick = showReplSelectDialog;
    document.getElementById('repl-select-cancel').onclick = closeReplSelectDialog;

    document.getElementById('clear-btn').onclick = () => {
        if (!activeReplId) {
            return;
        }
        replSessions[activeReplId].output = '';
        document.getElementById('repl-output').innerHTML = '';
    };

    document.getElementById('copy-btn').onclick = () => {
        if (!activeReplId) return;
        const fullText = document.getElementById('repl-output').innerText.trim();
        if (!fullText) return;
        // 写入剪贴板用前端原生API，无权限提示，稳定不崩溃
        navigator.clipboard.writeText(fullText).then(() => {
            const btn = document.getElementById('copy-btn');
            const original = btn.textContent;
            btn.textContent = 'Copied';
            setTimeout(() => btn.textContent = original, 1000);
        }).catch(err => console.error('Copy failed:', err));
    };


    document.getElementById('interrupt-btn').onclick = () => {
        window.pywebview.api.interrupt_repl().then(res => {
            if (res.success) appendOutput(res.result.trim());
        });
    };

    document.getElementById('restart-btn').onclick = () => {
        setStatus('Restarting REPL...');
        window.pywebview.api.restart_repl().then(res => {
            if (res.success) {
                setStatus('Session ready.');
                appendOutput(';; REPL restarted\n');
                document.getElementById('repl-input').disabled = false;
                document.getElementById('run-btn').disabled = false;
                document.getElementById('repl-copy-btn').disabled = false;
                document.getElementById('repl-paste-btn').disabled = false;
                loadEnvPackages();
            } else {
                setStatus('Restart failed: ' + res.message, true);
            }
        });
    };

    replInput.addEventListener('keyup', () => {
        replCopyBtn.disabled = replInput.selectionStart === replInput.selectionEnd;
    });
    replInput.addEventListener('mouseup', () => {
        replCopyBtn.disabled = replInput.selectionStart === replInput.selectionEnd;
    });

    replCopyBtn.onclick = () => {
        const text = replInput.value.substring(replInput.selectionStart, replInput.selectionEnd);
        if (text) window.pywebview.api.set_clipboard_text(text);
    };
    replPasteBtn.onclick = () => {
        window.pywebview.api.get_clipboard_text().then(res => {
            if (!res.success) return;
            const text = res.text;
            const start = replInput.selectionStart;
            const end = replInput.selectionEnd;
            replInput.value = replInput.value.substring(0, start) + text + replInput.value.substring(end);
            replInput.selectionStart = replInput.selectionEnd = start + text.length;
            replInput.focus();
        });
    };

    // 文件操作绑定
    document.getElementById('open-folder-btn').onclick = () => {
        showFileSelectDialog('Select Workspace Folder', 'folder', (folderPath) => {
            window.pywebview.api.set_workspace_from_file(folderPath).then(res => {
                if (res.success) {
                    setStatus('Workspace: ' + res.workspace);
                    workspacePath = res.workspace;
                    updateWorkspaceDisplay(res.workspace);
                    loadDirectory(res.workspace); // 改为直接传路径，不再用 null
                }
            });
        });
    };

    document.getElementById('open-file-btn').onclick = loadFileToEditor;
    // 工具栏保存按钮
    document.getElementById('save-btn').onclick = saveCurrentFile;
    document.getElementById('save-as-btn').onclick = saveFileAs;

    // 工具栏新建标签
    document.getElementById('new-editor-tab-btn').onclick = createNewEditorTab;
    document.getElementById('new-repl-toolbar-btn').onclick = showReplSelectDialog;


    document.getElementById('run-file-btn').onclick = runFile;
    document.getElementById('run-selection-btn').onclick = runSelection;

    document.getElementById('file-up-btn').onclick = () => {
        if (currentDir === DRIVES_VIEW) return; // 已在盘符层，禁止再向上
        if (isWindowsRoot(currentDir)) {
            loadDriveTree();
        } else {
            loadDirectory(getParentDir(currentDir));
        }
    };
    document.getElementById('file-refresh-btn').onclick = () => loadDirectory(currentDir);

    document.getElementById('new-file-btn').onclick = createFile;
    document.getElementById('new-folder-btn').onclick = createFolder;

    // 选择弹窗按钮
    document.getElementById('file-select-up').onclick = () => {
        if (fileSelectCurrentDir === DRIVES_VIEW) return; // 已在盘符层
        if (isWindowsRoot(fileSelectCurrentDir)) {
            // 到达盘符根目录，切换到盘符选择列表
            loadDriveSelectList();
        } else {
            loadFileSelectList(getParentDir(fileSelectCurrentDir));
        }
    };
    document.getElementById('file-select-refresh').onclick = () => loadFileSelectList(fileSelectCurrentDir);
    document.getElementById('file-select-cancel').onclick = closeFileSelectDialog;
    document.getElementById('file-select-ok').onclick = () => {
        if (fileSelectMode === 'save') {
            // 保存模式：当前目录 + 输入的文件名
            const name = document.getElementById('file-save-name-input').value.trim();
            if (!name || !fileSelectCurrentDir) return;
            const sep = fileSelectCurrentDir.includes('\\') ? '\\' : '/';
            const fullPath = fileSelectCurrentDir.endsWith(sep) ? fileSelectCurrentDir + name : fileSelectCurrentDir + sep + name;
            if (fileSelectCallback) {
                fileSelectCallback(fullPath);
                closeFileSelectDialog();
            }
            return;
        }
        if (fileSelectMode === 'folder' && !fileSelectSelectedPath) {
            fileSelectSelectedPath = fileSelectCurrentDir;
        }
        if (fileSelectSelectedPath && fileSelectCallback) {
            fileSelectCallback(fileSelectSelectedPath);
            closeFileSelectDialog();
        }
    };

    document.getElementById('create-modal-cancel').onclick = closeCreateModal;
    document.getElementById('create-modal-ok').onclick = () => {
        const name = document.getElementById('create-modal-input').value.trim();
        if (name && modalCallback) modalCallback(name);
        closeCreateModal();
    };
    document.getElementById('create-modal-input').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') document.getElementById('create-modal-ok').click();
        if (e.key === 'Escape') closeCreateModal();
    });

    // 环境浏览器
    document.getElementById('env-refresh-btn').onclick = loadEnvPackages;
    document.getElementById('env-search').addEventListener('input', loadEnvPackages);
    document.getElementById('symbol-info-close').onclick = closeSymbolInfo;

    // ASDF 面板
    document.getElementById('asdf-refresh-btn').onclick = loadAsdfSystems;
    document.getElementById('asdf-load-btn').onclick = () => {
        const name = document.getElementById('asdf-input').value.trim();
        loadAsdfSystem(name);
    };
    // 输入框实时过滤系统列表
    document.getElementById('asdf-input').addEventListener('input', () => {
        renderAsdfSystems();
    });

    document.getElementById('asdf-load-file-btn').onclick = () => {
        showFileSelectDialog('Load ASD File', 'file', (filePath) => {
            setStatus('Loading ASD file...');
            window.pywebview.api.asdf_load_asd_file(filePath).then(res => {
                if (res.success) {
                    setStatus('ASD loaded successfully');
                    loadAsdfSystems();
                    loadEnvPackages();
                } else {
                    setStatus('Load failed: ' + res.message, true);
                }
            });
        });
    };

    /* ---------- 初始化 ---------- */
    const initial = { path: null, name: 'untitled', content: '', dirty: false, language: null };
    openTabs.push(initial);
    activeTab = initial;
    renderTabs();

    // REPL 初始空状态
    renderReplTabs();
    const outputEl = document.getElementById('repl-output');
    outputEl.innerHTML = '<div style="color: var(--text-muted);">No active REPL session. Click "+ REPL" to start one.</div>';

    // 先获取工作区绝对路径，供文件浏览器与选择弹窗做目录导航
    window.pywebview.api.get_workspace().then(ws => {
        if (ws.success) {
            workspacePath = ws.workspace;
            updateWorkspaceDisplay(ws.workspace);
        }
        loadDirectory(workspacePath);
    });

    // 启动后加载环境浏览器（有活动会话时）
    if (activeReplId) {
        loadEnvPackages();
    }

    // ===== 初始化 CodeMirror 编辑器 =====
    // 用户设置（读不到时 get 会回落到内置默认值）
    const SET = (window.Cretaceous && window.Cretaceous.Settings) || null;
    const tabSize = SET ? SET.get('editor.tabSize', 2) : 2;

    codeEditor = CodeMirror.fromTextArea(editorEl, {
        theme: 'particle-glow',
        lineNumbers: SET ? SET.get('editor.lineNumbers', false) : false,
        lineWrapping: SET ? SET.get('editor.wordWrap', true) : true,
        matchBrackets: false,
        autoCloseBrackets: true,
        tabSize: tabSize,
        indentUnit: tabSize,
        indentWithTabs: false,
        electricChars: true,
        styleActiveLine: true
    });

    // 括号配对高亮：自实现，替代官方 matchbrackets（见 js/editor/brackets.js）
    if (window.CretaceousBrackets) window.CretaceousBrackets.attach(codeEditor);

    // 启动后没有打开任何文件 → 显示欢迎页
    if (window.Cretaceous && window.Cretaceous.Pages) window.Cretaceous.Pages.syncWelcome();

    // 字号（CSS 变量）与侧栏展开状态一并应用
    if (SET) SET.apply();

    // 恢复上次的会话（标签页 + 工作区）；恢复完才允许写盘，避免用空状态覆盖快照
    if (window.Cretaceous && window.Cretaceous.Session) {
        await window.Cretaceous.Session.restore();
        window.Cretaceous.Session.arm();
    }

    codeEditor.on('change', () => {
        // 载入标签内容的过程不算用户修改
        if (suppressDirtyMark) return;
        // 内容和标签缓存完全一致时，不标记脏（切换标签/打开文件场景）
        if (activeTab && codeEditor.getValue() === activeTab.content) {
            return;
        }
        markDirty();
    });

    // 编辑代码时错误高亮钉在原行号上，不随文本移动
    codeEditor.on('change', () => {
        if (errorLineRange.from > 0) {
            paintErrorRange(errorLineRange.from, errorLineRange.to, false);
        }
    });

    // 失去焦点时同步内容到当前标签
    codeEditor.on('blur', () => {
        if (activeTab) {
            activeTab.content = codeEditor.getValue();
        }
    });

    // 编辑器右键菜单
    codeEditor.on('contextmenu', (cm, e) => {
        const hasSelection = codeEditor.somethingSelected();
        const items = [
            { label: 'Undo', action: () => codeEditor.undo() },
            { label: 'Redo', action: () => codeEditor.redo() },
            { divider: true },
            {
                label: 'Cut', disabled: !hasSelection, action: () => {
                    const selected = codeEditor.getSelection();
                    window.pywebview.api.set_clipboard_text(selected);
                    codeEditor.replaceSelection('');
                }
            },
            {
                label: 'Copy', disabled: !hasSelection, action: () => {
                    window.pywebview.api.set_clipboard_text(codeEditor.getSelection());
                }
            },
            {
                label: 'Paste', action: () => {
                    window.pywebview.api.get_clipboard_text().then(res => {
                        if (!res.success) return;
                        codeEditor.replaceSelection(res.text);
                    });
                }
            },
            { divider: true },
            { label: 'Select All', action: () => codeEditor.execCommand('selectAll') },
            { divider: true },
            { label: 'Format Code', action: formatCurrentCode },
            { divider: true },
            {
                label: 'Load as ASD System',
                action: () => {
                    if (!activeTab?.path) {
                        setStatus('No file saved', true);
                        return;
                    }
                    setStatus('Loading ASD: ' + activeTab.name);
                    window.pywebview.api.asdf_load_asd_file(activeTab.path).then(res => {
                        if (res.success) {
                            setStatus('ASD loaded: ' + activeTab.name);
                            loadAsdfSystems();
                            loadEnvPackages();
                        } else {
                            setStatus('Load failed: ' + res.message, true);
                        }
                    });
                }
            }
        ];
        showContextMenu(e, items);
    });

    // ===== 按键绑定：补全 + 缩进 + 回车自动缩进 =====
    codeEditor.setOption('extraKeys', {
        Tab: function (cm) {
            // 先尝试接受补全：有激活提示则选中，无提示则值不变
            const before = cm.getValue();
            cm.execCommand('acceptHint');
            if (cm.getValue() !== before) {
                return true;
            }
            // 无补全时：增加缩进，阻止焦点跳出编辑器
            cm.execCommand('indentMore');
            return true;
        },
        'Shift-Tab': function (cm) {
            cm.execCommand('indentLess');
            return true;
        },
        Enter: function (cm) {
            // 先尝试接受补全
            const beforeValue = cm.getValue();
            cm.execCommand('acceptHint');
            if (cm.getValue() !== beforeValue) {
                return true;
            }

            // 无补全时：回车自动缩进，具体算法交给语言插件
            const mod = getActiveEditorModule();
            const indent = (mod && mod.indentAfterNewline)
                ? mod.indentAfterNewline(cm, getCurrentFormatRule())
                : 0;
            cm.replaceSelection('\n' + ' '.repeat(Math.max(0, indent)));
            return true;
        }
    });

    // ===== 输入防抖触发补全 =====
    codeEditor.on('change', function (cm, change) {
        if (change.origin !== '+input') return;
        if (SET && SET.get('editor.autoComplete', true) === false) return;
        clearTimeout(hintTimer);
        hintTimer = setTimeout(() => {
            // 兜底：缓存为空时尝试重建一次
            if (autoCompleteSymbols.length === 0) {
                rebuildAutoCompleteCache();
            }
            if (autoCompleteSymbols.length === 0) return;
            CodeMirror.showHint(cm, lispAutoComplete, {
                completeSingle: false,
                alignWithWord: true,
                closeOnUnfocus: true
            });
        }, 150);
    });

    // 补全关闭时清空引用
    codeEditor.on('endCompletion', () => {
        hintWidget = null;
    });

    // 布局稳定后双重刷新，确保高度撑满
    setTimeout(() => {
        codeEditor.refresh();
        // 窗口大小变化时自动刷新高度
        window.addEventListener('resize', () => codeEditor.refresh());
    }, 50);


    /* ===== 命令注册：菜单与快捷键共用同一份定义 ===== */
    (function registerCommands() {
        const C = window.Cretaceous && window.Cretaceous.Commands;
        if (!C) {
            console.warn('[app] 命令层未加载，菜单和快捷键不可用');
            return;
        }

        // 选工作区文件夹（原菜单内联逻辑，抽出来复用）
        function openWorkspaceDialog() {
            showFileSelectDialog('Select Workspace Folder', 'folder', function (folderPath) {
                window.pywebview.api.set_workspace_from_file(folderPath).then(function (res) {
                    if (res.success) {
                        setStatus('Workspace: ' + res.workspace);
                        workspacePath = res.workspace;
                        updateWorkspaceDisplay(res.workspace);
                        loadDirectory(res.workspace);
                    } else {
                        setStatus('Failed: ' + res.message, true);
                    }
                });
            });
        }

        // 按路径直接设置工作区（欢迎页 Recent 的文件夹用）
        window.Cretaceous.setWorkspaceByPath = function (folderPath) {
            window.pywebview.api.set_workspace_from_file(folderPath).then(function (res) {
                if (res.success) {
                    setStatus('Workspace: ' + res.workspace);
                    workspacePath = res.workspace;
                    updateWorkspaceDisplay(res.workspace);
                    loadDirectory(res.workspace);
                    if (window.Cretaceous.Pages) window.Cretaceous.Pages.renderRecent();
                } else {
                    setStatus('Failed: ' + res.message, true);
                }
            });
        };

        // 把当前文件所在目录设为工作区
        function setWorkspaceFromActiveFile() {
            if (!activeTab || !activeTab.path) {
                setStatus('No file opened', true);
                return;
            }
            window.pywebview.api.set_workspace_from_file(activeTab.path).then(function (res) {
                if (res.success) {
                    setStatus('Workspace: ' + res.workspace);
                    workspacePath = res.workspace;
                    updateWorkspaceDisplay(res.workspace);
                    loadDirectory(res.workspace);
                } else {
                    setStatus('Failed: ' + res.message, true);
                }
            });
        }

        function clickIfPresent(id) {
            const el = document.getElementById(id);
            if (el) el.click();
        }

        C.registerAll([
            /* ---- 文件 ---- */
            { id: 'file.new', label: 'New File', keys: 'Ctrl+N', run: createFile },
            { id: 'file.newTab', label: 'New Editor Tab', keys: 'Ctrl+T', run: createNewEditorTab },
            { id: 'file.newFolder', label: 'New Folder', run: createFolder },
            { id: 'file.open', label: 'Open File', keys: 'Ctrl+O', run: loadFileToEditor },
            { id: 'file.openFolder', label: 'Open Folder', keys: 'Ctrl+Shift+O', run: openWorkspaceDialog },
            {
                id: 'file.quickOpen', label: 'Quick Open File', keys: 'Ctrl+P',
                when: function () { return !(window.Cretaceous.QuickOpen && window.Cretaceous.QuickOpen.isOpen()); },
                run: function () {
                    const QO = window.Cretaceous.QuickOpen;
                    if (!QO) { setStatus('Quick open not loaded', true); return; }
                    QO.showFiles({
                        onPick: openFileFromPath,
                        isOpen: function (path) { return !!findTab(path); },
                        onClose: function () { if (codeEditor) codeEditor.focus(); }
                    });
                }
            },
            { id: 'file.save', label: 'Save', keys: 'Ctrl+S', run: saveCurrentFile },
            { id: 'file.saveAs', label: 'Save As', keys: 'Ctrl+Shift+S', run: saveFileAs },
            {
                id: 'file.closeTab', label: 'Close Tab', keys: 'Ctrl+W',
                when: function () { return !!activeTab; },
                run: function () { if (activeTab) closeTab(activeTab); }
            },
            { id: 'file.setWorkspace', label: 'Set as Workspace', run: setWorkspaceFromActiveFile },
            { id: 'file.exit', label: 'Exit', run: function () { window.close(); } },
            { id: 'settings.open', label: 'Settings', keys: 'Ctrl+,', run: function () { SET.openDialog(); } },

            /* ---- 帮助 ---- */
            { id: 'help.welcome', label: 'Welcome Page', run: function () { window.Cretaceous.Pages.showWelcome(); } },
            { id: 'help.shortcuts', label: 'Keyboard Shortcuts', keys: 'F1', run: function () { window.Cretaceous.Pages.openShortcuts(); } },
            { id: 'help.homepage', label: 'Project Homepage', run: function () { window.Cretaceous.Pages.openHomepage(); } },
            { id: 'help.about', label: 'About', run: function () { window.Cretaceous.Pages.openAbout(); } },

            /* ---- 编辑 ----
             * bind:false：只在菜单里显示快捷键，不抢按键。
             * Ctrl+Z / Ctrl+C / Ctrl+V 必须留给 CodeMirror 和系统原生处理，
             * 否则 REPL 输入框里按 Ctrl+Z 会误操作代码编辑器。 */
            { id: 'edit.undo', label: 'Undo', keys: 'Ctrl+Z', bind: false, scope: 'editor', run: function () { codeEditor.undo(); } },
            { id: 'edit.redo', label: 'Redo', keys: 'Ctrl+Y', bind: false, scope: 'editor', run: function () { codeEditor.redo(); } },
            { id: 'edit.cut', label: 'Cut', keys: 'Ctrl+X', bind: false, scope: 'editor', run: function () { codeEditor.execCommand('cut'); } },
            { id: 'edit.copy', label: 'Copy', keys: 'Ctrl+C', bind: false, scope: 'editor', run: function () { codeEditor.execCommand('copy'); } },
            { id: 'edit.paste', label: 'Paste', keys: 'Ctrl+V', bind: false, scope: 'editor', run: function () { codeEditor.execCommand('paste'); } },
            { id: 'edit.selectAll', label: 'Select All', keys: 'Ctrl+A', bind: false, scope: 'editor', run: function () { codeEditor.execCommand('selectAll'); } },
            {
                id: 'edit.gotoLine', label: 'Go to Line', keys: 'Ctrl+G',
                when: function () { return !!codeEditor && !(window.Cretaceous.QuickOpen && window.Cretaceous.QuickOpen.isOpen()); },
                run: function () {
                    const QO = window.Cretaceous.QuickOpen;
                    if (!QO) { setStatus('Quick open not loaded', true); return; }
                    QO.showGotoLine({ getEditor: function () { return codeEditor; } });
                }
            },
            { id: 'edit.format', label: 'Format Code', keys: 'Ctrl+Alt+L', run: formatCurrentCode },

            /* ---- 视图 ---- */
            { id: 'view.leftSidebar', label: 'Toggle Left Sidebar', keys: 'Ctrl+B', run: function () { toggleLeftBtn.click(); } },
            { id: 'view.rightSidebar', label: 'Toggle Right Sidebar', keys: 'Ctrl+E', run: function () { toggleRightBtn.click(); } },
            {
                id: 'view.wordWrap', label: 'Toggle Word Wrap', keys: 'Alt+Z',
                run: function () {
                    if (!codeEditor) return;
                    codeEditor.setOption('lineWrapping', !codeEditor.getOption('lineWrapping'));
                }
            },
            { id: 'view.refresh', label: 'Refresh Layout', run: function () { if (codeEditor) codeEditor.refresh(); } },

            /* ---- 工作区 ---- */
            { id: 'ws.setWorkspace', label: 'Set as Workspace', run: setWorkspaceFromActiveFile },
            { id: 'ws.refreshFiles', label: 'Refresh File Tree', keys: 'Ctrl+R', run: function () { loadDirectory(currentDir); } },
            { id: 'ws.refreshEnv', label: 'Refresh Environment', run: function () { loadEnvPackages(); } },
            { id: 'ws.refreshAsdf', label: 'Refresh ASDF Systems', run: function () { loadAsdfSystems(); } },
            { id: 'ws.runFile', label: 'Run File', keys: 'F5', run: runFile },
            { id: 'ws.runSelection', label: 'Run Selection', keys: 'Shift+F5', run: runSelection },
            { id: 'ws.newRepl', label: 'New REPL', keys: 'Ctrl+Shift+R', run: showReplSelectDialog },
            { id: 'ws.clearRepl', label: 'Clear REPL Output', run: function () { clickIfPresent('clear-btn'); } },
            { id: 'ws.interruptRepl', label: 'Interrupt', run: function () { clickIfPresent('interrupt-btn'); } },
            { id: 'ws.restartRepl', label: 'Restart REPL', run: function () { clickIfPresent('restart-btn'); } }
        ]);

        C.bindMenus();
    })();

});