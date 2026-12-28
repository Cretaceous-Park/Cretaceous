/* Common Lisp 编辑器插件：语法模式（彩虹括号）、格式化、回车缩进
   所有 Lisp 特有知识集中在这里，app.js 不再出现任何 Lisp 细节。 */
(function (global) {
    'use strict';

    // 与 editor-theme.css 里的 .cm-rainbow-bracket-0 ~ 4 对应
    const BRACKET_COLORS = 5;

    let rainbowModeName = null;

    // ===== 语法模式：在 commonlisp 基础模式上叠加彩虹括号 =====
    //
    // 关键点：**先让基础模式出 token，只有 token 类型是 "bracket" 才染色**。
    // 之前是反过来——先 peek 字符判断括号、再交给基础模式，于是：
    //   * 字符串里的 "("、注释里的 (、字符字面量 #\( 全被当成结构括号计数，
    //     一次双引号就能把后面的颜色整体带偏；
    //   * 基础模式拿不到括号，state.lastType 永远不是 "open"，
    //     紧跟左括号的特殊形式（if / let / defun…）也因此染不上关键字色。
    // 现在括号的判定完全交给基础模式，字符串/注释/字符字面量天然被排除。
    // 另外 Common Lisp 的结构括号只有圆括号，方括号/花括号不参与深度计数。
    function createMode() {
        if (rainbowModeName) return rainbowModeName;

        const modeName = 'commonlisp-rainbow';
        CodeMirror.defineMode(modeName, function (config) {
            const baseMode = CodeMirror.getMode(config, 'commonlisp');

            return {
                startState: function () {
                    return {
                        base: CodeMirror.startState(baseMode),
                        depth: 0                 // 括号嵌套深度，跨行保持
                    };
                },
                copyState: function (state) {
                    return {
                        base: CodeMirror.copyState(baseMode, state.base),
                        depth: state.depth
                    };
                },
                token: function (stream, state) {
                    const style = baseMode.token(stream, state.base);

                    // 只有基础模式认定为代码态括号时才继续；string / comment /
                    // string-2（#\( 这类字符字面量）一律原样返回
                    if (style !== 'bracket') return style;

                    const text = stream.current();
                    if (text.length !== 1) return style;

                    if (text === '(') {
                        const idx = state.depth % BRACKET_COLORS;
                        state.depth++;
                        return 'bracket rainbow-bracket-' + idx;
                    }
                    if (text === ')') {
                        state.depth = Math.max(0, state.depth - 1);
                        return 'bracket rainbow-bracket-' + (state.depth % BRACKET_COLORS);
                    }
                    return style;                // ] 之类不参与计数，保持基础样式
                },
                indent: baseMode.indent,
                electricChars: baseMode.electricChars,
                lineComment: baseMode.lineComment,
                blockCommentStart: baseMode.blockCommentStart,
                blockCommentEnd: baseMode.blockCommentEnd,
                innerMode: function (state) {
                    return { state: state.base, mode: baseMode };
                }
            };
        });

        rainbowModeName = modeName;
        return rainbowModeName;
    }

    // ===== 格式化：整篇重新缩进（引擎：commonlisp/indent.js） =====
    function format(code, rule) {
        const Ind = global.CretaceousIndent;
        if (!Ind) return code;
        return Ind.indentRegion(code, engineOptions(rule));
    }

    // ===== 回车后的缩进列数（与格式化同一个引擎，保证两处结果一致） =====
    function indentAfterNewline(cm, rule) {
        const Ind = global.CretaceousIndent;
        if (!Ind) return 0;

        const pos = cm.indexFromPos(cm.getCursor());
        const text = cm.getValue();
        // 模拟"换行已经插入"之后的缓冲区：新行是空的，光标在行首
        const after = text.slice(0, pos) + '\n' + text.slice(pos);
        const col = Ind.indentColumn(after, pos + 1, engineOptions(rule));
        return col === null ? 0 : Math.max(0, col);
    }

    // ===== TAB：把当前行的缩进重排到引擎认为的列（Emacs 里 TAB 的行为） =====
    // 只替换行首那段空白，光标在行内其它位置时不会被打乱。
    // 返回 false 表示"这行没什么可对齐的"，交给调用方做普通的加缩进。
    function indentLine(cm, rule) {
        const Ind = global.CretaceousIndent;
        if (!Ind) return false;

        const cur = cm.getCursor();
        const text = cm.getLine(cur.line);
        if (text === null || text === undefined) return false;
        // 空行没有结构可依，交给 indentMore，保留"按 Tab 往前进"的手感
        if (text.trim() === '') return false;

        const pos = cm.indexFromPos({ line: cur.line, ch: 0 });
        const col = Ind.indentColumn(cm.getValue(), pos, engineOptions(rule));
        if (col === null || col < 0) return false;

        const oldIndent = (text.match(/^\s*/) || [''])[0];
        const nextIndent = ' '.repeat(Math.max(0, col));
        // 已经对齐：吃掉这次 Tab，不做任何改动（否则会越按越深）
        if (nextIndent === oldIndent) return true;

        cm.replaceRange(
            nextIndent,
            CodeMirror.Pos(cur.line, 0),
            CodeMirror.Pos(cur.line, oldIndent.length)
        );
        return true;
    }

    // yaml 里的 formatting 规则 → 缩进引擎选项（只映射一一对应的项；
    // default_indent / call_arg_indent / align_close_paren 在新引擎里没有对应概念）
    function engineOptions(rule) {
        const o = {};
        if (rule && typeof rule.body_indent === 'number') o.bodyIndent = rule.body_indent;
        return o;
    }

    global.EditorRegistry.register('commonlisp', {
        createMode: createMode,
        format: format,
        indentAfterNewline: indentAfterNewline,
        indentLine: indentLine
    });
})(window);
