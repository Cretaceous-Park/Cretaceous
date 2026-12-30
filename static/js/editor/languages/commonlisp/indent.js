/* ==========================================================================
   Common Lisp 缩进引擎（indent.js）
   --------------------------------------------------------------------------
   本文件是 SLIME 的衍生作品，来源与许可见下：
     SLIME — Copyright (C) the SLIME contributors
     Licensed GPL-2.0-or-later — https://github.com/slime/slime
   Cretaceous 整体以 GPL-3.0-or-later 发布（仓库根 LICENSE），本文件沿用同一许可。

   This file is derived from SLIME and is distributed under the same terms.
   逐函数移植自 SLIME 2.32 contrib/slime-cl-indent.el：
     common-lisp-indent-function-1   794
     common-lisp-indent-call-method  1031
     lisp-indent-259                 1179
     lisp-indent-lambda-list         1066
     lisp-properly-indent-lambda-list 1073
     common-lisp-lambda-list-initial-value-form-p 1141
     lisp-indent-tagbody             1296
     lisp-indent-do                  1321

   为了能 1:1 转写，这里保留了 Emacs 的"当前光标 point"模型：
   Ed 对象上的 p 就是 point，所有函数都按 elisp 的原始顺序读写它。

   本文件不含任何"符号 → 规则"的数据（在 specs.js 里），
   也不做代码风格决策（选项在 opt 里）。
   ========================================================================== */
