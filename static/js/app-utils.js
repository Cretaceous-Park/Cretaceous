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

