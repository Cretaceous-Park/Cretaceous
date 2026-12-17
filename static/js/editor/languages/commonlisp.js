/* Common Lisp 编辑器插件：语法模式（彩虹括号）、格式化、回车缩进
   所有 Lisp 特有知识集中在这里，app.js 不再出现任何 Lisp 细节。 */
(function (global) {
    'use strict';

    const BRACKET_COLORS = [
        '#00ffff',  // 0层：青色
        '#8be9fd',  // 1层：浅蓝
        '#bd93f9',  // 2层：紫色
        '#ff79c6',  // 3层：粉紫
        '#ffb86c'   // 4层：橙色
    ];

    let rainbowModeName = null;

    // ===== 语法模式：在 commonlisp 基础模式上叠加彩虹括号 =====
    function createMode() {
        if (rainbowModeName) return rainbowModeName;

        const modeName = 'commonlisp-rainbow';
        CodeMirror.defineMode(modeName, function (config) {
            const baseMode = CodeMirror.getMode(config, 'commonlisp');

            return {
                startState: function () {
                    return {
                        base: CodeMirror.startState(baseMode),
                        depth: 0 // 括号嵌套深度，跨行保持
                    };
                },
                token: function (stream, state) {
                    const ch = stream.peek(); // 先看当前字符，不消费

                    if (ch === '(' || ch === '[' || ch === '{') {
                        stream.next();
                        const idx = state.depth % BRACKET_COLORS.length;
                        state.depth++;
                        return 'bracket rainbow-bracket-' + idx;
                    }
                    if (ch === ')' || ch === ']' || ch === '}') {
                        stream.next();
                        state.depth = Math.max(0, state.depth - 1);
                        const idx = state.depth % BRACKET_COLORS.length;
                        return 'bracket rainbow-bracket-' + idx;
                    }

                    return baseMode.token(stream, state.base);
                },
                indent: baseMode.indent,
                electricChars: baseMode.electricChars,
                lineComment: baseMode.lineComment,
                blockCommentStart: baseMode.blockCommentStart,
                blockCommentEnd: baseMode.blockCommentEnd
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
        indentAfterNewline: indentAfterNewline
    });
})(window);
