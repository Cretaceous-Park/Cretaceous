/* ==========================================================================
 * 会话恢复：把"上次关窗口时开着哪些标签"记下来，下次启动原样还原
 *
 * 记录内容（session.json，与 settings.json 同目录）：
 *   - 打开的文件路径列表 + 当前激活序号
 *   - 未保存的临时缓冲区内容（untitled），以及有未保存修改的文件内容
 *   - 上次的工作区
 *
 * 几个刻意的取舍：
 *   1. 只在"标签状态变化"后延迟落盘（1.2s 去抖），不做逐键写入
 *   2. 启动阶段先不记录（arm 之前 touch 无效），否则会用空状态覆盖上次的会话
 *   3. 恢复时读不到的文件直接跳过——文件可能被删/被挪走，不能让启动失败
 * ========================================================================== */
(function (global) {
    'use strict';

    // i18n 取词：i18n.js 未加载时原样返回 key
    const tr = function (key, params) {
        return (typeof window.t === 'function') ? window.t(key, params) : key;
    };

    const SAVE_DELAY = 1200;        // 变化后延迟多久落盘
    const MAX_TABS = 20;            // 最多恢复多少个标签
    const MAX_BUFFER = 256 * 1024;  // 单个缓冲区内容不超过这么多字符才记

    let timer = null;
    let armed = false;

    function api() {
        return global.pywebview && global.pywebview.api;
    }

    /* ---------- 快照 ---------- */

    function snapshot() {
        if (typeof openTabs === 'undefined' || !Array.isArray(openTabs)) return null;

        const tabs = openTabs.slice(0, MAX_TABS).map(function (t) {
            if (t.path) {
                const item = { path: t.path, name: t.name, dirty: !!t.dirty };
                // 有未保存修改时才带上内容，避免把整个仓库塞进 session.json
                if (t.dirty && typeof t.content === 'string' && t.content.length <= MAX_BUFFER) {
                    item.content = t.content;
                }
                return item;
            }
            return {
                name: t.name || 'untitled',
                content: typeof t.content === 'string' ? t.content.slice(0, MAX_BUFFER) : '',
                dirty: !!t.dirty
            };
        });

        return {
            workspace: (typeof workspacePath !== 'undefined' && workspacePath) ? workspacePath : null,
            activeIndex: Math.max(0, openTabs.indexOf(typeof activeTab !== 'undefined' ? activeTab : null)),
            tabs: tabs
        };
    }

    /* ---------- 落盘 ---------- */

    function saveNow() {
        timer = null;
        if (!armed) return;
        const a = api();
        if (!a || typeof a.save_session !== 'function') return;
        const data = snapshot();
        if (!data) return;
        try {
            const p = a.save_session(data);
            if (p && typeof p.catch === 'function') p.catch(function () { });
        } catch (err) {
            console.warn('[session] 保存失败', err);
        }
    }

    function touch() {
        if (!armed) return;
        if (timer) clearTimeout(timer);
        timer = setTimeout(saveNow, SAVE_DELAY);
    }

    function flush() {
        if (timer) clearTimeout(timer);
        saveNow();
    }

    // 启动恢复正常结束后才允许写入
    function arm() {
        if (armed) return;
        armed = true;
        global.addEventListener('beforeunload', flush);
    }

    /* ---------- 恢复 ---------- */

    async function restore() {
        const a = api();
        if (!a || typeof a.get_session !== 'function') return 0;

        let session = null;
        try {
            const res = await a.get_session();
            if (res && res.success) session = res.session;
        } catch (err) {
            console.warn('[session] 读取失败', err);
            return 0;
        }
        if (!session || !Array.isArray(session.tabs) || !session.tabs.length) return 0;

        const restored = [];
        for (let i = 0; i < session.tabs.length && restored.length < MAX_TABS; i++) {
            const it = session.tabs[i];
            if (it.path) {
                let res = null;
                try {
                    res = await a.read_file_by_path(it.path);
                } catch (err) {
                    res = null;
                }
                if (!res || !res.success) continue;      // 文件没了就跳过
                const hasBuffer = it.dirty && typeof it.content === 'string';
                restored.push({
                    path: res.path,
                    name: res.name,
                    content: hasBuffer ? it.content : res.content,
                    dirty: !!hasBuffer,
                    language: typeof languageForPath === 'function' ? languageForPath(res.path) : null
                });
            } else if (typeof it.content === 'string') {
                restored.push({
                    path: null,
                    name: it.name || 'untitled',
                    content: it.content,
                    dirty: !!it.dirty,
                    language: null
                });
            }
        }

        if (!restored.length) return 0;

        // 整体替换掉初始的空缓冲区，再切到上次激活的那个
        const idx = Math.min(Math.max(Number(session.activeIndex) || 0, 0), restored.length - 1);
        const dirtyFlags = restored.map(function (t) { return t.dirty; });

        openTabs.length = 0;
        restored.forEach(function (t) { openTabs.push(t); });

        const target = restored[idx];
        if (typeof switchTab === 'function') {
            switchTab(target);       // 顺便应用语言 profile、清空 undo 历史
        }

        // switchTab 会把 dirty 清零，这里按快照恢复（未保存的修改不能悄悄丢掉）
        restored.forEach(function (t, i) {
            if (dirtyFlags[i]) t.dirty = true;
        });
        if (typeof renderTabs === 'function') renderTabs();

        // 工作区放在最后恢复，避免文件树刷新打断编辑器状态
        if (session.workspace && global.Cretaceous && global.Cretaceous.setWorkspaceByPath) {
            let current = null;
            try {
                const ws = await a.get_workspace();
                if (ws && ws.success) current = ws.workspace;
            } catch (err) { /* ignore */ }
            if (current !== session.workspace) {
                global.Cretaceous.setWorkspaceByPath(session.workspace);
            }
        }

        if (typeof setStatus === 'function') {
            setStatus(tr('status.restored', { count: restored.length }));
        }
        return restored.length;
    }

    /* ---------- 导出 ---------- */

    const apiObj = {
        touch: touch,
        flush: flush,
        arm: arm,
        restore: restore,
        snapshot: snapshot
    };

    global.Cretaceous = global.Cretaceous || {};
    global.Cretaceous.Session = apiObj;

})(window);
