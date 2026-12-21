/* 括号配对高亮（自实现，替代 CodeMirror 的 matchbrackets 插件）
 *
 * 为什么不用官方 addon：
 *   1. 它用"token 类型字符串**完全相等**"来判断两个括号是否同类。彩虹括号给
 *      不同层级的括号不同的 class（bracket rainbow-bracket-2 …），类型串永远
 *      不相等，于是配对经常找不到、或者跳到很远的地方去匹配；
 *   2. 它按字符扫描，是否跳过字符串/注释取决于 token 类型，一旦模式把字符串
 *      里的括号标成 bracket，它就会跨字符串配对，双引号一多就全乱。
 *
 * 这里的判定只要"token 类型首词是 bracket"，所以：
 *   * 字符串、注释、#\( 这类字符字面量里的括号天然不参与配对；
 *   * 彩虹括号的编号后缀不影响判定；
 *   * 与语言无关，以后接别的语言也能直接用。
 *
 * 对外只暴露 CretaceousBrackets.attach(cm)，在 CodeMirror 实例建好后调用一次。
 */
(function (global) {
    'use strict';

    const OPENERS = { '(': ')', '[': ']', '{': '}' };
    const CLOSERS = { ')': '(', ']': '[', '}': '{' };

    const MAX_SCAN_LINES = 1000;     // 最多跨多少行找对端（同官方插件的取舍）
    const MAX_LINE_LEN = 10000;      // 超长行不解析 token，直接跳过
    const MAX_MARK_LINE_LEN = 1000;  // 超长行不做高亮，避免每次移动光标都重排

    function attach(cm) {
        if (!cm || cm.state.cretaceousBrackets) return;
        cm.state.cretaceousBrackets = true;

        const Pos = CodeMirror.Pos;
        let marks = [];

        function clearMarks() {
            if (!marks.length) return;
            const current = marks;
            marks = [];
            cm.operation(function () {
                for (let i = 0; i < current.length; i++) current[i].clear();
            });
        }

        // 一行里"代码态括号"的位置表：{ 列号: 字符 }
        function bracketMap(lineNo, cache) {
            if (cache.has(lineNo)) return cache.get(lineNo);

            const map = Object.create(null);
            const text = cm.getLine(lineNo) || '';
            if (text.length <= MAX_LINE_LEN) {
                const tokens = cm.getLineTokens(lineNo);
                for (let i = 0; i < tokens.length; i++) {
                    const token = tokens[i];
                    const type = token.type || '';
                    if (type.indexOf('bracket') !== 0) continue;   // string/comment 等一律跳过
                    const str = token.string || '';
                    for (let k = 0; k < str.length; k++) {
                        const c = str.charAt(k);
                        if (OPENERS[c] || CLOSERS[c]) map[token.start + k] = c;
                    }
                }
            }
            cache.set(lineNo, map);
            return map;
        }

        // 从 (line, ch) 处的括号出发找对端；找不到返回 null
        function scanMatch(line, ch, dir, cache) {
            const stack = [];
            const lastLine = cm.lastLine();
            let lineNo = line;

            for (let step = 0; step <= MAX_SCAN_LINES; step++, lineNo += dir) {
                if (lineNo < 0 || lineNo > lastLine) return null;

                const text = cm.getLine(lineNo) || '';
                if (text.length > MAX_LINE_LEN) continue;

                const map = bracketMap(lineNo, cache);
                let i, stop;
                if (lineNo === line) {
                    // 起点所在行：只扫起点旁边剩下的部分，不能回头把左边的括号也算进来
                    i = ch + dir;
                    stop = dir > 0 ? text.length : -1;
                } else {
                    i = dir > 0 ? 0 : text.length - 1;
                    stop = dir > 0 ? text.length : -1;
                }

                for (; i !== stop; i += dir) {
                    const c = map[i];
                    if (!c) continue;

                    const sameDirection = (!!OPENERS[c]) === (dir > 0);
                    if (sameDirection) {
                        stack.push(c);
                    } else if (!stack.length) {
                        return { line: lineNo, ch: i, char: c };
                    } else {
                        stack.pop();
                    }
                }
            }
            return null;
        }

        // 光标处的括号及其对端
        function pairAt(pos) {
            const text = cm.getLine(pos.line) || '';
            const cache = new Map();
            let ch = -1;

            const isBracket = function (col) {
                if (col < 0 || col >= text.length) return false;
                return !!bracketMap(pos.line, cache)[col];
            };

            if (isBracket(pos.ch - 1)) ch = pos.ch - 1;            // 优先看光标左边
            else if (isBracket(pos.ch)) ch = pos.ch;
            if (ch < 0) return null;

            const c = text.charAt(ch);
            const dir = OPENERS[c] ? 1 : -1;
            const found = scanMatch(pos.line, ch, dir, cache);
            const expected = OPENERS[c] || CLOSERS[c];

            return {
                from: { line: pos.line, ch: ch },
                to: found,
                match: !!found && found.char === expected
            };
        }

        function refresh() {
            cm.operation(function () {
                clearMarks();

                const ranges = cm.listSelections();
                if (ranges.length !== 1 || !ranges[0].empty()) return;

                const res = pairAt(ranges[0].head);
                if (!res) return;

                if ((cm.getLine(res.from.line) || '').length > MAX_MARK_LINE_LEN) return;

                if (res.match) {
                    marks.push(cm.markText(Pos(res.from.line, res.from.ch),
                        Pos(res.from.line, res.from.ch + 1),
                        { className: 'CodeMirror-matchingbracket' }));
                    marks.push(cm.markText(Pos(res.to.line, res.to.ch),
                        Pos(res.to.line, res.to.ch + 1),
                        { className: 'CodeMirror-matchingbracket' }));
                } else {
                    // 找不到对端（或左右种类不配）：红一下提醒，不拦编辑
                    marks.push(cm.markText(Pos(res.from.line, res.from.ch),
                        Pos(res.from.line, res.from.ch + 1),
                        { className: 'CodeMirror-nonmatchingbracket' }));
                }
            });
        }

        cm.on('cursorActivity', refresh);
        cm.on('blur', clearMarks);
        cm.on('change', clearMarks);
        cm.on('swapDoc', function () { clearMarks(); refresh(); });

        // 暴露给调试用（比如控制台里 CretaceousBrackets.refresh(editor)）
        cm.state.cretaceousBracketsRefresh = refresh;
    }

    global.CretaceousBrackets = { attach: attach };

})(window);
