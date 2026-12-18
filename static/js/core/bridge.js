/*
 * Cretaceous 前端 bridge —— 所有后端调用的统一入口。
 *
 * 两种写法并存，互不干扰：
 *   1) 老写法 window.pywebview.api.xxx(...) 继续可用。install() 会给每个
 *      后端方法套一层 catch：异常不再静默消失，而是同时出现在控制台、
 *      状态栏和 bridge.errors 里。
 *   2) 新写法 const {ok, data, msg} = await bridge.call('xxx', ...)：
 *      永远不抛异常，成功失败都看 ok。
 */
(function (global) {
    'use strict';

    var POLL_MS = 20;
    var POLL_MAX = 500;      // 最多等 10 秒
    var MAX_ERRORS = 20;

    var state = {
        installed: false,
        original: Object.create(null),
        errors: []
    };

    /* ---------- 工具 ---------- */

    function api() {
        return (global.pywebview && global.pywebview.api) || null;
    }

    function whenApiReady() {
        return new Promise(function (resolve) {
            if (api()) { resolve(api()); return; }
            var ticks = 0;
            var timer = setInterval(function () {
                if (api()) {
                    clearInterval(timer);
                    resolve(api());
                } else if (++ticks >= POLL_MAX) {
                    clearInterval(timer);
                    resolve(null);
                }
            }, POLL_MS);
        });
    }

    function errorText(name, err) {
        if (!err) return name + ' 调用失败';
        if (typeof err === 'string') return err;
        var msg = err.message || String(err);
        return name + ': ' + msg;
    }

    function showStatus(text) {
        // app.js 的 setStatus 是全局函数，直接复用，不另做一套提示
        if (typeof global.setStatus === 'function') {
            global.setStatus(text, true);
            return;
        }
        console.error('[bridge] ' + text);
    }

    function reportError(name, err) {
        var text = errorText(name, err);
        state.errors.push({ api: name, message: text, at: new Date().toISOString() });
        if (state.errors.length > MAX_ERRORS) state.errors.shift();
        console.error('[bridge] ' + text, err);
        showStatus('后端错误：' + text);
    }

    /* ---------- 安装：接管老写法的异常 ---------- */

    function install() {
        if (state.installed) return true;
        var target = api();
        if (!target) return false;

        Object.keys(target).forEach(function (name) {
            var fn = target[name];
            if (typeof fn !== 'function') return;
            state.original[name] = fn;
            target[name] = function () {
                var args = Array.prototype.slice.call(arguments);
                var ret;
                try {
                    ret = fn.apply(target, args);
                } catch (e) {
                    reportError(name, e);
                    throw e;      // 保持原有语义，不把失败伪装成成功
                }
                if (ret && typeof ret.then === 'function') {
                    return ret.catch(function (e) {
                        reportError(name, e);
                        throw e;
                    });
                }
                return ret;
            };
        });

        state.installed = true;

        global.addEventListener('unhandledrejection', function (ev) {
            console.error('[bridge] 未处理的 Promise 拒绝:', ev.reason);
        });

        console.log('[bridge] 已接管 ' +
            Object.keys(state.original).length + ' 个后端方法');
        return true;
    }

    /* ---------- 新写法：统一的 {ok, data, msg} ---------- */

    async function call(name) {
        var args = Array.prototype.slice.call(arguments, 1);
        var target = await whenApiReady();
        if (!target) {
            return { ok: false, data: null, msg: '后端未就绪（pywebview.api 不可用）' };
        }
        var fn = state.original[name] || target[name];
        if (typeof fn !== 'function') {
            return { ok: false, data: null, msg: '后端方法不存在: ' + name };
        }
        try {
            var raw = await fn.apply(target, args);
            if (raw && typeof raw === 'object' && !Array.isArray(raw) && 'success' in raw) {
                return { ok: raw.success !== false, data: raw, msg: raw.message || '' };
            }
            return { ok: true, data: raw, msg: '' };
        } catch (err) {
            reportError(name, err);
            return { ok: false, data: null, msg: errorText(name, err) };
        }
    }

    /* ---------- 对外 ---------- */

    var bridge = {
        install: install,
        call: call,
        whenApiReady: whenApiReady,
        errors: state.errors,
        lastError: function () {
            return state.errors[state.errors.length - 1] || null;
        },
        clearErrors: function () {
            state.errors.length = 0;
        }
    };

    global.CretaceousBridge = bridge;
    global.bridge = bridge;      // 方便在 DevTools 里直接敲 bridge.call('get_workspace')

    if (api()) {
        install();
    } else {
        global.addEventListener('pywebviewready', install);
    }
})(window);
