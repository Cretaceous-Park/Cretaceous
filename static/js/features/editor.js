/* ==========================================================================
 * Cretaceous — 编辑器配置 / 格式化 / 补全 / 错误行
 *
 * 本文件是普通脚本，没有 IIFE，
 * 与 app-state.js / app-utils.js / features/*.js 共享同一个全局作用域：
 * 全局变量和函数在其它文件里可以直接用，不需要 import。
 * ========================================================================== */

/* 编辑器相关 */
function formatCurrentCode() {
    if (!codeEditor) return;

    const rule = getCurrentFormatRule();
    const mod = getActiveEditorModule();
    if (!rule || !mod || !mod.format) {
        setStatus(tr('status.noFormatter'), true);
        return;
    }

    const text = codeEditor.getValue();
    const formatted = mod.format(text, rule);

    if (formatted === text) {
        setStatus(tr('status.alreadyFormatted'));
        return;
    }

    // 用 replaceRange 整文档替换：操作进入撤销历史栈，可撤销/重做
    codeEditor.operation(() => {
        const lastLine = codeEditor.lastLine();
        const lastCh = codeEditor.getLine(lastLine).length;
        codeEditor.replaceRange(
            formatted,
            { line: 0, ch: 0 },
            { line: lastLine, ch: lastCh }
        );
    });
    setStatus(tr('status.formatted'));
}

// 扩展名 → 语言
function languageForPath(path) {
    if (!path) return null;
    const dot = path.lastIndexOf('.');
    if (dot < 0) return null;
    return extensionToLanguage[path.slice(dot).toLowerCase()] || null;
}

// 无扩展名的临时缓冲区：跟随当前活动 REPL 的语言；只有一种语言时直接用它
function fallbackLanguage() {
    const fromSession = replLanguageMap[activeReplId];
    if (fromSession) return fromSession;
    const langs = Object.keys(languageProfiles);
    return langs.length === 1 ? langs[0] : null;
}

// 当前标签生效的语言 profile（未知文件类型返回 null）
function getActiveProfile() {
    if (!activeTab) return null;

    // 有路径的文件：语言只由扩展名决定，认不出来就是纯文本
    if (activeTab.path) {
        return activeTab.language ? (languageProfiles[activeTab.language] || null) : null;
    }

    // 无路径的临时缓冲区：跟随当前 REPL 的语言，或唯一的语言
    const lang = fallbackLanguage();
    return lang ? (languageProfiles[lang] || null) : null;
}

// 当前标签的格式化规则；没有语言 profile 时返回 null
function getCurrentFormatRule() {
    const formatting = getActiveProfile()?.editor?.formatting;
    if (!formatting) return null;
    return { ...DEFAULT_FORMAT_RULE, ...formatting };
}

// 当前标签对应的语言插件
function getActiveEditorModule() {
    const name = getActiveProfile()?.editor?.module;
    if (!name || typeof EditorRegistry === 'undefined') return null;
    return EditorRegistry.get(name);
}

// 把当前标签的语言配置应用到编辑器
function applyEditorProfile() {
    if (!codeEditor) return;

    const editorCfg = getActiveProfile()?.editor || {};
    const mod = getActiveEditorModule();

    codeEditor.setOption('mode', (mod && mod.createMode) ? mod.createMode() : null);
    codeEditor.setOption('tabSize', editorCfg.tab_size || 2);
    codeEditor.setOption('indentUnit', editorCfg.indent_unit || 2);
    codeEditor.setOption('indentWithTabs', editorCfg.use_spaces === false);
}

/* 代码补全 */
function rebuildAutoCompleteCache() {
    const seen = new Set();
    autoCompleteSymbols = [];

    // 1. 加入所有已勾选包的符号（从内存缓存读取，不依赖DOM展开）
    const missing = [];
    selectedPackages.forEach(pkg => {
        const symbols = packageSymbolCache[pkg];
        if (!symbols) {
            missing.push(pkg);
            return;
        }
        symbols.forEach(sym => {
            // 缓存里存的是符号对象，兼容一下纯字符串的老数据
            const name = (sym && sym.name) ? sym.name : sym;
            if (!name) return;
            const key = String(name).toLowerCase();
            if (!seen.has(key)) {
                seen.add(key);
                autoCompleteSymbols.push(name);
            }
        });
    });

    // 2. 加入所有包名（用于包名补全）
    document.querySelectorAll('.env-package-name').forEach(el => {
        const name = el.textContent.trim();
        if (!name) return;
        const key = name.toLowerCase();
        if (!seen.has(key)) {
            seen.add(key);
            autoCompleteSymbols.push(name);
        }
    });

    // 3. 勾选过但还没有符号缓存的包：交给串行队列去拉，到货后会自动重建。
    //    必须排队：后端同步查询通道不能并发，一次只能有一个请求在路上。
    requestPackageSymbols(missing);
}

