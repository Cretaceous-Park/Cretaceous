/* ==========================================================================
 * Cretaceous — 通用工具与右键菜单
 *
 * 本文件是普通脚本，没有 IIFE，
 * 与 app-state.js / app-utils.js / features/*.js 共享同一个全局作用域：
 * 全局变量和函数在其它文件里可以直接用，不需要 import。
 * ========================================================================== */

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

/* ==========================================================================
 * 编辑器按键：Tab / Enter
 * --------------------------------------------------------------------------
 * 放在工具层而不是直接写进 app.js 的 extraKeys，是为了能脱离整个界面单独
 * 验证（补全/缩进两件事都在里面）。
 * 依赖运行时的 getActiveEditorModule / getCurrentFormatRule（features/editor.js）。
 * ========================================================================== */

// Tab：补全优先 → 有选区整块加一档 → 无选区把当前行对齐到缩进引擎认为的列
function handleTabKey(cm) {
    const before = cm.getValue();
    cm.execCommand('acceptHint');
    if (cm.getValue() !== before) return;

    if (cm.somethingSelected()) {
        cm.execCommand('indentMore');
        return;
    }

    const mod = getActiveEditorModule();
    if (mod && typeof mod.indentLine === 'function' &&
        mod.indentLine(cm, getCurrentFormatRule())) {
        return;
    }

    // 引擎给不出答案（空行、纯文本）时退回"加一档"
    cm.execCommand('indentMore');
}

// Enter：补全优先 → 换行 + 按引擎给新行缩进
//
// 光标停在自动配对出来的右括号前面时（(foo bar|)），这里不做任何特殊处理：
// 换行和缩进插在光标处，那个 ) 自然就跟在新行的缩进后面，得到
//
//     (foo bar
//          |)
//
// 只多一行，光标紧挨在 ) 前面，可以直接往下写。曾经试过把 ) 单独推到第三行
// 与开括号对齐，写起来反而多一个空行要跳过，已去掉。
function handleEnterKey(cm) {
    const before = cm.getValue();
    cm.execCommand('acceptHint');
    if (cm.getValue() !== before) return;

    const mod = getActiveEditorModule();
    const indent = (mod && mod.indentAfterNewline)
        ? mod.indentAfterNewline(cm, getCurrentFormatRule())
        : 0;
    const pad = ' '.repeat(Math.max(0, indent));

    cm.replaceSelection('\n' + pad);
}

