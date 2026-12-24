/* ==========================================================================
 * 命令层 + 快捷键分发（对应 IDE 里的 command / keybinding 机制）
 *
 * 目的：把"一个动作"从"菜单里的一行 HTML"里剥离出来。
 *   - 命令只登记一次（id / 名称 / 快捷键 / 作用域 / 执行体）
 *   - 菜单项只写 data-cmd="命令id"，点击即执行，快捷键文本自动补齐
 *   - 快捷键由 document 捕获阶段统一分发
 *   - 作用域为 editor 的命令，只在代码编辑器获得焦点时由快捷键触发
 *     （菜单点击不受此限制，因为点击本身就是明确意图）
 *   - bind:false 的命令只在菜单里显示快捷键提示，不抢按键
 *     （Ctrl+C / Ctrl+Z 这类必须留给 CodeMirror 和系统原生处理）
 *
 * 依赖：无。只在需要判断编辑器焦点时探测全局 codeEditor。
 * ========================================================================== */
(function (global) {
    'use strict';

    // i18n 取词：i18n.js 未加载时原样返回 key
    const tr = function (key, params) {
        return (typeof window.t === 'function') ? window.t(key, params) : key;
    };

    const registry = new Map();   // id → 命令定义
    const keyMap = new Map();     // 规范化按键 → id

    /* ---------- 按键规范化 ---------- */

    function normalizeKeyName(key) {
        if (!key) return '';
        if (key === ' ' || key === 'Spacebar') return 'Space';
        if (key === '+') return '=';        // Ctrl+= 和 Ctrl++ 视为同一个键
        if (key === '_') return '-';
        if (key.length === 1) return key.toUpperCase();
        return key;
    }

    // 键盘事件 → "Ctrl-Shift-F"
    function eventKey(e) {
        const parts = [];
        if (e.ctrlKey) parts.push('Ctrl');
        if (e.altKey) parts.push('Alt');
        if (e.shiftKey) parts.push('Shift');
        parts.push(normalizeKeyName(e.key));
        return parts.join('-');
    }

    // "Ctrl+S" / "Shift+F5" → "Ctrl-S" / "Shift-F5"
    function shortcutKey(text) {
        const parts = String(text).split('+').map(function (p) { return p.trim(); }).filter(Boolean);
        if (parts.length === 0) return '';
        const mods = [];
        ['Ctrl', 'Alt', 'Shift'].forEach(function (m) {
            const hit = parts.some(function (p) {
                return p.toLowerCase() === m.toLowerCase()
                    || (m === 'Ctrl' && p.toLowerCase() === 'cmd');
            });
            if (hit) mods.push(m);
        });
        const key = normalizeKeyName(parts[parts.length - 1]);
        // 修饰键顺序固定，避免 "Shift+Ctrl+F" 和 "Ctrl+Shift+F" 对不上
        return mods.concat([key]).join('-');
    }

    /* ---------- 登记与执行 ---------- */

    function register(def) {
        if (!def || !def.id) throw new Error('command 必须有 id');
        if (typeof def.run !== 'function') throw new Error('command ' + def.id + ' 缺少 run()');

        const keysList = def.keys
            ? (Array.isArray(def.keys) ? def.keys : [def.keys])
            : [];

        registry.set(def.id, {
            id: def.id,
            label: def.label || def.id,
            labelKey: def.labelKey || ('cmd.' + def.id),
            keys: keysList,
            scope: def.scope || 'global',
            bind: def.bind !== false,
            when: def.when || null,
            run: def.run
        });

        if (def.bind !== false) {
            keysList.forEach(function (k) {
                const kk = shortcutKey(k);
                const owner = keyMap.get(kk);
                if (owner && owner !== def.id) {
                    console.warn('[commands] 快捷键冲突：' + k + ' 已被 ' + owner + ' 占用');
                }
                keyMap.set(kk, def.id);
            });
        }
        return def.id;
    }

    /* 取命令的显示名：优先语言包，没有译文就回退注册时写的英文 label */
    function labelOf(def) {
        if (!def) return '';
        const key = def.labelKey || ('cmd.' + def.id);
        const text = tr(key);
        return (text && text !== key) ? text : (def.label || def.id);
    }

    function registerAll(list) {
        (list || []).forEach(register);
    }

    function run(id) {
        const def = registry.get(id);
        if (!def) {
            console.warn('[commands] 未注册的命令：' + id);
            return false;
        }
        try {
            def.run();
        } catch (err) {
            console.error('[commands] 命令执行出错：' + id, err);
            if (typeof setStatus === 'function') {
                setStatus(tr('status.cmdError', { msg: (err && err.message ? err.message : err) }), true);
            }
        }
        return true;
    }

    /* ---------- 编辑器焦点 ---------- */

    function editorHasFocus() {
        try {
            if (typeof codeEditor === 'undefined' || !codeEditor) return false;
            return !!(codeEditor.hasFocus && codeEditor.hasFocus());
        } catch (e) {
            return false;
        }
    }

    /* ---------- 快捷键分发 ---------- */

    function onKeyDown(e) {
        if (e.isComposing || e.keyCode === 229) return;   // 输入法组字中，不处理
        const id = keyMap.get(eventKey(e));
        if (!id) return;

        const def = registry.get(id);
        if (!def) return;
        if (def.scope === 'editor' && !editorHasFocus()) return;
        if (def.when && !def.when()) return;

        e.preventDefault();
        e.stopPropagation();
        run(id);
    }

    document.addEventListener('keydown', onKeyDown, true);

    /* ---------- 菜单绑定 ---------- */

    // 给所有带 data-cmd 的元素绑定点击，并补上快捷键提示文本
    function bindMenus(root) {
        const scope = root || document;
        let bound = 0;

        scope.querySelectorAll('[data-cmd]').forEach(function (el) {
            if (el.dataset.cmdBound === '1') return;
            el.dataset.cmdBound = '1';

            const id = el.getAttribute('data-cmd');
            const def = registry.get(id);
            if (!def) {
                el.classList.add('disabled');
                el.title = 'command not registered: ' + id;
                console.warn('[commands] 菜单项指向未注册的命令：' + id);
                return;
            }

            if (def.keys.length && !el.querySelector('.menu-shortcut')) {
                const span = document.createElement('span');
                span.className = 'menu-shortcut';
                span.textContent = def.keys[0];
                el.appendChild(span);
            }

            el.addEventListener('click', function () { run(id); });
            bound++;
        });
        return bound;
    }

    /* ---------- 导出 ---------- */

    const api = {
        register: register,
        registerAll: registerAll,
        get: function (id) { return registry.get(id); },
        labelOf: labelOf,
        list: function () { return Array.from(registry.values()); },
        run: run,
        bindMenus: bindMenus,
        editorHasFocus: editorHasFocus,
        _keyOf: shortcutKey
    };

    global.Cretaceous = global.Cretaceous || {};
    global.Cretaceous.Commands = api;
    global.Cretaceous.commands = api;
})(window);