(function (global, factory) {
    const isNode = (typeof module === 'object' && module && module.exports);
    const api = factory(
        isNode ? require('./syntax.js') : global.CretaceousSyntax,
        isNode ? require('./specs.js') : global.CretaceousSpecs
    );
    if (isNode) module.exports = api;
    global.CretaceousIndent = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (S, SPECS_MOD) {
    'use strict';

    // ---------- 选项（对应 20 个 defcustom，只取实现用到的） ----------
    const DEFAULTS = {
        backtrack: 6,                     // lisp-indent-maximum-backtracking
        tagIndent: 1,                     // lisp-tag-indentation
        tagBodyIndent: 3,                 // lisp-tag-body-indentation
        backquote: true,                  // lisp-backquote-indentation
        loopSubclauses: true,             // lisp-loop-indent-subclauses
        simpleLoopIndent: 2,              // lisp-simple-loop-indentation
        loopClausesIndent: 2,             // lisp-loop-clauses-indentation
        loopBodyIndent: 3,                // lisp-loop-body-forms-indentation
        loopBodyRelative: false,          // lisp-loop-indent-body-forms-relative-to-loop-start
        loopFormsLikeKeywords: false,     // lisp-loop-indent-forms-like-keywords
        alignKeywords: true,              // lisp-align-keywords-in-calls
        lambdaListIndent: true,           // lisp-lambda-list-indentation
        lambdaKeywordAlign: false,        // lisp-lambda-list-keyword-alignment
        lambdaParamIndent: 2,             // lisp-lambda-list-keyword-parameter-indentation
        lambdaParamAlign: false,          // lisp-lambda-list-keyword-parameter-alignment
        bodyIndent: 2                     // lisp-body-indent
    };

    const LL_KEYWORD = /^&(optional|rest|key|allow-other-keys|aux|whole|body|environment|more)\b/;
    const LL_SINGLE = /^&(whole|environment)\b/;
    const FEATURE = /^#!?[+-]/;
    const WORDCH = /[A-Za-z0-9\u0080-\uffff_\-+*\/<>=!?%&$.:@^~]/;

    function makeOpts(o) {
        const out = {};
        Object.keys(DEFAULTS).forEach(function (k) { out[k] = DEFAULTS[k]; });
        if (o) Object.keys(o).forEach(function (k) { if (k in out) out[k] = o[k]; });
        return out;
    }

    function isFn(spec) {
        return spec && typeof spec === 'object' && !Array.isArray(spec) && typeof spec.fn === 'string';
    }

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

    function nextCode(tokens, i) {
        while (i < tokens.length) {
            const t = tokens[i].type;
            if (t !== 'comment' && t !== 'blockcomment') return i;
            i++;
        }
        return i;
    }

    // ======================================================================
    // 光标（模拟 Emacs point）
    // ======================================================================
    function Ed(buf, p, opt) {
        this.b = buf;
        this.text = buf.text;
        this.tokens = buf.tokens;
        this.p = p || 0;
        this.opt = opt;
    }

    Ed.prototype.goto = function (pos) { this.p = pos; return this; };
    Ed.prototype.col = function () { return this.b.columnOf(this.p); };
    Ed.prototype.lineOf = function (pos) { return this.b.lineOf(pos === undefined ? this.p : pos); };
    Ed.prototype.charAt = function (pos) {
        return pos >= 0 && pos < this.text.length ? this.text[pos] : '';
    };
    Ed.prototype.after = function () { return this.charAt(this.p); };
    Ed.prototype.before = function () { return this.charAt(this.p - 1); };
    Ed.prototype.eolp = function () {
        return this.p >= this.text.length || this.text[this.p] === '\n';
    };
    Ed.prototype.atWord = function () {
        const c = this.charAt(this.p);
        return !!c && WORDCH.test(c) && c !== '(' && c !== ')';
    };
    Ed.prototype.backToIndent = function () {
        let x = this.b.lineStarts[this.b.lineOf(this.p)];
        while (x < this.text.length && (this.text[x] === ' ' || this.text[x] === '\t')) x++;
        this.p = x;
        return this;
    };
    Ed.prototype.skipChars = function (set) {
        while (this.p < this.text.length && set.indexOf(this.text[this.p]) >= 0) this.p++;
        return this;
    };
    Ed.prototype.skipWs = function () {
        while (this.p < this.text.length && /\s/.test(this.text[this.p])) this.p++;
        return this;
    };
    Ed.prototype.looksBack = function (str) {
        const at = this.p;
        if (at < str.length) return false;
        return this.text.slice(at - str.length, at) === str;
    };
    Ed.prototype.fwd = function (n) {
        n = n === undefined ? 1 : n;
        let guard = 0;
        while (n-- > 0) {
            const before = this.p;
            this.p = S.sexpEnd(this.text, this.tokens, this.p);
            if (this.p === before) {
                if (this.p >= this.text.length) throw new Error('scan-error');
                this.p++;
            }
            if (++guard > 10000) throw new Error('scan-error');
        }
        return this;
    };
    Ed.prototype.bwd = function (n) {
        n = n === undefined ? 1 : n;
        let guard = 0;
        while (n-- > 0) {
            const before = this.p;
            this.p = S.sexpStart(this.text, this.tokens, this.p);
            if (this.p === before) {
                if (this.p <= 0) throw new Error('scan-error');
                this.p--;
            }
            if (++guard > 10000) throw new Error('scan-error');
        }
        return this;
    };
    Ed.prototype.upList = function () {
        const open = this.b.parsePartial(0, this.p)[1];
        if (open === null) throw new Error('scan-error');
        this.p = open;
        return this;
    };
    Ed.prototype.downList = function () {
        if (this.charAt(this.p) !== '(' && this.charAt(this.p) !== '[') throw new Error('scan-error');
        this.p++;
        return this;
    };

    function tryFwd(E) { try { E.fwd(1); return true; } catch (e) { return false; } }
    function tryBwd(E) { try { E.bwd(1); return true; } catch (e) { return false; } }

    // 取得符号对应的 spec（对应 common-lisp-get-indentation 的可移植部分）
    function getMethod(name) {
        if (!name) return null;
        const m = SPECS_MOD.SPECS[name];
        return m === undefined ? null : m;
    }

    // ======================================================================
    // 具名处理函数注册表
    // ======================================================================
    const HANDLERS = {};

    function callNamed(name, path, state, indentPoint, sexpColumn, normalIndent, E) {
        const h = HANDLERS[name];
        if (!h) return normalIndent; // 尚未移植的处理函数：退回普通对齐
        return h(path, state, indentPoint, sexpColumn, normalIndent, E);
    }

    // ======================================================================
    // lisp-indent-259：spec 解释器
    // ======================================================================
    function lispIndent259(method, path, state, indentPoint, sexpColumn, normalIndent, E) {
        if (!Array.isArray(method)) return normalIndent;

        let p = path.slice(1);
        const containingFormStart = state.open;
        let n = path[0] - 1;
        let tail = false;
        let guard = 0;

        while (n !== null) {
            if (++guard > 500) return normalIndent;
            let tem = method[0];

            const okSpec =
                tem === null ||
                tem === '&lambda' ||
                (tem === '&body' && method.length === 1) ||
                (tem === '&rest' && method.length === 2) ||
                typeof tem === 'number' ||
                Array.isArray(tem) ||
                (isFn(tem) && method.length === 1);
            if (!okSpec) return normalIndent;

            if (tem === '&body') {
                return p.length === 0 ? sexpColumn + E.opt.bodyIndent : normalIndent;
            }
            if (tem === '&rest') {
                tail = n > 0;
                n = 0;
                method = method.slice(1);
                continue;
            }
            if (n > 0) {
                n = n - 1;
                method = method.slice(1);
                if (n < 0) return normalIndent;
                continue;
            }
            if (tem === null) {
                return Array.isArray(normalIndent) ? normalIndent : [normalIndent, containingFormStart];
            }
            if (tem === '&lambda') {
                // 注意：elisp 这里用 (common-lisp-looking-back ")") 判断"是否真是列表"，
                // 但那个判断依赖 Emacs 内部 point 的偶然位置（实测不可移植）。
                // 这里改为按语义判断：能走到 &lambda 就说明该位置是形参列表。
                if (lambdaListInitialValueFormP(E, indentPoint)) {
                    return Array.isArray(normalIndent) ? normalIndent : [normalIndent, containingFormStart];
                }
                if (p.length === 0) return [sexpColumn + 4, containingFormStart];
                return [lispIndentLambdaList(E, indentPoint, sexpColumn, containingFormStart), containingFormStart];
            }
            if (typeof tem === 'number') {
                return p.length === 0 ? [sexpColumn + tem, containingFormStart] : normalIndent;
            }
            if (isFn(tem)) {
                return callNamed(tem.fn, path, state, indentPoint, sexpColumn, normalIndent, E);
            }
            // 解构模式
            if (p.length > 0) {
                method = tem.slice(2);
                n = p[0];
                p = p.slice(1);
                tail = false;
                continue;
            }

            const wholep = tem[0] === '&whole';
            tem = tem[1];
            if (tail) {
                // elisp 1275-1285：&rest 之后还有一层解构，且行首是词字符时，
                // 说明这一行是名字而不是子表单，按 sexp 层级缩进。
                if (wholep && typeof tem === 'number') {
                    const save = E.p;
                    E.goto(indentPoint).backToIndent();
                    const isWord = /[A-Za-z0-9\u0080-\uffff]/.test(E.text[E.p] || '');
                    E.p = save;
                    if (isWord) return [sexpColumn + tem, containingFormStart];
                }
                return normalIndent;
            }

            if (tem === null || tem === undefined) return [normalIndent, containingFormStart];
            if (typeof tem === 'number') return [sexpColumn + tem, containingFormStart];
            return callNamed(tem.fn || String(tem), path, state, indentPoint, sexpColumn, normalIndent, E);
        }
        return normalIndent;
    }

    // ======================================================================
    // 形参列表
    // ======================================================================
    function lispIndentLambdaList(E, indentPoint, sexpColumn, containingFormStart) {
        if (!E.opt.lambdaListIndent) return sexpColumn + 1;
        return properlyIndentLambdaList(E, indentPoint, sexpColumn, containingFormStart);
    }

    function properlyIndentLambdaList(E, indentPoint, sexpColumn, containingFormStart) {
        const text = E.text;

        // 情况一：光标所在行以形参关键字开头
        E.goto(indentPoint).backToIndent();
        if (LL_KEYWORD.test(text.slice(E.p))) {
            if (E.opt.lambdaKeywordAlign) {
                E.goto(containingFormStart).downList();
                let keyIndent = null;
                let next = true;
                while (next && E.p < indentPoint) {
                    if (LL_KEYWORD.test(text.slice(E.p))) {
                        keyIndent = E.col();
                        next = false;
                    } else {
                        next = tryFwd(E);
                        if (next) { try { E.fwd(1); E.bwd(1); } catch (e) { /* ignore */ } }
                    }
                }
                return keyIndent !== null ? keyIndent : sexpColumn + 1;
            }
            return sexpColumn + 1;
        }

        // 情况二：对齐到上一个形参 / 关键字 / 形参列表开头
        E.goto(indentPoint);
        let indent = null;
        let next = true;
        while (next && E.p > containingFormStart) {
            next = tryBwd(E);
            const col = E.col();
            let pos = col;
            const save = E.p;
            try {
                E.fwd(1);
                E.skipChars(' \t');
                if (E.eolp()) pos = col + E.opt.lambdaParamIndent;
            } catch (e) { /* ignore */ }
            E.p = save;

            const here = text.slice(E.p);
            if (LL_SINGLE.test(here)) {
                indent = col;
                next = false;
            } else if (LL_KEYWORD.test(here)) {
                indent = E.opt.lambdaParamAlign
                    ? (indent !== null ? indent : pos)
                    : col + E.opt.lambdaParamIndent;
                next = false;
            } else {
                indent = col;
            }
        }
        return indent !== null ? indent : sexpColumn + 1;
    }

    function lambdaListInitialValueFormP(E, point) {
        const text = E.text;
        let state = 'x';
        E.goto(point).backToIndent();
        let limit = E.p;
        tryBwd(E);
        try { E.downList(); } catch (e) { /* ignore */ }
        let guard = 0;
        while (limit !== null && E.p < limit) {
            if (++guard > 500) break;
            const here = text.slice(E.p);
            if (/^&(key|optional|aux)\b/.test(here)) state = 'key';
            else if (LL_KEYWORD.test(here)) state = 'x';

            if (!tryFwd(E)) { limit = null; break; }
            try { E.fwd(1); E.bwd(1); } catch (e) { /* ignore */ }

            if (E.p > limit) {
                E.bwd(1);
                if (state === 'var') state = 'x';
                let ok = false;
                try {
                    E.downList();
                    if (E.p > limit) E.upList();
                    else if (state === 'key') state = 'var';
                    ok = true;
                } catch (e) { ok = false; }
                if (!ok) limit = null;
            } else if (state === 'var') {
                state = 'form';
            }
        }
        return state === 'form';
    }

    // ======================================================================
    // tagbody / do
    // ======================================================================
    HANDLERS.tagbody = function (path, state, indentPoint, sexpColumn, normalIndent, E) {
        if (path.length > 1) return normalIndent;
        E.goto(indentPoint).backToIndent();
        let col;
        if (E.atWord()) {
            col = sexpColumn + E.opt.tagIndent;
        } else if (typeof E.opt.tagBodyIndent === 'number') {
            col = sexpColumn + E.opt.tagBodyIndent;
        } else if (E.opt.tagBodyIndent === true) {
            try { E.bwd(1); col = E.col(); } catch (e) { col = sexpColumn + 1; }
        } else {
            col = sexpColumn + E.opt.bodyIndent;
        }
        return [col, state.open];
    };

    HANDLERS.do = function (path, state, indentPoint, sexpColumn, normalIndent, E) {
        if (path[0] >= 3) {
            const saved = E.opt.tagBodyIndent;
            E.opt.tagBodyIndent = E.opt.bodyIndent;
            const r = HANDLERS.tagbody(path, state, indentPoint, sexpColumn, normalIndent, E);
            E.opt.tagBodyIndent = saved;
            return r;
        }
        return lispIndent259(
            [['&whole', null, '&rest'], ['&whole', null, '&rest', 1]],
            path, state, indentPoint, sexpColumn, normalIndent, E
        );
    };

    // ======================================================================
    // LOOP（lisp-indent-loop 1416 + common-lisp-indent-loop-macro-1 1518
    //       + common-lisp-loop-part-indentation 1477 + common-lisp-loop-type 637）
    // ======================================================================
    const LOOP_BODY_KW = /^(#?:)?(do(ing)?|finally|initially)/i;
    const LOOP_PREFIX_KW = /^(#?:)?(and|else)/i;
    const LOOP_JOIN_KW = /^(#?:)?and/i;
    const LOOP_ELSE_KW = /^(#?:)?else/i;
    const LOOP_SYM_KW = /^(#?:)?\w/;
    const LOOP_INDENTED_KW = new RegExp(
        '^(#?:)?((up|down)?(from|to)|below|above|in(to)?|on|=|then|across|being|each|' +
        'the|of|using|(present-|external-)?symbols?|fixnum|float|t|nil|of-type)', 'i');
    const LOOP_INDENTING_KW = /^(#?:)?(when|unless|if)/i;
    const LOOP_PART_RE = /^((#?:)?\w+|[)]|\n)/;

    function parseStateStart(state) { return state.open; }
    function parseStatePrev(state) { return state.last; }

    // forward-line：Emacs 语义，落在目标行行首
    function forwardLine(E, n) {
        const line = E.lineOf(E.p) + n;
        if (line < 0) E.p = 0;
        else if (line >= E.b.lineStarts.length) E.p = E.text.length;
        else E.p = E.b.lineStarts[line];
        return E;
    }

    function eolPosOf(E, pos) {
        let x = pos;
        while (x < E.text.length && E.text[x] !== '\n') x++;
        return x;
    }

    function isWordCh(c) { return !!c && /[A-Za-z0-9\u0080-\uffff]/.test(c); }

    // forward-word
    function fwdWord(E) {
        while (E.p < E.text.length && !isWordCh(E.text[E.p]) && E.text[E.p] !== '\n') E.p++;
        while (E.p < E.text.length && isWordCh(E.text[E.p])) E.p++;
        return E;
    }

    // common-lisp-loop-advance-past-keyword-on-line 1636：返回列号或 null
    function advancePastKeywordOnLine(E) {
        fwdWord(E);
        while ((E.text[E.p] === ' ' || E.text[E.p] === '\t') && !E.eolp()) E.p++;
        if (E.eolp()) return null;
        return E.col();
    }

    // common-lisp-trailing-comment 671
    function trailingComment(E) {
        const save = E.p;
        try {
            if (!tryBwd(E)) { E.p = save; return null; }
            if (!tryFwd(E)) { E.p = save; return null; }
            const m = /^[ \t]*;/.exec(E.text.slice(E.p));
            if (!m) { E.p = save; return null; }
            E.p += m[0].length;
            const r = E.col() - 1;
            E.p = save;
            return r;
        } catch (e) {
            E.p = save;
            return null;
        }
    }

    // common-lisp-loop-type 637
    function loopType(E, loopStart) {
        let commentSplit = false;
        const save = E.p;
        try {
            E.goto(loopStart);
            const line = E.lineOf(loopStart);
            let maybeSplit = true;
            E.p = loopStart + 1;
            if (!tryFwd(E)) throw new Error('scan-error');
            const afterKeyword = E.p;
            const m = /^[ \t\n]*;/.exec(E.text.slice(E.p));
            if (m) {
                const semi = E.p + m[0].length - 1;
                if (E.lineOf(semi) === line) maybeSplit = false;
                else commentSplit = true;
            }
            E.p = afterKeyword;
            if (!tryFwd(E)) throw new Error('scan-error');
            if (!tryBwd(E)) throw new Error('scan-error');
            const isList = E.text[E.p] === '(';
            const noSplit = !maybeSplit || E.lineOf(E.p) === line;
            if (isList) return noSplit ? 'simple' : 'simple/split';
            return noSplit ? 'extended' : 'extended/split';
        } catch (e) {
            return commentSplit ? 'simple/split' : 'simple';
        } finally {
            if (E.p !== save) E.p = save;
        }
    }

    // common-lisp-loop-part-indentation 1477
    function loopPartIndentation(E, indentPoint, state, type) {
        const loopStart = parseStateStart(state);
        const save = E.p;
        try {
            E.goto(loopStart);
            let loopIndentation = E.col();
            if (type === 'extended/split') loopIndentation -= 4;

            E.goto(indentPoint).backToIndent();
            const here = E.text.slice(E.p);

            if (type === 'simple/split') return E.opt.simpleLoopIndent + loopIndentation;
            if (type === 'simple') return loopIndentation + 6;

            // 已经在 body 里
            if (!LOOP_PART_RE.test(here)) {
                const save2 = E.p;
                let indent = null;
                try {
                    while (tryBwd(E) && !LOOP_PART_RE.test(E.text.slice(E.p))) {
                        indent = E.col();
                    }
                } catch (e2) { /* ignore */ }
                const atBody = indent !== null && LOOP_BODY_KW.test(E.text.slice(E.p));
                E.p = save2;
                if (atBody) return [indent, loopStart];
            }

            if (E.opt.loopFormsLikeKeywords || here === '' || here[0] === ';' || LOOP_PART_RE.test(here)) {
                if (here[0] === ';') {
                    const p = trailingComment(E);
                    if (p !== null) loopIndentation = p;
                }
                return [loopIndentation + 6, loopStart];
            }
            return [loopIndentation + 9, loopStart];
        } finally {
            E.p = save;
        }
    }

    // common-lisp-indent-loop-macro-1 1518
    function loopMacro1(E, state, indentPoint) {
        const text = E.text;
        const save = E.p;
        try {
            E.goto(parseStateStart(state));
            const loopStartColumn = E.col();
            advancePastKeywordOnLine(E);

            if (E.eolp()) {
                forwardLine(E, 1);
                E.p = eolPosOf(E, E.p);
                if (indentPoint <= E.p) return E.opt.loopClausesIndent + loopStartColumn;
                E.backToIndent();
            }

            const loopMacroFirstClause = E.p;
            const previousExpressionStart = parseStatePrev(state);
            let defaultValue = E.col();
            let loopBodyP = false;
            let loopBodyIndentation = null;
            let indentedClauseIndentation = defaultValue + 2;

            E.goto(previousExpressionStart);

            if (LOOP_BODY_KW.test(text.slice(E.p))) {
                const keywordPosition = E.col();
                loopBodyP = true;
                if (advancePastKeywordOnLine(E) !== null) {
                    loopBodyIndentation = E.col();
                } else {
                    E.backToIndent();
                    if (E.col() !== keywordPosition) {
                        loopBodyIndentation = E.col() + 2;
                    } else {
                        loopBodyIndentation = E.opt.loopBodyIndent +
                            (E.opt.loopBodyRelative ? loopStartColumn : keywordPosition);
                    }
                }
            } else {
                E.backToIndent();
                if (E.p < loopMacroFirstClause) E.goto(loopMacroFirstClause);
                let exit = false;
                while (!exit && LOOP_PREFIX_KW.test(text.slice(E.p))) {
                    if (advancePastKeywordOnLine(E) === null) { exit = true; E.backToIndent(); }
                }

                if (E.text[E.p] === '(') {
                    loopBodyP = true;
                    loopBodyIndentation = E.col();
                } else if (LOOP_BODY_KW.test(text.slice(E.p))) {
                    loopBodyP = true;
                    advancePastKeywordOnLine(E);
                    loopBodyIndentation = E.col();
                } else {
                    loopBodyP = false;
                    if (LOOP_INDENTING_KW.test(text.slice(E.p)) || LOOP_PREFIX_KW.test(text.slice(E.p))) {
                        defaultValue = E.col() + 2;
                    }
                    indentedClauseIndentation = E.col() + 2;
                    E.goto(previousExpressionStart);
                    loopBodyIndentation = E.col();
                }
            }

            E.goto(indentPoint).backToIndent();
            const here = text.slice(E.p);

            if (here[0] === '(') return loopBodyIndentation;
            if (here === '' || here[0] === ';') {
                if (loopBodyP) return loopBodyIndentation;
                const tc = here[0] === ';' ? trailingComment(E) : null;
                return tc !== null ? tc : defaultValue;
            }
            if (LOOP_INDENTED_KW.test(here)) return indentedClauseIndentation;
            if (LOOP_JOIN_KW.test(here)) {
                let stolen = null;
                forwardLine(E, -1);
                while (stolen === null && E.p > loopMacroFirstClause) {
                    E.backToIndent();
                    if (E.col() < loopBodyIndentation && LOOP_SYM_KW.test(text.slice(E.p))) {
                        if (LOOP_ELSE_KW.test(text.slice(E.p))) advancePastKeywordOnLine(E);
                        stolen = E.col();
                    } else {
                        forwardLine(E, -1);
                    }
                }
                return stolen !== null ? stolen : defaultValue;
            }
            return defaultValue;
        } finally {
            E.p = save;
        }
    }

    HANDLERS.loop = function (path, state, indentPoint, sexpColumn, normalIndent, E) {
        if (path.length > 1) return normalIndent;
        const type = loopType(E, parseStateStart(state));
        if (E.opt.loopSubclauses && (type === 'extended' || type === 'extended/split')) {
            return [loopMacro1(E, state, indentPoint), parseStateStart(state)];
        }
        return loopPartIndentation(E, indentPoint, state, type);
    };

    // ======================================================================
    // defmethod（lisp-indent-defmethod 1382 + lisp-beginning-of-defmethod-qualifiers 1364）
    // ======================================================================
    const SYM_START = /[A-Za-z0-9\u0080-\uffff_\-+*\/<>=!?%&$.:@^~]/;

    function beginningOfDefmethodQualifiers(E) {
        for (let guard = 0; guard < 500; guard++) {
            const here = E.text.slice(E.p);
            if (/^\((defmethod|DEFMETHOD)/.test(here)) {
                E.p = E.p + 1;
                if (!tryFwd(E)) return null;
                if (!tryFwd(E)) return null;
                return 1;
            }
            if (/^\((:method|:METHOD)/.test(here)) {
                E.p = E.p + 1;
                if (!tryFwd(E)) return null;
                return 0;
            }
            try { E.upList(); } catch (e) { return null; }
        }
        return null;
    }

    HANDLERS.defmethod = function (path, state, indentPoint, sexpColumn, normalIndent, E) {
        const save = E.p;
        let nskip = 0;
        try {
            E.goto(state.open);
            const r = beginningOfDefmethodQualifiers(E);
            nskip = (r === null ? 0 : r);
            if (nskip > 0) {
                E.skipChars(' \t\n');
                let guard = 0;
                while (guard++ < 100 && SYM_START.test(E.text[E.p] || '')) {
                    nskip++;
                    E.fwd(1);
                    E.skipChars(' \t\n');
                }
            }
        } catch (e) {
            nskip = 0;
        }
        E.p = save;
        const method = nskip > 0
            ? new Array(nskip).fill(4).concat(['&lambda', '&body'])
            : SPECS_MOD.DEFUN_METHOD;
        return lispIndent259(method, path, state, indentPoint, sexpColumn, normalIndent, E);
    };

    // ======================================================================
    // lambda-hack（lisp-indent-function-lambda-hack 1398）
    // ======================================================================
    HANDLERS['lambda-hack'] = function (path, state, indentPoint, sexpColumn, normalIndent, E) {
        if (path.length > 1 || path[0] > 3) return normalIndent;
        const save = E.p;
        try {
            E.goto(state.open);
            E.upList();
            E.upList();
            E.p = E.p + 1;
            if (/^(lisp:)?function(\W|_)/i.test(E.text.slice(E.p))) {
                return E.opt.bodyIndent - 1 + E.col();
            }
            return sexpColumn + E.opt.bodyIndent;
        } catch (e) {
            return sexpColumn + E.opt.bodyIndent;
        } finally {
            E.p = save;
        }
    };

    // 以下处理函数尚未移植（下一步逐个补齐），先退回普通对齐
    ['defsetf', 'if*'].forEach(function (name) {
        HANDLERS[name] = function (path, state, indentPoint, sexpColumn, normalIndent) {
            return normalIndent;
        };
    });

    // ======================================================================
    // common-lisp-indent-function-1
    // ======================================================================
    function callMethod(method, path, state, indentPoint, sexpColumn, normalIndent, E) {
        if (isFn(method)) {
            return callNamed(method.fn, path, state, indentPoint, sexpColumn, normalIndent, E);
        }
        return lispIndent259(method, path, state, indentPoint, sexpColumn, normalIndent, E);
    }

    // 数出 indent-point 落在包含表单的第几个子元素上（0 = car）
    function childIndex(tokens, text, open, indentPoint) {
        let i = nextCode(tokens, tokenIndexAt(tokens, open + 1));
        let n = 0;
        let guard = 0;
        while (i < tokens.length) {
            if (++guard > 10000) break;
            const t = tokens[i];
            if (t.start >= indentPoint) break;
            const e = S.sexpEnd(text, tokens, t.start);
            if (e >= indentPoint) break;
            i = nextCode(tokens, tokenIndexAt(tokens, e));
            n++;
        }
        return n;
    }

    // 整数 spec 的"其余 body form"该缩到哪：
    // Emacs 实测分两种情况——
    //   第一个 body form 写在头部同一行：跟随普通对齐（normal-indent，即第一个参数的列）
    //   第一个 body form 另起一行（常规写法）：sexp-column + body-indent
    function firstBodyOnHeadLine(E, containingSexp, method) {
        const save = E.p;
        let onHead = true;
        try {
            const headLine = E.lineOf(containingSexp);
            // 结构：(head  d1 d2 ... dN  body1 body2 ...)，整数 spec 的 N = method
            E.goto(containingSexp + 1);
            E.skipWs();
            if (E.eolp()) throw new Error('scan-error');    // 连 head 都没有
            E.fwd(1);                                      // 跳过 head
            for (let i = 0; i < method; i++) {
                E.skipWs();
                if (E.eolp()) throw new Error('scan-error'); // distinguished 参数不齐
                E.fwd(1);
            }
            E.skipWs();
            if (E.eolp()) throw new Error('scan-error');      // 还没有 body form
            onHead = (E.lineOf(E.p) === headLine);
        } catch (e) { onHead = true; }
        E.p = save;
        return onHead;
    }

    function indentFunction1(E, indentPoint, state, normalIndent, sexpColumn) {
        const text = E.text;
        const tokens = E.tokens;

        // 拼接形式（,foo / ,@foo）：退回到第一个逗号
        if (E.looksBack(',@') || E.looksBack(',')) {
            const upto = E.p;
            let i = upto - 1;
            while (i >= 0) {
                const c = text[i];
                if (c !== ',' && c !== '@' && c !== "'") break;
                i--;
            }
            if (i + 1 <= upto) E.p = i + 1;
        }

        let depth = 0;
        let path = [];
        let calculated = null;
        let tentative = null;
        const containingFormStart = state.open;

        E.goto(containingFormStart);

        while (!calculated && depth < E.opt.backtrack) {
            const containingSexp = E.p;

            // 取 car：Emacs 里等价于跳过左括号后立刻看一个字符
            let full = null;
            let method = null;
            const firstCh = text[containingSexp + 1];
            const carIdx = nextCode(tokens, tokenIndexAt(tokens, containingSexp + 1));
            if (firstCh && !/[\s()\[\]"';]/.test(firstCh) &&
                carIdx < tokens.length && tokens[carIdx].start < indentPoint &&
                tokens[carIdx].type !== 'close' && tokens[carIdx].type !== 'open') {
                const carTok = tokens[carIdx];
                full = text.slice(carTok.start, carTok.end).toLowerCase();
                method = getMethod(full);
                if (method === null && /:[^:]+/.test(full)) {
                    // 去掉包前缀
                    const stripped = full.slice(full.indexOf(':') + 1);
                    const m2 = getMethod(stripped);
                    if (m2 !== null) { full = stripped; method = m2; }
                }
            }

            path = [childIndex(tokens, text, containingSexp, indentPoint)].concat(path);

            // def... / with- 前缀的启发式
            let tentativeDefun = false;
            if (method === null && full && path.length === 1) {
                if (/^def/.test(full) && !/^default/.test(full) &&
                    !/^definition/.test(full) && !/^definer/.test(full)) {
                    tentativeDefun = true;
                } else if (/^(with|without|do)-/.test(full)) {
                    method = ['&lambda', '&body'];
                }
            }

            // #+ / #- 的巧妙处理
            (function featureExpr() {
                const save = E.p;
                try {
                    E.goto(indentPoint);
                    tryBwd(E);
                    let indent = E.col();
                    let hit = FEATURE.test(text.slice(E.p));
                    if (!hit) {
                        const save2 = E.p;
                        if (tryBwd(E) && FEATURE.test(text.slice(E.p))) {
                            indent = E.col();
                            hit = true;
                            const line = E.lineOf(E.p);
                            for (; ;) {
                                const s3 = E.p;
                                if (!tryBwd(E) || !tryBwd(E)) { E.p = s3; break; }
                                if (E.lineOf(E.p) !== line || !FEATURE.test(text.slice(E.p))) { E.p = s3; break; }
                                indent = E.col();
                            }
                        } else {
                            E.p = save2;
                        }
                    }
                    if (hit) calculated = [indent, containingSexp];
                } catch (e) { /* ignore */ }
                E.p = save;
            })();

            const chBeforeOpen = text[containingSexp - 1];
            const chBeforeThat = text[containingSexp - 2];

            if ((chBeforeOpen === "'" || (chBeforeOpen === '`' && !E.opt.backquote)) && chBeforeThat !== '#') {
                // '( ... ) / `( ... )
                calculated = sexpColumn + 1;
            } else if (chBeforeOpen === '#') {
                // #( ... )
                calculated = sexpColumn + 1;
            } else if (method === null) {
                if (tentativeDefun) {
                    tentative = callMethod(SPECS_MOD.DEFUN_METHOD, path, state, indentPoint, sexpColumn, normalIndent, E);
                    normalIndent = tentative;
                } else if (E.opt.alignKeywords) {
                    // 关键字参数对齐
                    const save = E.p;
                    try {
                        E.goto(indentPoint).backToIndent();
                        if (text[E.p] === ':') {
                            let g = 0;
                            while (++g < 100 && tryBwdKeywordArg(E)) {
                                E.backToIndent();
                                if (text[E.p] === ':') {
                                    calculated = [E.col(), containingSexp];
                                    break;
                                }
                            }
                        }
                    } catch (e) { /* ignore */ }
                    E.p = save;
                }
            } else if (typeof method === 'number') {
                const car = path[0];
                if (path.length > 1) calculated = normalIndent;
                else if (car <= method) calculated = [sexpColumn + 4, containingSexp];
                else if (car === method + 1) calculated = sexpColumn + E.opt.bodyIndent;
                else calculated = firstBodyOnHeadLine(E, containingSexp, method)
                    ? normalIndent
                    : sexpColumn + E.opt.bodyIndent;
            } else {
                calculated = callMethod(method, path, state, indentPoint, sexpColumn, normalIndent, E);
            }

            E.goto(containingSexp);
            if (!calculated) {
                try {
                    E.upList();
                    depth = depth + 1;
                } catch (e) {
                    depth = E.opt.backtrack;
                }
            }
        }

        if (calculated) return calculated;
        if (tentative) return tentative;

        // ---------- 兜底 A / B / C ----------
        try {
            E.goto(indentPoint).backToIndent();
            const p1 = E.p;
            E.goto(containingFormStart).downList();
            const one = E.col();
            E.skipChars(' \t');
            if (E.eolp() || text[E.p] === ';') return [one, containingFormStart];

            E.fwd(2);
            E.bwd(1);
            if (E.p !== p1) return [E.col(), containingFormStart];

            E.bwd(1);
            E.fwd(1);
            const tmp = E.col() + 1;
            E.skipChars(' \t');
            if (text[E.p] === ';') return [tmp, containingFormStart];
        } catch (e) { /* ignore */ }
        return null;
    }

    // 向后跳过"关键字 + 值"这一对
    function tryBwdKeywordArg(E) {
        try { E.bwd(2); } catch (e) { return false; }
        if (!FEATURE.test(E.text.slice(E.p))) return true;
        // 前面还有 #+/#-，继续往前吃
        try { E.bwd(2); } catch (e) { return true; }
        if (FEATURE.test(E.text.slice(E.p))) return tryBwdKeywordArg(E);
        return true;
    }

    // ======================================================================
    // 单行缩进计算（对应 calculate-lisp-indent 的可用部分）
    // ======================================================================
    function insideString(buf, pos) {
        const tokens = buf.tokens;
        const i = tokenIndexAt(tokens, pos);
        for (let k = Math.max(0, i - 1); k <= i; k++) {
            const t = tokens[k];
            if (t && t.type === 'string' && t.start < pos && t.end > pos) return true;
        }
        return false;
    }

    // 普通函数调用时的对齐基准（经 Emacs 26.3 + SLIME 2.32 实测校准）：
    //   0) 若同层已有"整行起头"的兄弟表单（如 defpackage 的 (:use …)、case 的 clause），
    //      就跟它对齐 —— 这是 calculate-lisp-indent 里 goto last-sexp 那一支；
    //   1) 若左括号后紧跟的是子列表，或者第一个参数还没出现 → 左括号右侧一列；
    //   2) 否则 → 第二个元素（第一个参数）所在的列。
    function normalIndentAt(buf, indentPoint, state) {
        const open = state.open;
        if (open === null) return 0;
        const tokens = buf.tokens;
        const text = buf.text;

        // ---- 0) 同层已有整行起头的兄弟 ----
        const carIdx0 = nextCode(tokens, tokenIndexAt(tokens, open + 1));
        const carStart0 = (carIdx0 < tokens.length) ? tokens[carIdx0].start : null;
        const curLine = buf.lineOf(indentPoint);
        let lastOwnLine = null;
        let ti = carIdx0;
        let guard = 0;
        while (ti < tokens.length && ++guard < 10000) {
            const t = tokens[ti];
            if (t.start >= indentPoint) break;
            const lineStart = buf.lineStarts[buf.lineOf(t.start)];
            if (/^[ \t]*$/.test(text.slice(lineStart, t.start))) lastOwnLine = t.start;
            let e;
            try { e = S.sexpEnd(text, tokens, t.start); } catch (err) { break; }
            ti = nextCode(tokens, tokenIndexAt(tokens, e));
        }
        if (lastOwnLine !== null && lastOwnLine !== carStart0 &&
            buf.lineOf(lastOwnLine) < curLine) {
            return buf.columnOf(lastOwnLine);
        }

        // ---- 1) / 2) 第一个另起一行的子表单 ----
        const afterOpen = text[open + 1];
        if (afterOpen === '(' || afterOpen === '[') return buf.columnOf(open + 1);
        if (afterOpen === ' ' || afterOpen === '\t') return buf.columnOf(open + 1);

        const carIdx = nextCode(tokens, tokenIndexAt(tokens, open + 1));
        if (carIdx >= tokens.length || tokens[carIdx].start >= indentPoint) {
            return buf.columnOf(open + 1);
        }
        const carTok = tokens[carIdx];
        const carEnd = S.sexpEnd(text, tokens, carTok.start);
        const secondIdx = nextCode(tokens, tokenIndexAt(tokens, carEnd));
        if (secondIdx < tokens.length && tokens[secondIdx].start < indentPoint) {
            return buf.columnOf(tokens[secondIdx].start);
        }
        return buf.columnOf(open + 1);
    }

    // 返回：数字 | null（不动） | [列, 包含表单起点]
    function indentForLine(buf, lineIdx, opt) {
        const lineStart = buf.lineStarts[lineIdx];
        if (insideString(buf, lineStart)) return null;

        const st = buf.parsePartial(0, lineStart);
        if (st[0] === 0) return 0;

        const state = { depth: st[0], open: st[1], last: st[2] };
        const sexpColumn = buf.columnOf(state.open);
        const normalIndent = normalIndentAt(buf, lineStart, state);

        const E = new Ed(buf, state.open, opt);
        const r = indentFunction1(E, lineStart, state, normalIndent, sexpColumn);
        if (r === null || r === undefined) return normalIndent;
        return r;
    }

    // ======================================================================
    // 区域缩进（对应 lisp-indent-region 的按深度缓存）
    //
    // 注意：Emacs 是一边算一边改缓冲区，所以第 N 行看到的是"已经修好"的第 N-1 行。
    // 这一点很关键（例如 (list foo opt1 对齐 foo，而 foo 的列取决于上一行是否已修好），
    // 因此块内每行都基于当前文本重建缓冲区。
    //
    // 两个性能要点（原实现是 O(n^2)，大文件几十秒）：
    //   1) 每行的结构状态 [depth, open, last] 与缩进无关 —— 改行首空格不改括号结构，
    //      所以整份文件一次扫完即可，不必每行都 parsePartial(0, start)。
    //   2) 缓冲区按顶层表单切块重建。块通常只有几行到几十行，
    //      不再是"每改一行就重建整份文件"。
    // ======================================================================

    // 复刻 syntax.js 的 parsePartial 语义，但一次走完全文，
    // 返回每一行行首处的结构状态 [depth, open, lastSexpStart]
    function lineStates(buf) {
        const tokens = buf.tokens;
        const lineStarts = buf.lineStarts;
        const count = lineStarts.length;
        const states = new Array(count);
        const stack = [];
        let lastSexpStart = null;
        let ti = 0;

        // 和 parsePartial 里的 nextCodeToken 一致：文件开头的注释不算一个 sexp
        while (ti < tokens.length &&
            (tokens[ti].type === 'comment' || tokens[ti].type === 'blockcomment')) {
            ti++;
        }

        for (let ln = 0; ln < count; ln++) {
            const limit = lineStarts[ln];
            while (ti < tokens.length && tokens[ti].start < limit) {
                const t = tokens[ti];
                ti++;
                if (t.type === 'prefix') continue;
                if (t.type === 'open') { stack.push(t.start); continue; }
                if (t.type === 'close') {
                    if (stack.length > 0) lastSexpStart = stack.pop();
                    continue;
                }
                // atom / string / char / comment 都照 parsePartial 记
                lastSexpStart = t.start;
            }
            states[ln] = [
                stack.length,
                stack.length > 0 ? stack[stack.length - 1] : null,
                lastSexpStart
            ];
        }
        return states;
    }

    // 行首是否落在跨行的字符串 / 块注释内部。
    // 这种行绝对不能当切块边界，否则一个 token 会被劈成两半，块内词法就变了。
    function protectedLines(buf) {
        const lineStarts = buf.lineStarts;
        const flags = new Array(lineStarts.length);
        for (let i = 0; i < flags.length; i++) flags[i] = false;

        for (let i = 0; i < buf.tokens.length; i++) {
            const t = buf.tokens[i];
            if (t.type !== 'string' && t.type !== 'blockcomment') continue;
            if (t.end <= t.start) continue;
            const firstLine = buf.lineOf(t.start);
            const lastLine = buf.lineOf(Math.max(t.start, t.end - 1));
            for (let ln = firstLine + 1; ln <= lastLine && ln < flags.length; ln++) {
                if (lineStarts[ln] < t.end) flags[ln] = true;
            }
        }
        return flags;
    }

    function indentRegion(text, optIn) {
        const opt = makeOpts(optIn);
        const src = text.replace(/\r\n/g, '\n');
        const lines = src.split('\n');
        const stack = [];   // stack[depth] = 该深度上记住的缩进值

        const whole = S.makeBuffer(src);
        const states = lineStates(whole);
        const guarded = protectedLines(whole);

        // 切块：每个 depth 为 0（且不在跨行 token 里）的行开启一个新块
        const bounds = [0];
        for (let i = 1; i < lines.length; i++) {
            if (states[i][0] === 0 && !guarded[i]) bounds.push(i);
        }
        bounds.push(lines.length);

        for (let b = 0; b + 1 < bounds.length; b++) {
            const from = bounds[b];
            const to = bounds[b + 1];
            if (to <= from) continue;

            const chunk = lines.slice(from, to);
            let buf = S.makeBuffer(chunk.join('\n'));
            let dirty = false;

            for (let k = 0; k < chunk.length; k++) {
                if (dirty) { buf = S.makeBuffer(chunk.join('\n')); dirty = false; }
                const raw = chunk[k];
                const blank = raw.trim() === '';
                const comment3 = /^\s*;;;/.test(raw);

                // 空行一律不动。
                // 回车（handleEnterKey）算出的缩进就落在这种空行上，若在这里 trim，
                // 用户"回车 → 立刻格式化"时会看到刚生成的缩进被抹掉，两个功能对不上。
                // Emacs 的 indent-region 同样不碰空行，这里是同一取舍。
                if (blank) continue;
                if (comment3 || insideString(buf, buf.lineStarts[k])) {
                    chunk[k] = raw.replace(/\s+$/, '');
                    continue;
                }

                // 结构状态用全文预算好的那份，块内不必重新 parsePartial(0, ...)
                const depth = states[from + k][0];
                while (stack.length > depth + 1) stack.pop();
                while (stack.length < depth + 1) stack.push(null);

                let indent = null;
                if (stack[depth] !== null) {
                    indent = stack[depth];
                } else {
                    const r = indentForLine(buf, k, opt);
                    if (r !== null) {
                        if (Array.isArray(r)) indent = r[0];
                        else { indent = r; stack[depth] = r; }
                    }
                }

                const body = raw.replace(/^\s+/, '').replace(/\s+$/, '');
                const next = indent === null ? body : ' '.repeat(Math.max(0, indent)) + body;
                if (next !== raw) { chunk[k] = next; dirty = true; }
            }

            for (let k = 0; k < chunk.length; k++) lines[from + k] = chunk[k];
        }

        return lines.join('\n');
    }

    function indentColumn(text, pos, optIn) {
        const opt = makeOpts(optIn);
        const buf = S.makeBuffer(text);
        const line = buf.lineOf(pos);
        const r = indentForLine(buf, line, opt);
        if (r === null) return null;
        return Array.isArray(r) ? r[0] : r;
    }

    return {
        DEFAULTS: DEFAULTS,
        makeOpts: makeOpts,
        indentRegion: indentRegion,
        indentForLine: indentForLine,
        indentColumn: indentColumn,
        lispIndent259: lispIndent259,
        HANDLERS: HANDLERS
    };
});