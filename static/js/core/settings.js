/* ==========================================================================
 * 设置客户端
 *
 * 职责：
 *   - 启动时从 Python 侧读设置（读不到就用内置默认值，绝不阻塞界面）
 *   - 把设置应用到 CodeMirror 和布局
 *   - 设置弹窗的填充 / 收集 / 保存 / 恢复默认
 *
 * 依赖：CodeMirror 实例（全局 codeEditor）、左右侧栏元素、命令层（可选）
 * ========================================================================== */
(function (global) {
    'use strict';

    // i18n 取词：i18n.js 未加载时原样返回 key
    const tr = function (key, params) {
        return (typeof window.t === 'function') ? window.t(key, params) : key;
    };

    // 与 Python 侧 core/settings.py 的 DEFAULTS 保持一致。
    // 前端这份只是"后端读不到设置时的兜底"，真正的权威值在 Python 侧。
    const FALLBACK = {
        editor: {
            fontSize: 14,
            tabSize: 2,
            wordWrap: true,
            lineNumbers: true,
            autoComplete: true
        },
        ui: {
            leftSidebarOpen: false,
            rightSidebarOpen: false,
            language: 'auto'
        },
        history: {
            enabled: true
        },
        session: {
            enabled: true
        }
    };

    let values = FALLBACK;
    let loaded = false;
    let settingsPath = '';

    /* ---------- 小工具 ---------- */

    function clone(obj) {
        return JSON.parse(JSON.stringify(obj));
    }

    // 统一走 bridge（有的话），拿不到就退到原生 pywebview.api
    async function callApi(name) {
        const args = Array.prototype.slice.call(arguments, 1);
        let wrapped = null;

        try {
            if (global.bridge && typeof global.bridge.call === 'function') {
                wrapped = await global.bridge.call.apply(null, [name].concat(args));
            } else if (global.pywebview && global.pywebview.api && global.pywebview.api[name]) {
                wrapped = { ok: true, data: await global.pywebview.api[name].apply(null, args) };
            }
        } catch (err) {
            console.warn('[settings] 调用后端失败：' + name, err);
            return null;
        }

        if (!wrapped) return null;
        // bridge 返回 {ok, api, data, msg, kind}；原生调用我们自己也包成这个形状
        const payload = (wrapped.data !== undefined) ? wrapped.data : wrapped;
        return (payload && typeof payload === 'object') ? payload : null;
    }

    function el(id) {
        return document.getElementById(id);
    }

    /* ---------- 读写 ---------- */

    async function load() {
        const payload = await callApi('get_settings');
        if (payload && payload.success && payload.settings) {
            values = payload.settings;
            settingsPath = payload.path || '';
            loaded = true;
        } else {
            values = clone(FALLBACK);
            console.warn('[settings] 未取到后端设置，使用内置默认值');
        }
        return values;
    }

    function get(path, fallbackValue) {
        // 支持 get('editor.fontSize') 这种点路径
        const parts = String(path).split('.');
        let cur = values;
        for (let i = 0; i < parts.length; i++) {
            if (cur === null || typeof cur !== 'object' || !(parts[i] in cur)) return fallbackValue;
            cur = cur[parts[i]];
        }
        return cur === undefined ? fallbackValue : cur;
    }

    function getAll() {
        return values;
    }

    /* ---------- 应用 ---------- */

    function applyToEditor() {
        const s = values.editor;

        // 字号走 CSS 变量，避免直接改 CodeMirror 内部节点
        document.documentElement.style.setProperty('--editor-font-size', s.fontSize + 'px');

        if (typeof codeEditor === 'undefined' || !codeEditor) return;

        codeEditor.setOption('tabSize', s.tabSize);
        codeEditor.setOption('indentUnit', s.tabSize);
        codeEditor.setOption('lineWrapping', s.wordWrap);
        codeEditor.setOption('lineNumbers', s.lineNumbers);
        codeEditor.refresh();   // 行号列出现/消失会改变可用宽度，需要重算
    }

    function applyToLayout() {
        const s = values.ui;

        const leftSidebar = el('left-sidebar');
        const rightSidebar = el('right-sidebar');
        const toggleLeftBtn = el('toggle-left-btn');
        const toggleRightBtn = el('toggle-right-btn');

        if (leftSidebar) {
            leftSidebar.classList.toggle('collapsed', !s.leftSidebarOpen);
            if (toggleLeftBtn) toggleLeftBtn.classList.toggle('active', s.leftSidebarOpen);
        }
        if (rightSidebar) {
            rightSidebar.classList.toggle('collapsed', !s.rightSidebarOpen);
            if (toggleRightBtn) toggleRightBtn.classList.toggle('active', s.rightSidebarOpen);
        }
    }

    function applyLanguage() {
        const i18n = global.Cretaceous && global.Cretaceous.i18n;
        if (!i18n) return;
        i18n.setLanguage((values.ui && values.ui.language) || 'auto');
    }

    function apply() {
        applyToEditor();
        applyToLayout();
        applyLanguage();
    }

    /* ---------- 设置弹窗 ---------- */

    function fillForm() {
        const s = values;
        if (el('set-font-size')) el('set-font-size').value = s.editor.fontSize;
        if (el('set-tab-size')) el('set-tab-size').value = s.editor.tabSize;
        if (el('set-word-wrap')) el('set-word-wrap').checked = !!s.editor.wordWrap;
        if (el('set-line-numbers')) el('set-line-numbers').checked = !!s.editor.lineNumbers;
        if (el('set-auto-complete')) el('set-auto-complete').checked = !!s.editor.autoComplete;
        if (el('set-left-open')) el('set-left-open').checked = !!s.ui.leftSidebarOpen;
        if (el('set-right-open')) el('set-right-open').checked = !!s.ui.rightSidebarOpen;
        if (el('set-language')) el('set-language').value = s.ui.language || 'auto';
        if (el('set-history-enabled')) el('set-history-enabled').checked = !(s.history && s.history.enabled === false);
        if (el('set-session-enabled')) el('set-session-enabled').checked = !(s.session && s.session.enabled === false);
        if (el('settings-path')) {
            el('settings-path').textContent = settingsPath
                ? settingsPath
                : (loaded ? '(unknown)' : tr('settings.notLoaded'));
        }
    }

    function readForm() {
        return {
            editor: {
                fontSize: Number(el('set-font-size').value),
                tabSize: Number(el('set-tab-size').value),
                wordWrap: !!el('set-word-wrap').checked,
                lineNumbers: !!el('set-line-numbers').checked,
                autoComplete: !!el('set-auto-complete').checked
            },
            ui: {
                leftSidebarOpen: !!el('set-left-open').checked,
                rightSidebarOpen: !!el('set-right-open').checked,
                language: el('set-language') ? el('set-language').value : 'auto'
            },
            history: {
                enabled: !!el('set-history-enabled').checked
            },
            session: {
                enabled: !!el('set-session-enabled').checked
            }
        };
    }

    function openDialog() {
        fillForm();
        const modal = el('settings-modal');
        if (modal) modal.classList.add('show');
    }

    function closeDialog() {
        const modal = el('settings-modal');
        if (modal) modal.classList.remove('show');
    }

    async function saveFromDialog() {
        const patch = readForm();
        const payload = await callApi('save_settings', patch);

        if (!payload || !payload.success) {
            const msg = (payload && payload.message) || tr('common.unknownError');
            if (typeof setStatus === 'function') setStatus(tr('settings.saveFailed', { msg: msg }), true);
            return false;
        }

        values = payload.settings || patch;
        loaded = true;
        apply();
        closeDialog();
        if (typeof setStatus === 'function') setStatus(tr('settings.saved'));
        return true;
    }

    async function restoreDefaults() {
        const payload = await callApi('get_settings_defaults');
        const defs = (payload && payload.success && payload.settings)
            ? payload.settings
            : clone(FALLBACK);
        values = defs;
        fillForm();   // 只改表单，点 Save 才真正落盘
        if (typeof setStatus === 'function') setStatus(tr('settings.defaultsLoaded'));
    }

    function bindDialog() {
        const save = el('settings-save');
        const cancel = el('settings-cancel');
        const defs = el('settings-defaults');
        const modal = el('settings-modal');

        if (save) save.addEventListener('click', function () { saveFromDialog(); });
        if (cancel) cancel.addEventListener('click', closeDialog);
        if (defs) defs.addEventListener('click', function () { restoreDefaults(); });

        // 点遮罩空白处关闭
        if (modal) {
            modal.addEventListener('click', function (e) {
                if (e.target === modal) closeDialog();
            });
        }
    }

    /* ---------- 导出 ---------- */

    const api = {
        load: load,
        get: get,
        getAll: getAll,
        apply: apply,
        openDialog: openDialog,
        closeDialog: closeDialog,
        saveFromDialog: saveFromDialog,
        restoreDefaults: restoreDefaults,
        bindDialog: bindDialog,
        isLoaded: function () { return loaded; }
    };

    global.Cretaceous = global.Cretaceous || {};
    global.Cretaceous.Settings = api;
    global.Cretaceous.settings = api;

    // 弹窗按钮尽早绑定，不必等 pywebviewready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bindDialog);
    } else {
        bindDialog();
    }
})(window);
