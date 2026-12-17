/* ==========================================================================
   Common Lisp 词法分析 + 缓冲区原语
   --------------------------------------------------------------------------
   这一层替代 Emacs 的 `parse-partial-sexp` / `forward-sexp` / `backward-sexp`，
   是 SLIME 缩进算法（contrib/slime-cl-indent.el）移植的基础设施。
   它只做"结构识别"，不知道任何缩进规则。

   token 类型：
     open           ( [ {
     close          ) ] }
     atom           符号、数字、|转义符号|
     string         "..."（可跨行，处理 \ 转义）
     char           #\x / #\Space / #\( ...
     comment        ; 到行尾
     blockcomment   #| ... |#（支持嵌套）
     prefix         ' ` , ,@ #' #. #+ #- #; 以及裸 #
   ========================================================================== */
(function (global, factory) {
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    global.CretaceousSyntax = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    const WS = ' \t\n\r\f';
    const OPEN = '([{';
    const CLOSE = ')]}';
    const TERMINATORS = WS + '()[]{}";\'`,|';

    function isWs(ch) {
        return ch !== undefined && WS.indexOf(ch) >= 0;
    }

    // ---------- 词法分析 ----------
    function tokenize(text) {
        const tokens = [];
        const n = text.length;
        let i = 0;

        function push(type, start, end) {
            tokens.push({ type: type, start: start, end: end });
        }

        while (i < n) {
            const ch = text[i];

            // 空白
            if (isWs(ch)) { i++; continue; }

            // 行注释 ; ...
            if (ch === ';') {
                let j = i + 1;
                while (j < n && text[j] !== '\n') j++;
                push('comment', i, j);
                i = j;
                continue;
            }

            // 块注释 #| ... |#（可嵌套）
            if (ch === '#' && text[i + 1] === '|') {
                let j = i + 2;
                let depth = 1;
                while (j < n && depth > 0) {
                    if (text[j] === '#' && text[j + 1] === '|') { depth++; j += 2; }
                    else if (text[j] === '|' && text[j + 1] === '#') { depth--; j += 2; }
                    else j++;
                }
                push('blockcomment', i, j);
                i = j;
                continue;
            }

            // 字符字面量 #\x / #\( / #\Space
            if (ch === '#' && text[i + 1] === '\\') {
                let j = i + 2;
                if (j < n) {
                    if (/[A-Za-z0-9]/.test(text[j])) {
                        while (j < n && /[A-Za-z0-9\-]/.test(text[j])) j++;
                    } else {
                        j++; // 单个字符，可能是 ( ) ; " 等
                    }
                }
                push('char', i, j);
                i = j;
                continue;
            }

            // 字符串 "..."（可跨行）
            if (ch === '"') {
                let j = i + 1;
                while (j < n) {
                    if (text[j] === '\\') { j += 2; continue; }
                    if (text[j] === '"') { j++; break; }
                    j++;
                }
                push('string', i, j);
                i = j;
                continue;
            }

            // 括号
            if (OPEN.indexOf(ch) >= 0) { push('open', i, i + 1); i++; continue; }
            if (CLOSE.indexOf(ch) >= 0) { push('close', i, i + 1); i++; continue; }

            // |转义符号|（可以包含空格和括号）
            if (ch === '|') {
                let j = i + 1;
                while (j < n) {
                    if (text[j] === '\\') { j += 2; continue; }
                    if (text[j] === '|') { j++; break; }
                    j++;
                }
                push('atom', i, j);
                i = j;
                continue;
            }

            // reader 宏前缀
            if (ch === '#') {
                const nxt = text[i + 1];
                if (nxt === '+' || nxt === '-' || nxt === ';' || nxt === "'" || nxt === '.') {
                    push('prefix', i, i + 2);
                    i += 2;
                    continue;
                }
                push('prefix', i, i + 1); // #( #* #x #b 等：只吃掉 #
                i++;
                continue;
            }
            if (ch === "'" || ch === '`') { push('prefix', i, i + 1); i++; continue; }
            if (ch === ',') {
                if (text[i + 1] === '@') { push('prefix', i, i + 2); i += 2; }
                else { push('prefix', i, i + 1); i++; }
                continue;
            }

            // 原子（符号/数字）
            {
                let j = i;
                while (j < n) {
                    const c = text[j];
                    if (TERMINATORS.indexOf(c) >= 0) break;
                    if (c === '#' && (text[j + 1] === '|' || text[j + 1] === '\\')) break;
                    j++;
                }
                if (j === i) j = i + 1; // 兜底，绝不原地打转
                push('atom', i, j);
                i = j;
                continue;
            }
        }

        return tokens;
    }

    // ---------- token 索引工具 ----------
    // 返回第一个 start >= pos 的 token 下标
    function tokenIndexAt(tokens, pos) {
        let lo = 0;
        let hi = tokens.length;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (tokens[mid].start < pos) lo = mid + 1;
            else hi = mid;
        }
        return lo;
    }

    function nextCodeToken(tokens, i) {
        while (i < tokens.length) {
            const t = tokens[i].type;
            if (t !== 'comment' && t !== 'blockcomment') return i;
            i++;
        }
        return i;
    }

    function prevCodeToken(tokens, i) {
        while (i >= 0) {
            const t = tokens[i].type;
            if (t !== 'comment' && t !== 'blockcomment') return i;
            i--;
        }
        return i;
    }

    // ---------- 正向：一个 sexp 的结束位置 ----------
    function sexpEnd(text, tokens, pos) {
        let i = nextCodeToken(tokens, tokenIndexAt(tokens, pos));
        if (i >= tokens.length) return text.length;

        const t = tokens[i];
        if (t.type === 'prefix') {
            const after = sexpEnd(text, tokens, t.end);
            return after;
        }
        if (t.type === 'open') {
            let depth = 0;
            for (let k = i; k < tokens.length; k++) {
                const tk = tokens[k];
                if (tk.type === 'open') depth++;
                else if (tk.type === 'close') {
                    depth--;
                    if (depth === 0) return tk.end;
                }
            }
            return text.length; // 不完整表单：到文末
        }
        return t.end;
    }

    // ---------- 反向：结束于 pos 的 sexp 的起点 ----------
    function sexpStart(text, tokens, pos) {
        let i = prevCodeToken(tokens, tokenIndexAt(tokens, pos) - 1);
        if (i < 0) return 0;

        const t = tokens[i];
        let start = t.start;

        if (t.type === 'close') {
            let depth = 0;
            for (let k = i; k >= 0; k--) {
                const tk = tokens[k];
                if (tk.type === 'close') depth++;
                else if (tk.type === 'open') {
                    depth--;
                    if (depth === 0) { start = tk.start; break; }
                }
            }
        }

        // 把前面的 reader 宏前缀一起吃进来：'(...)  ~(...)  #'foo  #;foo
        let p = prevCodeToken(tokens, tokenIndexAt(tokens, start) - 1);
        while (p >= 0 && tokens[p].type === 'prefix' && tokens[p].end === start) {
            start = tokens[p].start;
            p = prevCodeToken(tokens, p - 1);
        }

        return start;
    }

    // ---------- 部分解析状态（对应 Emacs parse-partial-sexp 的返回值） ----------
    // 返回数组 [depth, innermostStart, lastSexpStart]，对应 (elt state 0/1/2)
    function parsePartial(text, tokens, from, to) {
        const stack = [];
        let lastSexpStart = null;
        let i = nextCodeToken(tokens, tokenIndexAt(tokens, from));

        while (i < tokens.length) {
            const t = tokens[i];
            if (t.start >= to) break;

            if (t.type === 'prefix') { i++; continue; }

            if (t.type === 'open') {
                stack.push(t.start);
                i++;
                continue;
            }
            if (t.type === 'close') {
                if (stack.length > 0) {
                    const open = stack.pop();
                    lastSexpStart = open; // 一个 sexp 闭合了
                }
                i++;
                continue;
            }

            // atom / string / char 自成 sexp
            lastSexpStart = t.start;
            i++;
        }

        return [
            stack.length,
            stack.length > 0 ? stack[stack.length - 1] : null,
            lastSexpStart
        ];
    }

    // ---------- 缓冲区 ----------
    function makeBuffer(text) {
        const tokens = tokenize(text);
        const lineStarts = [0];
        for (let i = 0; i < text.length; i++) {
            if (text[i] === '\n') lineStarts.push(i + 1);
        }

        function lineOf(pos) {
            let lo = 0;
            let hi = lineStarts.length - 1;
            while (lo < hi) {
                const mid = (lo + hi + 1) >> 1;
                if (lineStarts[mid] <= pos) lo = mid;
                else hi = mid - 1;
            }
            return lo;
        }

        return {
            text: text,
            tokens: tokens,
            lineStarts: lineStarts,
            lineCount: lineStarts.length,

            lineOf: lineOf,
            lineStart: function (pos) { return lineStarts[lineOf(pos)]; },
            columnOf: function (pos) { return pos - lineStarts[lineOf(pos)]; },
            lineStartOfLine: function (line) { return lineStarts[line]; },
            lineEndOfLine: function (line) {
                if (line + 1 < lineStarts.length) return lineStarts[line + 1] - 1;
                return text.length;
            },

            tokenIndexAt: function (pos) { return tokenIndexAt(tokens, pos); },
            sexpEnd: function (pos) { return sexpEnd(text, tokens, pos); },
            sexpStart: function (pos) { return sexpStart(text, tokens, pos); },
            parsePartial: function (from, to) { return parsePartial(text, tokens, from, to); }
        };
    }

    return {
        tokenize: tokenize,
        makeBuffer: makeBuffer,
        sexpEnd: sexpEnd,
        sexpStart: sexpStart,
        parsePartial: parsePartial,
        selftest: selftest
    };

    // ---------- 自测 ----------
    function selftest(log) {
        const out = log || function () {};
        let pass = 0;
        let fail = 0;

        function eq(name, actual, expected) {
            const a = JSON.stringify(actual);
            const e = JSON.stringify(expected);
            if (a === e) { pass++; out('PASS  ' + name); }
            else { fail++; out('FAIL  ' + name + '  期望 ' + e + ' 实际 ' + a); }
        }

        function buf(src) { return makeBuffer(src); }

        // 1 字符串里的括号不入栈
        let b = buf('(a (b "(" )');
        eq('字符串里的括号被忽略', b.parsePartial(0, b.text.length)[0], 1);

        // 2 字符字面量 #\(
        b = buf('(a #\\( b)');
        eq('#\\( 不改变深度', b.parsePartial(0, b.text.length)[0], 0);

        // 3 具名字符 #\Space
        b = buf('(a #\\Space b)');
        eq('#\\Space 吃掉整个名字', b.tokens.filter(t => t.type === 'char').length, 1);

        // 4 嵌套块注释
        b = buf('(a #| ( #| ( |# ( |# b)');
        eq('嵌套块注释里的括号被忽略', b.parsePartial(0, b.text.length)[0], 0);

        // 5 |转义符号|
        b = buf('(a |(foo (bar| b)');
        eq('|...| 里的括号被忽略', b.parsePartial(0, b.text.length)[0], 0);

        // 6 行注释
        b = buf('(a ; (\n b)');
        eq('行注释里的括号被忽略', b.parsePartial(0, b.text.length)[0], 0);

        // 7 sexpEnd 基本
        b = buf('(a b) c');
        eq('sexpEnd 匹配右括号', b.sexpEnd(0), 5);

        // 8 sexpEnd 带 prefix
        b = buf("'(a b) c");
        eq("sexpEnd 跳过 ' 前缀", b.sexpEnd(0), 6);

        // 9 sexpEnd 不完整表单
        b = buf('(a (b c');
        eq('不完整表单走到文末', b.sexpEnd(0), 7);

        // 10 sexpStart
        b = buf("(foo '(a b))");
        eq('sexpStart 认出带引号的 sexp', b.sexpStart(11), 5);

        // 11 innermost
        b = buf('(defun foo (x) (bar');
        eq('innermost 是 (bar 的位置', b.parsePartial(0, b.text.length)[1], 15);

        // 12 顶层无包含表单
        b = buf('(defun foo ())\n');
        eq('顶层 innermost 为 null', b.parsePartial(0, b.text.length)[1], null);

        // 13 列号
        b = buf('(a)\n  (b)');
        eq('第二行起始列', b.columnOf(b.lineStart(1)), 0);
        eq('第二行内容列', b.columnOf(b.lineStart(1) + 2), 2);

        // 14 跨行字符串
        b = buf('(a "line1\nline2" b)');
        eq('跨行字符串仍是一个 token', b.tokens.filter(t => t.type === 'string').length, 1);
        eq('跨行字符串里的括号被忽略', b.parsePartial(0, b.text.length)[0], 0);

        // 15 #+/#- 前置
        b = buf('#+foo (bar)\n#-bar (baz)');
        eq('#+/#- 之后回到深度 0', b.parsePartial(0, b.text.length)[0], 0);

        // 16 #; 前缀
        b = buf('(a #;(b) c)');
        eq('#; 之后的结构深度正确', b.parsePartial(0, b.text.length)[0], 0);

        // 17 #( 向量
        b = buf('#(1 2)');
        eq('#( 向量算一层括号', b.parsePartial(0, b.text.length)[0], 0);
        eq('#( 的 sexpEnd', b.sexpEnd(0), 6);

        // 18 空输入
        b = buf('');
        eq('空文本不崩', b.parsePartial(0, 0)[0], 0);

        // 19 只有括号
        b = buf('()');
        eq('空表', b.parsePartial(0, 2)[0], 0);

        out('');
        out('总计：' + pass + ' 通过，' + fail + ' 失败');
        return fail === 0;
    }
});