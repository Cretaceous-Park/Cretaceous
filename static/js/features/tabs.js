/* ==========================================================================
 * Cretaceous — 编辑器标签 / 内置确认弹窗
 *
 * 本文件是普通脚本，没有 IIFE，
 * 与 app-state.js / app-utils.js / features/*.js 共享同一个全局作用域：
 * 全局变量和函数在其它文件里可以直接用，不需要 import。
 * ========================================================================== */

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
        showConfirm(tr('confirm.closeUnsaved', { name: tab.name }), () => doCloseTab(tab));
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

