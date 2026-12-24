/* ==========================================================================
 * i18n 运行时
 *
 * 实现要点：
 *   - 语言包是普通 .js（static/lang/*.js），用 <script> 同步加载，
 *     所以 t() 永远同步可用，不会出现"文案先空白再填充"
 *   - t(key, params) 查找顺序：当前语言 → en-US → 返回 key 本身。
 *     最后这条是故意的：漏翻会直接在界面上显示 status.opened 这种 key，
 *     比默默退回英文更容易发现
 *   - applyDom() 只替换"元素自己的第一个非空文本节点"，不碰子元素。
 *     菜单项在运行时会多一个 <span class="menu-shortcut">Ctrl+S</span>，
 *     用 textContent 赋值会把快捷键提示整段抹掉
 *   - 菜单项不用逐个写 data-i18n：有 data-cmd="file.new" 就自动找 cmd.file.new
 *   - 语言解析：auto 时按 navigator.languages 找第一个支持的语言，
 *     一个都不支持就回落 en-US（非中英文系统不会出现空界面）
 *
 * 对外接口（挂在 window.Cretaceous.i18n，同时暴露全局 t）：
 *   init({ language })     初始化，不触发 DOM 更新
 *   t(key, params)         取文案
 *   applyDom(root)         套用带 data-i18n* / data-cmd 属性的元素
 *   setLanguage(value)     'auto' | 'zh-CN' | 'en-US'，立即套用并通知订阅者
 *   getLanguage()          当前实际语言
 *   getSetting()           当前设置值（可能是 'auto'）
 *   onChange(cb)           语言变化订阅，返回取消订阅函数
 * ========================================================================== */
(function (global) {
    'use strict';

    const SUPPORTED = ['zh-CN', 'en-US'];
    const FALLBACK = 'en-US';

    let setting = 'auto';        // 原始设置值
    let current = FALLBACK;      // 解析后的实际语言
    const listeners = [];

    /* ---------- 语言识别 ---------- */

    function packs() {
        return (global.Cretaceous && global.Cretaceous.Lang) || {};
    }

    // 把 zh-Hans-CN / zh-TW / en-GB 之类收敛到我们支持的两种
    function normalize(tag) {
        if (!tag) return null;
        const t = String(tag).trim().toLowerCase();
        if (!t) return null;
        if (t.indexOf('zh') === 0) return 'zh-CN';   // 繁体用户也读简体，总比英文强
        if (t.indexOf('en') === 0) return 'en-US';
        return null;
    }

    function systemTags() {
        const out = [];
        const nav = global.navigator || {};
        if (Array.isArray(nav.languages)) {
            for (let i = 0; i < nav.languages.length; i++) out.push(nav.languages[i]);
        }
        if (nav.language) out.push(nav.language);
        if (nav.userLanguage) out.push(nav.userLanguage);   // 旧 IE/WebView 兼容
        return out;
    }

    // 系统语言 → 支持的语言；都不支持则回落英文
    function detect() {
        const tags = systemTags();
        for (let i = 0; i < tags.length; i++) {
            const n = normalize(tags[i]);
            if (n && SUPPORTED.indexOf(n) >= 0) return n;
        }
        return FALLBACK;
    }

    function resolve(value) {
        const v = String(value == null ? 'auto' : value);
        if (SUPPORTED.indexOf(v) >= 0) return v;
        return detect();          // 'auto' 以及任何非法值都走系统识别
    }

    /* ---------- 取文案 ---------- */

    function lookup(lang, key) {
        const table = packs()[lang];
        if (!table) return null;
        const s = table[key];
        return typeof s === 'string' ? s : null;
    }

    function interpolate(text, params) {
        if (!params) return text;
        return text.replace(/\{(\w+)\}/g, function (m, name) {
            const v = params[name];
            return (v === undefined || v === null) ? m : String(v);
        });
    }

    function t(key, params) {
        if (!key) return '';
        let s = lookup(current, key);
        if (s === null) s = lookup(FALLBACK, key);
        if (s === null) return String(key);      // 漏翻：把 key 暴露出来
        return interpolate(s, params);
    }

    /* ---------- DOM 套用 ---------- */

    // 只改元素自己直属的第一个非空文本节点，保留子元素（菜单快捷键）
    function setOwnText(el, text) {
        const nodes = el.childNodes;
        for (let i = 0; i < nodes.length; i++) {
            const n = nodes[i];
            if (n.nodeType === 3 && String(n.nodeValue).trim()) {
                n.nodeValue = text;
                return;
            }
        }
        el.insertBefore(document.createTextNode(text), el.firstChild);
    }

    // 元素文案 key：显式 data-i18n 优先；否则菜单项靠 data-cmd（"file.new"）
    // 自动映射到 cmd.file.new，这样 43 个菜单项在 HTML 里不用逐个写 data-i18n
    function keyFor(el) {
        const explicit = el.getAttribute('data-i18n');
        if (explicit) return { key: explicit, explicit: true };
        const cmd = el.getAttribute('data-cmd');
        if (cmd) return { key: 'cmd.' + cmd, explicit: false };
        return null;
    }

    function applyDom(root) {
        const scope = root || document;
        if (!scope || typeof scope.querySelectorAll !== 'function') return 0;

        let count = 0;

        scope.querySelectorAll('[data-i18n], [data-cmd]').forEach(function (el) {
            const info = keyFor(el);
            if (!info) return;
            const text = t(info.key);
            // 命令刚加、语言包还没跟上时保留原文，别把 cmd.xxx 显示到菜单上；
            // 显式写了 data-i18n 却漏翻的，故意把 key 露出来，好发现
            if (!info.explicit && text === info.key) return;
            setOwnText(el, text);
            count++;
        });

        scope.querySelectorAll('[data-i18n-title]').forEach(function (el) {
            const key = el.getAttribute('data-i18n-title');
            if (key) el.title = t(key);
            count++;
        });

        scope.querySelectorAll('[data-i18n-placeholder]').forEach(function (el) {
            const key = el.getAttribute('data-i18n-placeholder');
            if (key) el.placeholder = t(key);
            count++;
        });

        return count;
    }

    /* ---------- 切换 ---------- */

    function setLanguage(value, opts) {
        setting = String(value == null ? 'auto' : value);
        const next = resolve(setting);
        const changed = next !== current;
        current = next;

        document.documentElement.setAttribute('lang', current);

        if (!opts || opts.applyDom !== false) applyDom(document);

        if (changed || (opts && opts.force)) {
            listeners.forEach(function (cb) {
                try {
                    cb(current, setting);
                } catch (err) {
                    console.warn('[i18n] 订阅者出错', err);
                }
            });
        }
        return current;
    }

    function init(opts) {
        const o = opts || {};
        setLanguage(o.language || 'auto', { applyDom: !!o.applyDom });
        return current;
    }

    function onChange(cb) {
        if (typeof cb !== 'function') return function () { };
        listeners.push(cb);
        return function () {
            const i = listeners.indexOf(cb);
            if (i >= 0) listeners.splice(i, 1);
        };
    }

    const api = {
        init: init,
        t: t,
        applyDom: applyDom,
        setLanguage: setLanguage,
        getLanguage: function () { return current; },
        getSetting: function () { return setting; },
        onChange: onChange,
        supported: SUPPORTED.slice(),
        fallback: FALLBACK
    };

    global.Cretaceous = global.Cretaceous || {};
    global.Cretaceous.i18n = api;
    // 全局快捷方式：t('status.opened', { path: p })
    global.t = t;

})(window);