function lispAutoComplete(cm) {
    const cursor = cm.getCursor();
    const line = cm.getLine(cursor.line);
    const ch = cursor.ch;

    // 向前匹配标识符
    let start = ch;
    while (start > 0 && /[a-zA-Z0-9\-+*=<>?/:%&$#]/.test(line.charAt(start - 1))) {
        start--;
    }
    const prefix = line.slice(start, ch);
    if (prefix.length < 1) return null;

    // 判断前缀的大小写模式
    const isAllLower = /^[a-z0-9\-+*=<>?/:%&$#]+$/.test(prefix);
    const isAllUpper = /^[A-Z0-9\-+*=<>?/:%&$#]+$/.test(prefix);

    // 过滤匹配（不区分大小写）
    const prefixLower = prefix.toLowerCase();
    const matches = autoCompleteSymbols.filter(s =>
        s.toLowerCase().startsWith(prefixLower)
    ).slice(0, 20);

    if (matches.length === 0) return null;

    // 根据前缀模式转换补全文本的大小写
    const list = matches.map(text => {
        let result = text;
        if (isAllLower) {
            result = text.toLowerCase();
        } else if (isAllUpper) {
            result = text.toUpperCase();
        }
        return { text: result };
    });

    return {
        list: list,
        from: CodeMirror.Pos(cursor.line, start),
        to: CodeMirror.Pos(cursor.line, ch)
    };
}

/* 错误行标记（整段顶层表单范围） */
/* 高亮"钉"在行号上：编辑代码时不跟文本移动；按标签各自保存，切换标签后恢复；
   下次提交执行时清除。 */

// 只清除视觉标记，不动 errorLineRange 和标签记录
function clearErrorLineMarker() {
    if (!codeEditor) return;
    for (const h of errorLineMarkers) {
        try {
            codeEditor.removeLineClass(h, 'background', 'error-line');
        } catch (e) {
            // 文档被 setValue 整体替换后句柄可能已失效，忽略
        }
    }
    errorLineMarkers = [];
}

// 把标记画到 [from, to] 这段行上（1 起，含两端），scroll 为 true 时滚到范围上沿
function paintErrorRange(from, to, scroll) {
    clearErrorLineMarker();
    if (!codeEditor || !from || from <= 0) return;

    const last = codeEditor.lastLine();
    let a = from - 1;
    let b = (to && to >= from ? to : from) - 1;
    if (a < 0) a = 0;
    if (b > last) b = last;
    if (a > last || b < a) return;

    for (let i = a; i <= b; i++) {
        try {
            errorLineMarkers.push(codeEditor.addLineClass(i, 'background', 'error-line'));
        } catch (e) {
            console.error('Failed to paint error line:', e);
            break;
        }
    }

    if (scroll) {
        codeEditor.scrollIntoView({ line: Math.max(0, a - 3), ch: 0 }, 100);
    }
}

// 设置错误范围：同时记到当前标签，供切换标签后恢复
function setErrorRange(from, to) {
    errorLineRange = {
        from: from > 0 ? from : 0,
        to: (to && to >= from) ? to : (from > 0 ? from : 0)
    };
    if (activeTab) activeTab.errorRange = { ...errorLineRange };
    paintErrorRange(errorLineRange.from, errorLineRange.to, true);
    if (codeEditor) codeEditor.refresh();
}

// 清除错误标记：视觉 + 状态 + 标签记录
function clearErrorLine() {
    errorLineRange = { from: 0, to: 0 };
    if (activeTab) activeTab.errorRange = { from: 0, to: 0 };
    clearErrorLineMarker();
}

// 按标签记录重画（不滚动，避免切标签时视口乱跳）
function restoreErrorLineForTab(tab) {
    const r = tab && tab.errorRange ? tab.errorRange : null;
    // errorLine 是上一版单行状态的兼容字段
    const from = (r && r.from) || (tab && tab.errorLine) || 0;
    const to = (r && r.to) || from;
    errorLineRange = { from, to };
    paintErrorRange(from, to, false);
}

