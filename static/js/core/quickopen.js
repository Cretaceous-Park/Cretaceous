/* ==========================================================================
 * 快速打开（Ctrl+P）与跳转到行（Ctrl+G）—— 顶部浮层调色板
 *
 * 实现要点：
 *   - DOM 全部在首次调用时创建，index.html 里不写标记（少一处需要手工同步的地方）
 *   - 文件索引由后端 index_workspace_files 提供（os.walk 剪枝），前端只做筛选与排序，
 *     这样敲键盘不会反复打盘；结果在前端缓存 20 秒，切工作区时由 app.js 调 invalidate()
 *   - 模糊匹配用子序列 + 评分（连续命中、词边界、命中位置靠前加权），
 *     不追求 fzf 的精确排序，但要保证"输入 cmds 能定位到 commands.js"
 *   - 跳转到行支持 "12" 和 "12:5"（行:列）两种写法
 *
 * 对外接口（挂在 window.Cretaceous.QuickOpen）：
 *   showFiles({ onPick(path), isOpen(path), onClose() })   打开文件调色板
 *   showGotoLine({ getEditor() })                          打开跳转到行
 *   isOpen()                                               浮层是否可见
 *   invalidate()                                           丢弃文件索引缓存
 * ========================================================================== */
(function (global) {
    'use strict';

    // i18n 不可用时退化成 key 本身，绝不因为语言包没加载就崩
    function tr(key, params) {
        const I = global.Cretaceous && global.Cretaceous.i18n;
        return I ? I.t(key, params) : key;
    }

    const MAX_ROWS = 60;          // 列表最多渲染多少行
    const CACHE_TTL = 20000;      // 文件索引缓存有效期（毫秒）
    let overlay = null;           // 浮层根节点
    let inputEl = null;           // 输入框
    let listEl = null;            // 结果列表
    let countEl = null;           // 左下角计数
    let hintEl = null;            // 右下角按键提示

    let mode = 'file';            // 'file' | 'line'
    let ctx = {};                 // 调用方传入的上下文
    let rows = [];                // 当前渲染出的条目
    let cursor = 0;               // 当前高亮下标

    let cache = { at: 0, files: [], error: '' };
    let seq = 0;                  // 防止旧请求覆盖新结果

    /* ---------- 模糊匹配 ---------- */

    // 子序列匹配，返回命中的下标数组；不匹配返回 null
    function matchPositions(text, query) {
        if (!query) return null;
        const pos = [];
        let from = 0;
        for (let i = 0; i < query.length; i++) {
            const c = query.charAt(i);
            const hit = text.indexOf(c, from);
            if (hit < 0) return null;
            pos.push(hit);
            from = hit + 1;
        }
        return pos;
    }

    // 多个词（空格分隔）都要命中，取并集用于高亮
    function matchAllPositions(text, terms) {
        const set = new Set();
        for (let i = 0; i < terms.length; i++) {
            const pos = matchPositions(text.toLowerCase(), terms[i]);
            if (pos) pos.forEach(function (p) { set.add(p); });
        }
        if (!set.size) return null;
        return Array.from(set).sort(function (a, b) { return a - b; });
    }

    // 单个文件对一组词的综合得分：-1 表示有词没命中
    function scoreFile(file, terms) {
        if (!terms.length) return 0;
        const nameLower = file.name.toLowerCase();
        const relLower = file.rel.toLowerCase();
        let total = 0;
        for (let i = 0; i < terms.length; i++) {
            const sName = matchScore(nameLower, terms[i]);
            const sRel = matchScore(relLower, terms[i]);
            let best = -1;
            // 文件名命中给额外权重，避免全是目录路径碰巧匹配
            if (sName >= 0) best = sName + 30;
            if (sRel >= 0 && sRel > best) best = sRel;
            if (best < 0) return -1;
            total += best;
        }
        return total;
    }

    // 打分：越大越靠前；-1 表示不匹配
    function matchScore(text, query) {
        const pos = matchPositions(text, query);
        if (!pos) return -1;

        let score = 0;
        for (let i = 0; i < pos.length; i++) {
            const at = pos[i];
            const prev = at > 0 ? text.charAt(at - 1) : '';
            // 词边界（开头或分隔符后）优先
            if (!prev || '/\\_-. '.indexOf(prev) >= 0) score += 12;
            // 与上一个命中相邻 → 连续的加分递增
            if (i > 0 && at === pos[i - 1] + 1) score += 6 + i;
            else score += 1;
        }
        score -= pos[0];                                  // 命中位置越靠前越好
        score -= (text.length - query.length) * 0.03;     // 同样命中时短路径更好
        return score;
    }
    /* ---------- 浮层构建 ---------- */

    function buildDom() {
        if (overlay) return;

        overlay = document.createElement('div');
        overlay.className = 'qo-overlay';

        const box = document.createElement('div');
        box.className = 'qo-box';

        inputEl = document.createElement('input');
        inputEl.className = 'qo-input';
        inputEl.setAttribute('type', 'text');
        inputEl.setAttribute('spellcheck', 'false');
        inputEl.setAttribute('autocomplete', 'off');

        listEl = document.createElement('div');
        listEl.className = 'qo-list';

        const footer = document.createElement('div');
        footer.className = 'qo-footer';
        countEl = document.createElement('span');
        countEl.className = 'qo-count';
        hintEl = document.createElement('span');
        hintEl.className = 'qo-hint';
        footer.appendChild(countEl);
        footer.appendChild(hintEl);

        box.appendChild(inputEl);
        box.appendChild(listEl);
        box.appendChild(footer);
        overlay.appendChild(box);
        document.body.appendChild(overlay);

        inputEl.addEventListener('input', onInput);
        inputEl.addEventListener('keydown', onKeyDown, true);
        // 点击遮罩空白处关闭；点浮层内部不关
        overlay.addEventListener('mousedown', function (e) {
            if (e.target === overlay) close();
        });
        overlay.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    }

    function openWith(placeholder) {
        buildDom();
        inputEl.value = '';
        inputEl.placeholder = placeholder || '';
        listEl.innerHTML = '';
        rows = [];
        cursor = 0;
        overlay.classList.add('show');
        inputEl.focus();
    }

    function close() {
        if (!overlay) return;
        overlay.classList.remove('show');
        rows = [];
        const cb = ctx.onClose;
        ctx = {};
        // 关掉后把焦点还给编辑器，否则接下来敲键盘没反应
        if (typeof cb === 'function') cb();
    }

    function isOpen() {
        return !!overlay && overlay.classList.contains('show');
    }

    /* ---------- 文件索引 ---------- */

    function invalidate() {
        cache = { at: 0, files: [], error: '' };
    }

    function loadIndex(force) {
        if (!force && cache.files.length && Date.now() - cache.at < CACHE_TTL) {
            return Promise.resolve();
        }
        const api = global.pywebview && global.pywebview.api;
        if (!api || typeof api.index_workspace_files !== 'function') {
            cache.files = [];
            cache.error = tr('quickopen.error.notReady');
            return Promise.resolve();
        }

        const mine = ++seq;
        return api.index_workspace_files(4000, !!force).then(function (res) {
            if (mine !== seq) return;          // 已有更新的请求，丢弃这次结果
            if (res && res.success) {
                cache.files = res.files || [];
                cache.at = Date.now();
                cache.error = res.truncated ? tr('quickopen.error.truncated', { count: res.count }) : '';
            } else {
                cache.files = [];
                cache.error = (res && res.message) || '索引失败';
            }
        }).catch(function (err) {
            if (mine !== seq) return;
            cache.files = [];
            cache.error = String(err);
        });
    }
    /* ---------- 渲染 ---------- */

    function dirOf(rel) {
        const i = rel.lastIndexOf('/');
        return i < 0 ? '' : rel.slice(0, i + 1);
    }

    function highlightInto(parent, text, terms) {
        const pos = terms && terms.length ? matchAllPositions(text, terms) : null;
        if (!pos || !pos.length) {
            parent.textContent = text;
            return;
        }
        let last = 0;
        pos.forEach(function (p) {
            if (p > last) parent.appendChild(document.createTextNode(text.slice(last, p)));
            const mark = document.createElement('mark');
            mark.className = 'qo-hit';
            mark.textContent = text.charAt(p);
            parent.appendChild(mark);
            last = p + 1;
        });
        if (last < text.length) {
            parent.appendChild(document.createTextNode(text.slice(last)));
        }
    }

    function renderList(query) {
        listEl.innerHTML = '';
        // 空格分隔的多个词必须全部命中（和常见编辑器的快速打开一致）
        const terms = String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean);

        if (mode === 'line') {
            renderLineHint();
            return;
        }

        if (!cache.files.length) {
            const empty = document.createElement('div');
            empty.className = 'qo-empty';
            empty.textContent = cache.error ? cache.error + tr('quickopen.error.retryHint') : tr('quickopen.empty.noFiles');
            listEl.appendChild(empty);
            rows = [];
            updateFooter();
            return;
        }

        let picked;
        if (!terms.length) {
            picked = cache.files.slice(0, MAX_ROWS).map(function (f) {
                return { file: f, score: 0, terms: terms };
            });
        } else {
            const scored = [];
            for (let i = 0; i < cache.files.length; i++) {
                const f = cache.files[i];
                const score = scoreFile(f, terms);
                if (score >= 0) scored.push({ file: f, score: score, terms: terms });
            }
            scored.sort(function (a, b) {
                if (b.score !== a.score) return b.score - a.score;
                return a.file.rel.length - b.file.rel.length;
            });
            picked = scored.slice(0, MAX_ROWS);
        }

        rows = picked.map(function (it) { return it.file; });
        if (cursor >= rows.length) cursor = Math.max(0, rows.length - 1);

        picked.forEach(function (it, idx) {
            const row = document.createElement('div');
            row.className = 'qo-row' + (idx === cursor ? ' active' : '');
            row.dataset.index = String(idx);

            const name = document.createElement('span');
            name.className = 'qo-name';
            highlightInto(name, it.file.name, it.terms);

            const dir = document.createElement('span');
            dir.className = 'qo-dir';
            dir.textContent = dirOf(it.file.rel);

            row.appendChild(name);
            row.appendChild(dir);

            if (ctx.isOpen && ctx.isOpen(it.file.path)) {
                const badge = document.createElement('span');
                badge.className = 'qo-badge';
                badge.textContent = tr('quickopen.badge.opened');
                row.appendChild(badge);
            }

            row.addEventListener('mousemove', function () { setCursor(idx); });
            row.addEventListener('mousedown', function (e) {
                e.preventDefault();     // 别把焦点从输入框抢走
                setCursor(idx);
                pick();
            });

            listEl.appendChild(row);
        });

        updateFooter();
    }

    function renderLineHint() {
        const editor = ctx.getEditor && ctx.getEditor();
        const text = document.createElement('div');
        text.className = 'qo-empty';
        if (!editor) {
            text.textContent = tr('quickopen.line.noEditor');
        } else {
            const pos = editor.getCursor();
            text.textContent = tr('quickopen.line.cursor', { line: pos.line + 1, col: pos.ch + 1, total: editor.lineCount() });
        }
        listEl.appendChild(text);
        rows = [];
        updateFooter();
    }

    function updateFooter() {
        if (!countEl) return;
        if (mode === 'file') {
            countEl.textContent = cache.files.length ? tr('quickopen.footer.count', { shown: rows.length, total: cache.files.length }) : '';
            hintEl.textContent = tr('quickopen.footer.keysFiles');
        } else {
            countEl.textContent = '';
            hintEl.textContent = tr('quickopen.footer.keysLine');
        }
    }

    function setCursor(idx) {
        if (mode !== 'file' || !rows.length) return;
        if (idx < 0) idx = rows.length - 1;
        if (idx >= rows.length) idx = 0;
        cursor = idx;

        const nodes = listEl.children;
        for (let i = 0; i < nodes.length; i++) {
            const node = nodes[i];
            if (node.classList.contains('qo-row')) {
                node.classList.toggle('active', Number(node.dataset.index) === cursor);
            }
        }
        const activeEl = listEl.querySelector('.qo-row.active');
        if (activeEl && activeEl.scrollIntoView) {
            activeEl.scrollIntoView({ block: 'nearest' });
        }
    }
    /* ---------- 交互 ---------- */

    let inputTimer = null;

    function onInput() {
        if (mode === 'line') return;
        // 小幅防抖：连续敲字时不做无谓重排
        if (inputTimer) clearTimeout(inputTimer);
        inputTimer = setTimeout(function () {
            inputTimer = null;
            cursor = 0;
            renderList(inputEl.value);
        }, 40);
    }

    // 防抖期间按了回车/方向键：立刻把这次输入结算掉，避免用到上一屏的结果
    function flushInput() {
        if (!inputTimer) return;
        clearTimeout(inputTimer);
        inputTimer = null;
        cursor = 0;
        renderList(inputEl.value);
    }

    function pick() {
        if (mode !== 'file') {
            applyLine();
            return;
        }
        flushInput();
        const file = rows[cursor];
        if (!file) return;
        const cb = ctx.onPick;
        close();
        if (typeof cb === 'function') cb(file.path);
    }

    function applyLine() {
        const editor = ctx.getEditor && ctx.getEditor();
        if (!editor) { close(); return; }

        const raw = String(inputEl.value || '').trim();
        const m = /^(\d+)\s*[:,;\s]\s*(\d+)$/.exec(raw) || /^(\d+)$/.exec(raw);
        if (!m) {
            hintEl.textContent = tr('quickopen.line.invalid');
            return;
        }

        const total = editor.lineCount();
        let line = parseInt(m[1], 10);
        if (!isFinite(line)) line = 1;
        line = Math.min(Math.max(1, line), total);

        const lineText = editor.getLine(line - 1) || '';
        let ch;
        if (m[2]) {
            let col = parseInt(m[2], 10);
            if (!isFinite(col)) col = 1;
            ch = Math.min(Math.max(0, col - 1), lineText.length);
        } else {
            // 没写列号就落到第一个非空白字符，和多数编辑器一致
            ch = lineText.search(/\S/);
            if (ch < 0) ch = 0;
        }

        close();
        editor.setCursor({ line: line - 1, ch: ch });
        editor.scrollIntoView({ line: line - 1, ch: ch }, 80);
        editor.focus();
    }

    function onKeyDown(e) {
        if (e.isComposing || e.keyCode === 229) return;

        const key = e.key;
        let handled = true;

        // 方向键/翻页前先把待结算的输入处理掉
        if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'PageDown' || key === 'PageUp') {
            if (mode === 'file') flushInput();
        }

        if (key === 'Escape') {
            close();
        } else if (key === 'Enter') {
            pick();
        } else if (key === 'ArrowDown') {
            setCursor(cursor + 1);
        } else if (key === 'ArrowUp') {
            setCursor(cursor - 1);
        } else if (key === 'PageDown') {
            setCursor(cursor + 10);
        } else if (key === 'PageUp') {
            setCursor(cursor - 10);
        } else if (e.ctrlKey && (key === 'p' || key === 'P' || key === 'g' || key === 'G')) {
            // Ctrl+P / Ctrl+G 再按一次 = 关闭（切换语义）
            close();
        } else {
            handled = false;
        }

        if (handled) {
            e.preventDefault();
            e.stopPropagation();
        }
    }

    /* ---------- 对外接口 ---------- */

    function showFiles(opts) {
        if (isOpen()) { close(); return; }
        mode = 'file';
        ctx = opts || {};
        openWith(tr('quickopen.placeholder.files'));
        // 先用缓存立刻出结果，再按需刷新索引
        renderList('');
        if (!cache.files.length) {
            countEl.textContent = tr('quickopen.indexing');
        }
        loadIndex(false).then(function () { renderList(inputEl.value); });
    }

    function showGotoLine(opts) {
        if (isOpen()) { close(); return; }
        mode = 'line';
        ctx = opts || {};

        const editor = ctx.getEditor && ctx.getEditor();
        if (!editor) return false;

        const pos = editor.getCursor();
        openWith(tr('quickopen.placeholder.line', { total: editor.lineCount() }));
        inputEl.value = String(pos.line + 1);
        inputEl.select();
        renderList('');
        return true;
    }

    global.Cretaceous = global.Cretaceous || {};
    global.Cretaceous.QuickOpen = {
        showFiles: showFiles,
        showGotoLine: showGotoLine,
        isOpen: isOpen,
        invalidate: invalidate,
        _score: matchScore,          // 供自检脚本调用
        _scoreFile: scoreFile,
        _positions: matchPositions,
        _allPositions: matchAllPositions
    };

})(window);
