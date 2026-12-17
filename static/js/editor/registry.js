/* 编辑器语言插件注册表
   核心代码只认模块名，不认识任何具体语言的语法。
   插件接口（register 的第二个参数）：
     createMode():                string          注册（如需）并返回给 CodeMirror 用的 mode 名
     format(code, rule):          string          整文档格式化，纯函数
     indentAfterNewline(cm, rule): number         回车后应插入的缩进列数
*/
(function (global) {
    'use strict';

    const modules = {};
    const order = [];

    const EditorRegistry = {
        register: function (name, mod) {
            if (!name || !mod) return;
            mod.name = name;
            if (!modules[name]) order.push(name);
            modules[name] = mod;
        },

        get: function (name) {
            return name ? (modules[name] || null) : null;
        },

        list: function () {
            return order.map(n => modules[n]);
        }
    };

    global.EditorRegistry = EditorRegistry;
})(window);
