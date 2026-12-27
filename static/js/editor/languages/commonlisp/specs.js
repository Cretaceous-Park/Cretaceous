/* ==========================================================================
   Common Lisp 缩进规格表（specs.js）
   --------------------------------------------------------------------------
   本文件是 SLIME 的衍生作品，来源与许可见下：
     SLIME — Copyright (C) the SLIME contributors
     Licensed GPL-2.0-or-later — https://github.com/slime/slime
   Cretaceous 整体以 GPL-3.0-or-later 发布（仓库根 LICENSE），本文件沿用同一许可。

   This file is derived from SLIME and is distributed under the same terms.
   数据来自 SLIME 2.32 contrib/slime-cl-indent.el 的
   `common-lisp-init-standard-indentation'（1726-1813 行）。

   spec 的表示法：
     数字             → 直接缩进 N 列
     '&body' '&lambda' '&rest' → 关键字
     null             → Emacs 的 nil（"我没有特殊意见"）
     数组             → 列表型 spec 或解构模式，如 ['&whole', 2, '&rest', 1]
     {fn:'xxx'}       → 交给具名处理函数（对应 elisp 里的符号）
     {as:'yyy'}       → 间接引用（对应 (as yyy)，加载时解析成 yyy 的 spec）

   注意：这里只有数据，没有任何算法。新增语言的规则表照这个格式写即可。
   ========================================================================== */
(function (global, factory) {
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    global.CretaceousSpecs = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    const DEFUN_METHOD = [4, '&lambda', '&body'];

    const TABLE = {
        'block': 1,
        'case': [4, '&rest', ['&whole', 2, '&rest', 1]],
        'ccase': { as: 'case' },
        'ecase': { as: 'case' },
        'typecase': { as: 'case' },
        'etypecase': { as: 'case' },
        'ctypecase': { as: 'case' },
        'catch': 1,
        'cond': ['&rest', ['&whole', 2, '&rest', null]],
        ':constructor': [4, '&lambda'],
        'defvar': [4, 2, 2],
        'defclass': [6, ['&whole', 4, '&rest', 1], ['&whole', 2, '&rest', 1], ['&whole', 2, '&rest', 1]],
        'defconstant': { as: 'defvar' },
        'defcustom': [4, 2, 2, 2],
        'define-compiler-macro': { as: 'defun' },
        'defparameter': { as: 'defvar' },
        'defconst': { as: 'defcustom' },
        'define-condition': { as: 'defclass' },
        'define-modify-macro': [4, '&lambda', '&body'],
        'defsetf': { fn: 'defsetf' },
        'defun': [4, '&lambda', '&body'],
        'defgeneric': [4, '&lambda', '&body'],
        'define-setf-method': { as: 'defun' },
        'define-setf-expander': { as: 'defun' },
        'defmacro': { as: 'defun' },
        'defsubst': { as: 'defun' },
        'deftype': { as: 'defun' },
        'defmethod': { fn: 'defmethod' },
        'defpackage': [4, 2],
        'defstruct': [['&whole', 4, '&rest', ['&whole', 2, '&rest', 1]], '&rest', ['&whole', 2, '&rest', 1]],
        'destructuring-bind': ['&lambda', 4, '&body'],
        'do': { fn: 'do' },
        'do*': { as: 'do' },
        'dolist': [['&whole', 4, 2, 1], '&body'],
        'dotimes': { as: 'dolist' },
        'eval-when': 1,
        'flet': [['&whole', 4, '&rest', ['&whole', 1, 4, '&lambda', '&body']], '&body'],
        'labels': { as: 'flet' },
        'macrolet': { as: 'flet' },
        'generic-flet': { as: 'flet' },
        'generic-labels': { as: 'flet' },
        'handler-case': [4, '&rest', ['&whole', 2, 2, 4, '&body']],
        'restart-case': { as: 'handler-case' },
        'if': ['&rest', null],
        'if*': { fn: 'if*' },
        'lambda': ['&lambda', '&rest', { fn: 'lambda-hack' }],
        'let': [['&whole', 4, '&rest', ['&whole', 1, 1, 2]], '&body'],
        'let*': { as: 'let' },
        'compiler-let': { as: 'let' },
        'handler-bind': { as: 'let' },
        'restart-bind': { as: 'let' },
        'locally': 1,
        'loop': { fn: 'loop' },
        ':method': { fn: 'defmethod' },
        'multiple-value-bind': [['&whole', 6, '&rest', 1], 4, '&body'],
        'multiple-value-call': [4, '&body'],
        'multiple-value-prog1': 1,
        'multiple-value-setq': [4, 2],
        'multiple-value-setf': { as: 'multiple-value-setq' },
        'named-lambda': [4, '&lambda', '&rest', { fn: 'lambda-hack' }],
        'pprint-logical-block': [4, 2],
        'print-unreadable-object': [['&whole', 4, 1, '&rest', 1], '&body'],
        'prog': ['&lambda', '&rest', { fn: 'tagbody' }],
        'prog*': { as: 'prog' },
        'prog1': 1,
        'prog2': 2,
        'progn': 0,
        'progv': [4, 4, '&body'],
        'return': 0,
        'return-from': [null, '&body'],
        'symbol-macrolet': { as: 'let' },
        'tagbody': { fn: 'tagbody' },
        'throw': 1,
        'unless': 1,
        'unwind-protect': [5, '&body'],
        'when': 1,
        'with-accessors': { as: 'multiple-value-bind' },
        'with-compilation-unit': [['&whole', 4, '&rest', 1], '&body'],
        'with-condition-restarts': { as: 'multiple-value-bind' },
        'with-output-to-string': [4, 2],
        'with-slots': { as: 'multiple-value-bind' },
        'with-standard-io-syntax': [2]
    };

    // ---------- 第三方库扩展（不属于 SLIME 的 CL 标准表） ----------
    // CFFI 的结构体 / 枚举定义与 defstruct 同构：
    //   (defcstruct point
    //     (x :int)
    //     (y :int))
    // 不登记的话会落到引擎的 "def 前缀" 启发式、按 defun 处理，结果是
    // 首行字段缩进 4、其余缩进 2，看起来就是错位的。Emacs 里这一条要
    // 用户自己 (put 'defcstruct 'common-lisp-indent-function 'defstruct)，
    // 这里内建，省掉这一步配置。
    ['defcstruct', 'defcunion', 'defcbitfield', 'defcbytestruct', 'defcenum']
        .forEach(function (name) { TABLE[name] = { as: 'defstruct' }; });

    // 解析 (as xxx) 间接引用，解析不到就保留 {as} 形式（引擎会报警告）
    function resolve(table) {
        const out = {};
        const keys = Object.keys(table);
        keys.forEach(function (k) { out[k] = table[k]; });

        function deref(name, seen) {
            const v = out[name];
            if (v == null) return null;
            if (typeof v === 'object' && !Array.isArray(v) && v.as) {
                if (seen.indexOf(name) >= 0) return null; // 循环引用
                seen.push(name);
                return deref(v.as, seen);
            }
            return v;
        }

        keys.forEach(function (k) {
            const v = out[k];
            if (v && typeof v === 'object' && !Array.isArray(v) && v.as) {
                const r = deref(v.as, [k]);
                if (r != null) out[k] = r;
            }
        });
        return out;
    }

    const SPECS = resolve(TABLE);

    return {
        SPECS: SPECS,
        TABLE: TABLE,
        DEFUN_METHOD: DEFUN_METHOD
    };
});