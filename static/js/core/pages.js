/* ==========================================================================
 * 页面级 UI：欢迎页 / 关于 / 快捷键一览
 *
 * 三块都是纯前端，不依赖后端状态；唯一的外部动作是用系统浏览器打开主页，
 * 走 Python 侧 open_external_url（见 main.py）。
 *
 * 欢迎页的显示规则（尽量跟主流 IDE 一致）：
 *   - 启动后还没打开任何标签 → 显示
 *   - 只剩一个"空的未命名缓冲区" → 显示
 *   - 一旦打开文件 / 内容非空 / 有多个标签 → 隐藏
 *   - 欢迎页空白处点击不再收起（避免误触），想开始编辑请点 New File 或按 Ctrl+N
 * ========================================================================== */
(function (global) {
    'use strict';

    // i18n 取词：i18n.js 未加载时原样返回 key
    const tr = function (key, params) {
        return (typeof window.t === 'function') ? window.t(key, params) : key;
    };

    const VERSION = '0.1.4';                                     // 版本号，改版时只改这里
    const HOMEPAGE = 'https://github.com/Cretaceous-Park/Cretaceous';

    // 快捷键一览的分组顺序与显示名
    const GROUP_ORDER = ['file', 'edit', 'view', 'ws', 'help', 'settings'];
    // 分组标题走语言包：ws 这组复用顶层菜单的 Workspace 文案
    const GROUP_TITLE_KEYS = {
        file: 'menu.file',
        edit: 'menu.edit',
        view: 'menu.view',
        ws: 'menu.workspace',
        help: 'menu.help',
        settings: 'settings.title'
    };

    // 欢迎页里展示的常用快捷键（只是提示，真正的绑定在命令层）
    // 只写命令 id，文案和按键都从命令层取，自动跟随语言
    const QUICK_KEYS = ['file.open', 'file.save', 'ws.runFile', 'edit.format', 'settings.open'];

    // 欢迎页 Recent 列表的显示上限（后端另有总上限）
    const RECENT_FILE_LIMIT = 5;
    const RECENT_FOLDER_LIMIT = 3;

    function el(id) {
        return document.getElementById(id);
    }

    /* ---------- 欢迎页 ---------- */

    function isWelcomeState() {
        const tabs = (typeof openTabs !== 'undefined') ? openTabs : null;
        if (!tabs) return true;
        if (tabs.length === 0) return true;          // 启动时一个标签都还没有
        if (tabs.length > 1) return false;
        const t = tabs[0];
        return !!t && !t.path && !t.dirty && !t.content;
    }

    function showWelcome() {
        const view = el('welcome-view');
        if (!view) return;
        view.classList.add('show');
        renderRecent();          // 每次出现都刷新一次最近打开列表
    }

    function hideWelcome() {
        const view = el('welcome-view');
        if (!view) return;
        view.classList.remove('show');
    }

    // 由外部（标签渲染 / 启动）驱动：状态符合就显示，不符合就收起
    function syncWelcome() {
        if (isWelcomeState()) showWelcome();
        else hideWelcome();
    }

    /* ---------- 开始编辑（欢迎页唯一入口） ---------- */

    function startEditing() {
        const tabs = (typeof openTabs !== 'undefined') ? openTabs : null;
        // 当前就是一个空的未命名缓冲区时直接复用，避免堆出两个 untitled
        const reusable = !!tabs && tabs.length === 1 && isWelcomeState();
        hideWelcome();
        if (!reusable) runCommand('file.newTab');
        if (typeof codeEditor !== 'undefined' && codeEditor) codeEditor.focus();
    }

    /* ---------- 最近打开 ---------- */

    function parentDir(path) {
        const s = String(path || '');
        const idx = Math.max(s.lastIndexOf('\\'), s.lastIndexOf('/'));
        return idx > 0 ? s.slice(0, idx) : s;
    }

    // 路径太长时只保留最后两段，前面用省略号
    function shorten(dir) {
        const s = String(dir || '');
        const sep = s.indexOf('\\') >= 0 ? '\\' : '/';
        const parts = s.split(/[\\/]/).filter(Boolean);
        if (parts.length <= 3) return s;
        return '…' + sep + parts.slice(-2).join(sep);
    }

    function recentRow(item, onClick) {
        const row = document.createElement('div');
        row.className = 'welcome-recent-item';
        row.title = item.path || '';
        row.dataset.path = item.path || '';

        const name = document.createElement('span');
        name.className = 'welcome-recent-name';
        name.textContent = item.name || item.path || '';

        const dir = document.createElement('span');
        dir.className = 'welcome-recent-dir';
        dir.textContent = shorten(parentDir(item.path));

        row.appendChild(name);
        row.appendChild(dir);
        row.addEventListener('click', onClick);
        return row;
    }

    function emptyRow(text) {
        const empty = document.createElement('div');
        empty.className = 'welcome-recent-empty';
        empty.textContent = text;
        return empty;
    }

    async function renderRecent() {
        const box = el('welcome-recent');
        if (!box) return;

        // 设置里关掉了文件历史：不去后端要数据，直接说明状态
        const SET = global.Cretaceous && global.Cretaceous.Settings;
        const histOn = (!SET || typeof SET.get !== 'function')
            ? true
            : (SET.get('history.enabled', true) !== false);
        if (!histOn) {
            box.innerHTML = '';
            box.appendChild(emptyRow(tr('welcome.historyOff')));
            return;
        }

        const api = global.pywebview && global.pywebview.api;
        if (!api || typeof api.get_history !== 'function') return;

        let history = null;
        try {
            const res = await api.get_history();
            if (res && res.success) history = res.history;
        } catch (err) {
            console.warn('[pages] 读取历史失败', err);
            return;
        }
        if (!history) return;

        box.innerHTML = '';

        const files = (history.recentFiles || []).slice(0, RECENT_FILE_LIMIT);
        const folders = (history.recentWorkspaces || []).slice(0, RECENT_FOLDER_LIMIT);

        if (!files.length && !folders.length) {
            box.appendChild(emptyRow(tr('welcome.noHistory')));
            return;
        }

        files.forEach(function (item) {
            box.appendChild(recentRow(item, function (e) {
                e.stopPropagation();
                hideWelcome();
                if (typeof global.openFileFromPath === 'function') global.openFileFromPath(item.path);
                else runCommand('file.open');
            }));
        });

        if (folders.length) {
            const label = document.createElement('div');
            label.className = 'welcome-recent-sub';
            label.textContent = tr('welcome.folders');
            box.appendChild(label);

            folders.forEach(function (item) {
                box.appendChild(recentRow(item, function (e) {
                    e.stopPropagation();
                    const setter = global.Cretaceous && global.Cretaceous.setWorkspaceByPath;
                    if (setter) setter(item.path);
                }));
            });
        }
    }

    // 最近打开里的某条文件已经不存在了：立刻从界面上摘掉，并让后端忘掉它
    function dropRecentFile(path) {
        const box = el('welcome-recent');
        if (!box || !path) return;

        let key = String(path).replace(/\\/g, '/').toLowerCase();
        box.querySelectorAll('.welcome-recent-item').forEach(function (row) {
            const own = String(row.dataset.path || '').replace(/\\/g, '/').toLowerCase();
            if (own && own === key) row.remove();
        });

        if (!box.querySelector('.welcome-recent-item')) {
            box.innerHTML = '';
            box.appendChild(emptyRow(tr('welcome.noHistory')));
        }

        const api = global.pywebview && global.pywebview.api;
        if (api && typeof api.forget_history_file === 'function') {
            try {
                const p = api.forget_history_file(path);
                if (p && typeof p.catch === 'function') p.catch(function () { });
            } catch (err) {
                console.warn('[pages] 清理历史失败', err);
            }
        }
    }

    async function clearRecent() {
        const api = global.pywebview && global.pywebview.api;
        if (!api || typeof api.clear_history !== 'function') return;
        try {
            await api.clear_history();
        } catch (err) {
            console.warn('[pages] 清空历史失败', err);
        }
        renderRecent();
    }

    /* ---------- 关于 ---------- */

    function openAbout() {
        const versionEl = el('about-version');
        if (versionEl) versionEl.textContent = 'v' + VERSION;
        const modal = el('about-modal');
        if (modal) modal.classList.add('show');
    }

    function closeAbout() {
        const modal = el('about-modal');
        if (modal) modal.classList.remove('show');
    }

    /* ---------- 快捷键一览 ---------- */

    function buildShortcutList() {
        const list = el('shortcuts-list');
        if (!list) return;

        list.innerHTML = '';

        const C = global.Cretaceous && global.Cretaceous.Commands;
        if (!C) {
            list.textContent = tr('shortcuts.noCommandLayer');
            return;
        }

        // 只列"真的绑了快捷键"的命令，没键的菜单项不占篇幅
        const groups = new Map();
        C.list().forEach(function (def) {
            if (!def.keys || def.keys.length === 0) return;
            const prefix = String(def.id).split('.')[0];
            if (!groups.has(prefix)) groups.set(prefix, []);
            groups.get(prefix).push(def);
        });

        const order = GROUP_ORDER.slice();
        groups.forEach(function (_v, prefix) {
            if (order.indexOf(prefix) < 0) order.push(prefix);
        });

        let rows = 0;
        order.forEach(function (prefix) {
            const defs = groups.get(prefix);
            if (!defs || !defs.length) return;

            const title = document.createElement('div');
            title.className = 'settings-section-title';
            title.textContent = tr(GROUP_TITLE_KEYS[prefix] || '') || prefix;
            list.appendChild(title);

            defs.forEach(function (def) {
                const row = document.createElement('div');
                row.className = 'shortcut-row';

                const name = document.createElement('span');
                name.textContent = C.labelOf ? C.labelOf(def) : (def.label || def.id);

                const key = document.createElement('span');
                key.className = 'shortcut-key';
                key.textContent = def.keys.join(' / ');

                row.appendChild(name);
                row.appendChild(key);
                list.appendChild(row);
                rows++;
            });
        });

        if (rows === 0) list.textContent = tr('shortcuts.none');
    }

    function openShortcuts() {
        buildShortcutList();
        const modal = el('shortcuts-modal');
        if (modal) modal.classList.add('show');
    }

    function closeShortcuts() {
        const modal = el('shortcuts-modal');
        if (modal) modal.classList.remove('show');
    }

    /* ---------- 外部链接 ---------- */

    async function openHomepage() {
        const api = global.pywebview && global.pywebview.api;
        if (api && typeof api.open_external_url === 'function') {
            try {
                const res = await api.open_external_url(HOMEPAGE);
                if (!res || !res.success) {
                    if (typeof setStatus === 'function') {
                        setStatus(tr('status.openBrowserFailed', { msg: (res && res.message) || tr('common.unknownError') }), true);
                    }
                }
                return;
            } catch (err) {
                console.warn('[pages] 打开主页失败', err);
            }
        }
        // 后端不可用时退化成前端打开（正常路径不会走到）
        global.open(HOMEPAGE, '_blank');
    }

    /* ---------- 绑定 ---------- */

    function runCommand(id) {
        const C = global.Cretaceous && global.Cretaceous.Commands;
        if (C) C.run(id);
    }

    // 欢迎页左侧的常用快捷键（文案随语言变化，所以单独成函数）
    function renderQuickKeys() {
        const keysBox = el('welcome-keys');
        if (!keysBox) return;
        keysBox.innerHTML = '';

        const C = global.Cretaceous && global.Cretaceous.Commands;
        QUICK_KEYS.forEach(function (id) {
            const def = C ? C.get(id) : null;
            const row = document.createElement('div');
            row.className = 'welcome-key-row';

            const left = document.createElement('span');
            left.textContent = def
                ? (C.labelOf ? C.labelOf(def) : (def.label || def.id))
                : id;

            const right = document.createElement('span');
            right.className = 'welcome-key';
            right.textContent = (def && def.keys && def.keys.length) ? def.keys[0] : '';

            row.appendChild(left);
            row.appendChild(right);
            keysBox.appendChild(row);
        });
    }

    function bind() {
        // New File 走"开始编辑"，避免欢迎页收起后落在空缓冲区上不知所措
        const newBtn = el('welcome-new');
        if (newBtn) {
            newBtn.addEventListener('click', function (e) {
                e.stopPropagation();
                startEditing();
            });
        }

        // 其余按钮转到命令层；不在这里强行收起欢迎页，
        // 只有真的打开了文件 / 设了工作区，syncWelcome 才会把它隐藏
        const actions = {
            'welcome-open': 'file.open',
            'welcome-folder': 'file.openFolder',
            'welcome-settings': 'settings.open',
            'welcome-shortcuts': 'help.shortcuts'
        };
        Object.keys(actions).forEach(function (btnId) {
            const btn = el(btnId);
            if (!btn) return;
            btn.addEventListener('click', function (e) {
                e.stopPropagation();
                runCommand(actions[btnId]);
            });
        });

        // 说明：欢迎页空白处不再"点一下就消失"。这是有意的——点空白通常只是
        // 想聚焦窗口，误触后落进 untitled 缓冲区很容易让人以为文件丢了。

        const clearBtn = el('welcome-recent-clear');
        if (clearBtn) {
            clearBtn.addEventListener('click', function (e) {
                e.stopPropagation();
                clearRecent();
            });
        }

        // 关闭按钮与遮罩点击
        const closers = [
            ['about-close', 'about-modal'],
            ['shortcuts-close', 'shortcuts-modal']
        ];
        closers.forEach(function (pair) {
            const btn = el(pair[0]);
            const modal = el(pair[1]);
            if (btn) btn.addEventListener('click', function () {
                if (modal) modal.classList.remove('show');
            });
            if (modal) modal.addEventListener('click', function (e) {
                if (e.target === modal) modal.classList.remove('show');
            });
        });

        const gh = el('about-github');
        if (gh) gh.addEventListener('click', function () { openHomepage(); });

        // 欢迎页左侧快捷键提示（内容由这里生成，避免 HTML 里重复维护）
        renderQuickKeys();

        // 语言切换后，动态生成的三块内容要重绘（它们不走 data-i18n）
        const i18n = global.Cretaceous && global.Cretaceous.i18n;
        if (i18n && typeof i18n.onChange === 'function') {
            i18n.onChange(function () {
                renderQuickKeys();
                renderRecent();
                buildShortcutList();
            });
        }

        // 版本号
        const v1 = el('welcome-version');
        if (v1) v1.textContent = 'v' + VERSION;
        const v2 = el('about-version');
        if (v2) v2.textContent = 'v' + VERSION;
        // 状态栏：原来是 HTML 里的硬编码，版本一升就漏，这里一并接管
        const v3 = el('status-version');
        if (v3) v3.textContent = 'Cretaceous v' + VERSION;
    }

    /* ---------- 导出 ---------- */

    const api = {
        version: VERSION,
        homepage: HOMEPAGE,
        showWelcome: showWelcome,
        hideWelcome: hideWelcome,
        syncWelcome: syncWelcome,
        startEditing: startEditing,
        renderRecent: renderRecent,
        clearRecent: clearRecent,
        dropRecentFile: dropRecentFile,
        openAbout: openAbout,
        closeAbout: closeAbout,
        openShortcuts: openShortcuts,
        closeShortcuts: closeShortcuts,
        openHomepage: openHomepage,
        buildShortcutList: buildShortcutList,
        renderQuickKeys: renderQuickKeys
    };

    global.Cretaceous = global.Cretaceous || {};
    global.Cretaceous.Pages = api;
    global.Cretaceous.pages = api;

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bind);
    } else {
        bind();
    }
})(window);