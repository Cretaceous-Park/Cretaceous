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
        el.className = 'tab' + (tab === activeTab ? ' active' : '') +
            (tab.deleted ? ' tab-deleted' : '');
        const label = (tab.dirty ? '*' : '') + tab.name + (tab.deleted ? tr('tabs.deleted') : '');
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

    // 标题跟着标签走（未保存带 *）
    syncWindowTitle();
}

// 把当前编辑器的"视图状态"（滚动位置 + 光标）记到标签上。
// 切标签时 setValue 会重建整个文档，不记下来就一定会回到第 1 行第 0 列。
function captureViewState(tab) {
    if (!tab || !codeEditor) return;
    const info = codeEditor.getScrollInfo();
    tab.scrollTop = info.top;
    tab.scrollLeft = info.left;
    const cur = codeEditor.getCursor();
    tab.cursor = { line: cur.line, ch: cur.ch };
    // 顶行行号：会话落盘只存这个，像素偏移换个字体/换个窗口大小就不可信了
    tab.topLine = codeEditor.lineAtHeight(info.top, 'local');
}

// 切回标签后恢复视图状态
function restoreViewState(tab) {
    if (!tab || !codeEditor) return;

    // setValue 之后行高映射还没重算，先刷新一次，下面 heightAtLine 才准
    codeEditor.refresh();

    if (tab.cursor && typeof tab.cursor.line === 'number') {
        codeEditor.setCursor(tab.cursor);
    }
    if (typeof tab.scrollTop === 'number' && tab.scrollTop > 0) {
        codeEditor.scrollTo(null, tab.scrollTop);
    } else if (typeof tab.topLine === 'number' && tab.topLine > 0) {
        // 只有行号（例如刚从 session.json 恢复）：按行高换算成滚动位置。
        // heightAtLine 要的是行号数字，传 Pos 对象会直接爆。
        const line = Math.min(tab.topLine, codeEditor.lineCount() - 1);
        codeEditor.scrollTo(null, codeEditor.heightAtLine(line, 'local'));
    }
}

// 切换标签：先把草稿存回当前标签
function switchTab(tab) {
    // 先把当前编辑器内容存回上一个标签
    if (activeTab && codeEditor) {
        activeTab.content = codeEditor.getValue();
        captureViewState(activeTab);   // 连同滚动位置和光标一起存下来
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

    // 回到上次看的位置（滚动位置 + 光标）
    restoreViewState(activeTab);

    // 光标位置/语言/选区跟着换标签重算
    syncStatusBar();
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
        restoreViewState(activeTab);

    }

    renderTabs();

    // 关掉标签后也要刷新状态栏（可能换成了空白缓冲区）
    syncStatusBar();
}

// 判断 filePath 是否就是 deletedPath，或位于这个（被删的）文件夹之下
function isSameOrUnder(filePath, deletedPath) {
    const norm = p => String(p).replace(/\\/g, '/').replace(/\/+$/, '');
    const f = norm(filePath);
    const d = norm(deletedPath);
    return f === d || f.indexOf(d + '/') === 0;
}

// 文件或文件夹被删除后，收拾相关的标签。
//   * 没有未保存修改的：直接关掉（内容已经没意义了，关掉不需要再问一遍）
//   * 有未保存修改的：留着、标成"已删除"，让用户自己决定另存还是丢弃
function handleDeletedEntries(path) {
    if (!path) return;

    const affected = openTabs.filter(t => t.path && isSameOrUnder(t.path, path));
    if (!affected.length) return;

    let closed = 0;
    let marked = 0;
    let activeRemoved = false;

    affected.forEach(tab => {
        if (tab.dirty) {
            tab.deleted = true;
            marked++;
        } else {
            openTabs = openTabs.filter(t => t !== tab);
            if (tab === activeTab) activeRemoved = true;
            closed++;
        }
    });

    if (activeRemoved) {
        // 关掉的正好是当前标签：切到剩下的最后一个，一个不剩就留个空白缓冲区
        if (openTabs.length) {
            switchTab(openTabs[openTabs.length - 1]);
        } else {
            const blank = { path: null, name: getUniqueUntitledName(), content: '', dirty: false };
            openTabs.push(blank);
            switchTab(blank);
        }
    } else {
        renderTabs();
        syncStatusBar();
    }

    if (closed || marked) {
        setStatus(tr('status.deletedOpenTabs', { closed: closed, marked: marked }));
    }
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

/* ==========================================================================
 * 窗口标题 & 状态栏
 * ========================================================================== */

let lastWindowTitle = '';

// 窗口标题：`文件名[*] — Cretaceous`。
// pywebview 的窗口标题不跟 <title> 走，得通过桥接层显式设置；每次按键都会
// 触发 renderTabs，所以这里缓存上一次的值，没变就不发 IPC。
function syncWindowTitle() {
    const name = activeTab ? activeTab.name : null;
    const title = name
        ? name + (activeTab.dirty ? '*' : '') + ' — Cretaceous'
        : 'Cretaceous IDE';
    if (title === lastWindowTitle) return;
    lastWindowTitle = title;
    const api = window.pywebview && window.pywebview.api;
    if (api && api.set_window_title) {
        api.set_window_title(title).catch(function () { /* 窗口还没建好时忽略 */ });
    }
}

// 语言标识 → 显示名（没有译文就原样显示）
function langLabel(lang) {
    if (!lang) return tr('lang.plain');
    const key = 'lang.' + lang;
    const text = tr(key);
    return (text && text !== key) ? text : lang;
}

// 状态栏右侧：语言 / 光标行列 / 选区字符数
function syncStatusBar() {
    const langEl = document.getElementById('status-lang');
    const posEl = document.getElementById('status-pos');
    const selEl = document.getElementById('status-sel');
    if (!langEl || !posEl || !selEl) return;

    const lang = (activeTab && activeTab.language) || null;
    langEl.textContent = langLabel(lang);
    langEl.hidden = false;

    if (!codeEditor) {
        posEl.hidden = true;
        selEl.hidden = true;
        return;
    }

    const cur = codeEditor.getCursor();
    posEl.textContent = tr('status.lineCol', { line: cur.line + 1, col: cur.ch + 1 });
    posEl.hidden = false;

    // 选区字符数：没选中就整段隐藏，免得状态栏一直挂个 0
    const selected = codeEditor.somethingSelected() ? codeEditor.getSelection().length : 0;
    if (selected > 0) {
        selEl.textContent = tr('status.selChars', { count: selected });
        selEl.hidden = false;
    } else {
        selEl.hidden = true;
    }
}


