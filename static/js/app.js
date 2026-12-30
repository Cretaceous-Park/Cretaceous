/* ==========================================================================
 * Cretaceous — 入口：事件绑定 / 初始化 / 命令注册
 *
 * 本文件是普通脚本，没有 IIFE，
 * 与 app-state.js / app-utils.js / features/*.js 共享同一个全局作用域：
 * 全局变量和函数在其它文件里可以直接用，不需要 import。
 * ========================================================================== */

/* ========== 事件 ========== */
/* 面板折叠与分栏拖拽 */
toggleLeftBtn.onclick = () => {
    leftSidebar.classList.toggle('collapsed');
    toggleLeftBtn.classList.toggle('active');
};

toggleRightBtn.onclick = () => {
    rightSidebar.classList.toggle('collapsed');
    toggleRightBtn.classList.toggle('active');
};

splitter.addEventListener('mousedown', (e) => {
    isDragging = true;
    startY = e.clientY;
    startEditorFlex = parseFloat(getComputedStyle(editorPanel).flexGrow);
    startReplFlex = parseFloat(getComputedStyle(replPanel).flexGrow);
    document.body.style.userSelect = 'none';
    e.preventDefault();
});

document.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    const deltaY = e.clientY - startY;
    const centerHeight = centerArea.clientHeight;
    const deltaRatio = deltaY / centerHeight;
    const newEditorFlex = Math.max(0.5, Math.min(5, startEditorFlex + deltaRatio));
    const newReplFlex = Math.max(0.5, Math.min(5, startReplFlex - deltaRatio));
    editorPanel.style.flex = newEditorFlex.toString();
    replPanel.style.flex = newReplFlex.toString();
});

document.addEventListener('mouseup', () => {
    if (isDragging) {
        isDragging = false;
        document.body.style.userSelect = '';
    }
});

/* 菜单栏 */
menuItems.forEach(item => {
    const menu = item.querySelector('.dropdown-menu');
    if (!menu) return;
    item.addEventListener('click', (e) => {
        e.stopPropagation();
        menuItems.forEach(other => {
            if (other !== item) other.classList.remove('open');
        });
        item.classList.toggle('open');
    });
});

document.addEventListener('click', () => {
    menuItems.forEach(item => item.classList.remove('open'));
});

// 禁用原生右键菜单，为后续自定义右键菜单做准备
document.addEventListener('contextmenu', (e) => e.preventDefault());

// 点击页面任意位置关闭右键菜单
document.addEventListener('click', hideContextMenu);
document.addEventListener('mousedown', (e) => {
    if (!contextMenuEl.contains(e.target)) hideContextMenu();
});

// 文件树空白处右键菜单
fileTreeEl.addEventListener('contextmenu', (e) => {
    if (e.target !== fileTreeEl && !e.target.closest('.file-tree')) return;
    const items = [
        { label: tr('create.titleFile'), action: createFile },
        { label: tr('create.titleFolder'), action: createFolder },
        { divider: true },
        {
            label: tr('cmd.edit.paste'), action: () => {
                window.pywebview.api.paste_file(currentDir).then(res => {
                    if (res.success) loadDirectory(currentDir); else setStatus(tr('status.pasteFailed', { msg: res.message }), true);
                });
            }
        },
        { divider: true },
        {
            label: tr('cmd.file.setWorkspace'), action: () => {
                window.pywebview.api.set_workspace_from_file(currentDir).then(res => {
                    if (res.success) {
                        setStatus(tr('status.workspace', { path: res.workspace }));
                        workspacePath = res.workspace;
                        updateWorkspaceDisplay(res.workspace);
                        loadDirectory(res.workspace);
                    } else {
                        setStatus(tr('status.failed', { msg: res.message }), true);
                    }
                });
            }
        },
        { divider: true },
        { label: tr('common.refresh'), action: () => loadDirectory(currentDir) }
    ];
    showContextMenu(e, items);
});

/* 确认弹窗 */
document.getElementById('confirm-modal-cancel').onclick = closeConfirmModal;
document.getElementById('confirm-modal-ok').onclick = () => {
    if (confirmCallback) confirmCallback();
    closeConfirmModal();
};

/* 初始化（等待 PyWebView API 就绪） */
window.addEventListener('pywebviewready', async function () {
    // 先读用户设置，再建编辑器，避免"先按默认渲染再跳一下"
    if (window.Cretaceous && window.Cretaceous.Settings) {
        await window.Cretaceous.Settings.load();
    }

    // 界面语言：首屏已按系统语言套过一次，用户手动指定过语言时在这里纠偏
    if (window.Cretaceous && window.Cretaceous.i18n && window.Cretaceous.Settings) {
        window.Cretaceous.i18n.setLanguage(
            window.Cretaceous.Settings.get('ui.language', 'auto'));
    }

    // 状态栏初始文案跟着语言走（HTML 里写死的是英文）
    setStatus(tr('status.noSession'));

    /* ---------- 函数 ---------- */
    function runCode() {
        clearErrorLine();
        execContext = null; // 来自 REPL 输入框，不是编辑器里的代码，不标记

        const input = document.getElementById('repl-input');
        const code = input.value.trim();
        if (!code) return;
        appendReplOutput(activeReplId, '>> ' + code);
        input.value = '';
        window.pywebview.api.execute_code(code).then(res => {
            if (!res.success) {
                appendReplOutput(activeReplId, res.message, true);
            }
        });
        // 执行完成后延迟刷新环境
        setTimeout(() => loadEnvPackages(), 300);
    }

    function sendInput() {
        const input = document.getElementById('repl-input');
        const text = input.value;
        if (!text) return;
        window.pywebview.api.send_input(text + '\n');
        appendOutput('<< ' + text);
        input.value = '';
    }

    function loadFileToEditor() {
        showFileSelectDialog(tr('fileSelect.titleOpen'), 'file', (filePath) => openFileFromPath(filePath));
    }

    function runFile() {
        clearErrorLine();

        // 整缓冲区提交，代码第 1 行就是编辑器第 1 行
        execContext = { replId: activeReplId, tab: activeTab, startLine: 1 };

        const code = codeEditor.getValue();
        if (!code.trim()) {
            return;
        }
        appendReplOutput(activeReplId, `>> ; Run file: ${activeTab ? activeTab.name : 'untitled'}`);
        window.pywebview.api.execute_code(code).then(res => {
            if (!res.success) {
                appendReplOutput(activeReplId, res.message, true);
            }
        });
        // 执行完成后延迟刷新环境
        setTimeout(() => loadEnvPackages(), 300);
    }

    function runSelection() {
        clearErrorLine();

        const sel = codeEditor.getSelection();
        const code = sel || codeEditor.getValue();
        if (!code.trim()) {
            return;
        }
        // 有选区时，提交代码的第 1 行对应选区起始行；没选区就退回整缓冲区
        execContext = {
            replId: activeReplId,
            tab: activeTab,
            startLine: sel ? codeEditor.getCursor('from').line + 1 : 1
        };

        appendReplOutput(activeReplId, '>> ; Run selection');
        window.pywebview.api.execute_code(code).then(res => {
            if (!res.success) {
                appendReplOutput(activeReplId, res.message, true);
            }
        });
        // 执行完成后延迟刷新环境
        setTimeout(() => loadEnvPackages(), 300);
    }

    function saveCurrentFile() {
        if (!activeTab) return;
        if (!activeTab.path) {
            saveFileAs();
            return;
        }
        // 文件已经在磁盘上被删掉了：直接写回去等于无声复活一个文件，
        // 而父目录也没了的话根本写不进去。统一改走另存为。
        if (activeTab.deleted) {
            saveFileAs();
            return;
        }
        // 同步最新内容
        activeTab.content = codeEditor.getValue();
        window.pywebview.api.save_file(activeTab.path, activeTab.content).then(res => {
            if (res.success) {
                activeTab.dirty = false;
                renderTabs();
                setStatus(tr('status.saved', { path: activeTab.path }));
            } else {
                setStatus(tr('status.saveFailed', { msg: res.message }), true);
            }
        });
    }

    function saveFileAs() {
        const defaultName = activeTab && activeTab.name !== 'untitled' ? activeTab.name : 'untitled.lisp';
        showFileSelectDialog(tr('fileSelect.titleSaveAs'), 'save', (fullPath) => {
            activeTab.path = fullPath;
            activeTab.name = fullPath.split(/[\\/]/).pop();
            activeTab.deleted = false;      // 另存到了新位置，不再是"已删除"
            activeTab.language = languageForPath(fullPath);
            applyEditorProfile();
            saveCurrentFile();
        }, defaultName);
    }

    /* ---------- 事件 ---------- */
    // 解释器列表（后续迁移到选择入口）
    window.pywebview.api.get_available_interpreters().then(list => {
        console.log('Detected interpreters:', list);
        // 缓存解释器信息，方便后续按名称查能力
        list.forEach(item => {
            const fullName = `${item.language}_${item.interpreter}`;
            availableInterpretersMap[fullName] = item;
            replLanguageMap[fullName] = item.language;
        });
        // 初始无会话，默认隐藏 ASDF 面板
        const asdfSection = document.getElementById('asdf-section');
        if (asdfSection) asdfSection.style.display = 'none';

        // 一个解释器都没有：启动时就把"去哪装"说清楚，别留个空 REPL 让人猜
        if (!list.length) {
            setTimeout(showReplSelectDialog, 400);
        }
    });

    // 语言级编辑器配置（来自 rules/lib/*.yaml）
    window.pywebview.api.get_language_profiles().then(res => {
        if (!res || !res.success) return;
        languageProfiles = res.profiles || {};

        extensionToLanguage = {};
        for (const lang in languageProfiles) {
            const exts = languageProfiles[lang].supported_extensions || [];
            for (const ext of exts) {
                extensionToLanguage[String(ext).toLowerCase()] = lang;
            }
        }

        // profile 是异步拿到的，加载完给当前标签补设一次
        applyEditorProfile();
    });

    window.onReplResult = function (sessionId, text) {
        appendReplOutput(sessionId, text.trim());
    };

    window.onDebugEvent = function (sessionId, dataStr) {
        try {
            const data = typeof dataStr === 'string' ? JSON.parse(dataStr) : dataStr;
            showDebugModal(sessionId, data);
        } catch (e) {
            console.error('Debug event parse failed:', e);
        }
    };

    document.getElementById('debug-close-btn').onclick = closeDebugModal;

    // REPL 事件绑定
    document.getElementById('run-btn').onclick = runCode;

    document.getElementById('repl-input').addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey) {
            e.preventDefault();
            runCode();
        }
        if (e.key === 'Enter' && e.ctrlKey) {
            e.preventDefault();
            sendInput();
        }
    });

    document.getElementById('new-repl-btn').onclick = showReplSelectDialog;
    document.getElementById('repl-select-cancel').onclick = closeReplSelectDialog;

    document.getElementById('clear-btn').onclick = () => {
        if (!activeReplId) {
            return;
        }
        replSessions[activeReplId].output = '';
        document.getElementById('repl-output').innerHTML = '';
    };

    document.getElementById('copy-btn').onclick = () => {
        if (!activeReplId) return;
        const fullText = document.getElementById('repl-output').innerText.trim();
        if (!fullText) return;
        // 写入剪贴板用前端原生API，无权限提示，稳定不崩溃
        navigator.clipboard.writeText(fullText).then(() => {
            const btn = document.getElementById('copy-btn');
            const original = btn.textContent;
            btn.textContent = tr('repl.copied');
            setTimeout(() => btn.textContent = original, 1000);
        }).catch(err => console.error('Copy failed:', err));
    };


    document.getElementById('interrupt-btn').onclick = () => {
        window.pywebview.api.interrupt_repl().then(res => {
            if (res.success) appendOutput(res.result.trim());
        });
    };

    document.getElementById('restart-btn').onclick = () => {
        setStatus(tr('status.replRestarting'));
        window.pywebview.api.restart_repl().then(res => {
            if (res.success) {
                setStatus(tr('status.sessionReady'));
                appendOutput(';; REPL restarted\n');
                document.getElementById('repl-input').disabled = false;
                document.getElementById('run-btn').disabled = false;
                document.getElementById('repl-copy-btn').disabled = false;
                document.getElementById('repl-paste-btn').disabled = false;
                loadEnvPackages();
            } else {
                setStatus(tr('status.restartFailed', { msg: res.message }), true);
            }
        });
    };

    replInput.addEventListener('keyup', () => {
        replCopyBtn.disabled = replInput.selectionStart === replInput.selectionEnd;
    });
    replInput.addEventListener('mouseup', () => {
        replCopyBtn.disabled = replInput.selectionStart === replInput.selectionEnd;
    });

    replCopyBtn.onclick = () => {
        const text = replInput.value.substring(replInput.selectionStart, replInput.selectionEnd);
        if (text) window.pywebview.api.set_clipboard_text(text);
    };
    replPasteBtn.onclick = () => {
        window.pywebview.api.get_clipboard_text().then(res => {
            if (!res.success) return;
            const text = res.text;
            const start = replInput.selectionStart;
            const end = replInput.selectionEnd;
            replInput.value = replInput.value.substring(0, start) + text + replInput.value.substring(end);
            replInput.selectionStart = replInput.selectionEnd = start + text.length;
            replInput.focus();
        });
    };

    // 文件操作绑定
    document.getElementById('open-folder-btn').onclick = () => {
        showFileSelectDialog(tr('fileSelect.titleWorkspace'), 'folder', (folderPath) => {
            window.pywebview.api.set_workspace_from_file(folderPath).then(res => {
                if (res.success) {
                    setStatus(tr('status.workspace', { path: res.workspace }));
                    workspacePath = res.workspace;
                    updateWorkspaceDisplay(res.workspace);
                    loadDirectory(res.workspace); // 改为直接传路径，不再用 null
                }
            });
        });
    };

    document.getElementById('open-file-btn').onclick = loadFileToEditor;
    // 工具栏保存按钮
    document.getElementById('save-btn').onclick = saveCurrentFile;
    document.getElementById('save-as-btn').onclick = saveFileAs;

    // 工具栏新建标签
    document.getElementById('new-editor-tab-btn').onclick = createNewEditorTab;
    document.getElementById('new-repl-toolbar-btn').onclick = showReplSelectDialog;


    document.getElementById('run-file-btn').onclick = runFile;
    document.getElementById('run-selection-btn').onclick = runSelection;

    document.getElementById('file-up-btn').onclick = () => {
        if (currentDir === DRIVES_VIEW) return; // 已在盘符层，禁止再向上
        if (isWindowsRoot(currentDir)) {
            loadDriveTree();
        } else {
            loadDirectory(getParentDir(currentDir));
        }
    };
    document.getElementById('file-refresh-btn').onclick = () => loadDirectory(currentDir);

    // 回到工作区根：在深层目录里翻久了总得有个一键回去的地方
    const fileRootBtn = document.getElementById('file-root-btn');
    if (fileRootBtn) {
        fileRootBtn.onclick = () => {
            if (workspacePath) loadDirectory(workspacePath);
            else loadDirectory(null);
        };
    }

    document.getElementById('new-file-btn').onclick = createFile;
    document.getElementById('new-folder-btn').onclick = createFolder;

    // 选择弹窗按钮
    document.getElementById('file-select-up').onclick = () => {
        if (fileSelectCurrentDir === DRIVES_VIEW) return; // 已在盘符层
        if (isWindowsRoot(fileSelectCurrentDir)) {
            // 到达盘符根目录，切换到盘符选择列表
            loadDriveSelectList();
        } else {
            loadFileSelectList(getParentDir(fileSelectCurrentDir));
        }
    };
    document.getElementById('file-select-refresh').onclick = () => loadFileSelectList(fileSelectCurrentDir);
    document.getElementById('file-select-cancel').onclick = closeFileSelectDialog;
    document.getElementById('file-select-ok').onclick = () => {
        if (fileSelectMode === 'save') {
            // 保存模式：当前目录 + 输入的文件名
            const name = document.getElementById('file-save-name-input').value.trim();
            if (!name || !fileSelectCurrentDir) return;
            const sep = fileSelectCurrentDir.includes('\\') ? '\\' : '/';
            const fullPath = fileSelectCurrentDir.endsWith(sep) ? fileSelectCurrentDir + name : fileSelectCurrentDir + sep + name;
            if (fileSelectCallback) {
                fileSelectCallback(fullPath);
                closeFileSelectDialog();
            }
            return;
        }
        if (fileSelectMode === 'folder' && !fileSelectSelectedPath) {
            fileSelectSelectedPath = fileSelectCurrentDir;
        }
        if (fileSelectSelectedPath && fileSelectCallback) {
            fileSelectCallback(fileSelectSelectedPath);
            closeFileSelectDialog();
        }
    };

    document.getElementById('create-modal-cancel').onclick = closeCreateModal;
    document.getElementById('create-modal-ok').onclick = () => {
        const name = document.getElementById('create-modal-input').value.trim();
        if (name && modalCallback) modalCallback(name);
        closeCreateModal();
    };
    document.getElementById('create-modal-input').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') document.getElementById('create-modal-ok').click();
        if (e.key === 'Escape') closeCreateModal();
    });

    // 环境浏览器
    document.getElementById('env-refresh-btn').onclick = loadEnvPackages;
    document.getElementById('env-search').addEventListener('input', loadEnvPackages);
    document.getElementById('symbol-info-close').onclick = closeSymbolInfo;

    // ASDF 面板
    document.getElementById('asdf-refresh-btn').onclick = loadAsdfSystems;
    document.getElementById('asdf-load-btn').onclick = () => {
        const name = document.getElementById('asdf-input').value.trim();
        loadAsdfSystem(name);
    };
    // 输入框实时过滤系统列表
    document.getElementById('asdf-input').addEventListener('input', () => {
        renderAsdfSystems();
    });

    document.getElementById('asdf-load-file-btn').onclick = () => {
        showFileSelectDialog(tr('fileSelect.titleAsd'), 'file', (filePath) => {
            setStatus(tr('status.asdFileLoading'));
            window.pywebview.api.asdf_load_asd_file(filePath).then(res => {
                if (res.success) {
                    setStatus(tr('status.asdFileLoaded'));
                    loadAsdfSystems();
                    loadEnvPackages();
                } else {
                    setStatus(tr('status.loadFailed', { msg: res.message }), true);
                }
            });
        });
    };

    /* ---------- 初始化 ---------- */
    const initial = { path: null, name: 'untitled', content: '', dirty: false, language: null };
    openTabs.push(initial);
    activeTab = initial;
    renderTabs();

    // REPL 初始空状态
    renderReplTabs();
    const outputEl = document.getElementById('repl-output');
    outputEl.innerHTML = '<div style="color: var(--text-muted);">' + tr('repl.idle') + '</div>';

    // 先获取工作区绝对路径，供文件浏览器与选择弹窗做目录导航
    window.pywebview.api.get_workspace().then(ws => {
        if (ws.success) {
            workspacePath = ws.workspace;
            updateWorkspaceDisplay(ws.workspace);
        }
        loadDirectory(workspacePath);
    });

    // 启动后加载环境浏览器（有活动会话时）
    if (activeReplId) {
        loadEnvPackages();
    }

    // ===== 初始化 CodeMirror 编辑器 =====
    // 用户设置（读不到时 get 会回落到内置默认值）
    const SET = (window.Cretaceous && window.Cretaceous.Settings) || null;
    const tabSize = SET ? SET.get('editor.tabSize', 2) : 2;

    codeEditor = CodeMirror.fromTextArea(editorEl, {
        theme: 'particle-glow',
        lineNumbers: SET ? SET.get('editor.lineNumbers', true) : true,
        lineWrapping: SET ? SET.get('editor.wordWrap', true) : true,
        matchBrackets: false,
        // 只配对 Lisp 真正成对的符号：圆括号和双引号。
        // addon 默认表里还有单引号，而 Lisp 的 ' 是 quote 前缀，
        // 一旦配对，输入 'foo 会变成 ''foo，反而打断简写语法。
        autoCloseBrackets: {
            pairs: '()""',
            triples: '',
            explode: '()'
        },
        tabSize: tabSize,
        indentUnit: tabSize,
        indentWithTabs: false,
        electricChars: true,
        styleActiveLine: true
    });

    // 括号配对高亮：自实现，替代官方 matchbrackets（见 js/editor/brackets.js）
    if (window.CretaceousBrackets) window.CretaceousBrackets.attach(codeEditor);

    // 查找/替换对话框的文案（search addon 用 cm.phrase() 取词，这里给译文）
    applyEditorPhrases();
    if (window.Cretaceous && window.Cretaceous.i18n && window.Cretaceous.i18n.onChange) {
        window.Cretaceous.i18n.onChange(function () {
            applyEditorPhrases();
            syncStatusBar();
        });
    }

    // 启动后没有打开任何文件 → 显示欢迎页
    if (window.Cretaceous && window.Cretaceous.Pages) window.Cretaceous.Pages.syncWelcome();

    // 字号（CSS 变量）与侧栏展开状态一并应用
    if (SET) SET.apply();

    // 恢复上次的会话（标签页 + 工作区）；恢复完才允许写盘，避免用空状态覆盖快照
    if (window.Cretaceous && window.Cretaceous.Session) {
        await window.Cretaceous.Session.restore();
        window.Cretaceous.Session.arm();
    }

    codeEditor.on('change', () => {
        // 载入标签内容的过程不算用户修改
        if (suppressDirtyMark) return;
        // 内容和标签缓存完全一致时，不标记脏（切换标签/打开文件场景）
        if (activeTab && codeEditor.getValue() === activeTab.content) {
            return;
        }
        markDirty();
    });

    // 编辑代码时错误高亮钉在原行号上，不随文本移动
    codeEditor.on('change', () => {
        if (errorLineRange.from > 0) {
            paintErrorRange(errorLineRange.from, errorLineRange.to, false);
        }
    });

    // 失去焦点时同步内容到当前标签
    codeEditor.on('blur', () => {
        if (activeTab) {
            activeTab.content = codeEditor.getValue();
        }
    });

    // 光标移动 / 选区变化 → 状态栏的行列与字符数
    codeEditor.on('cursorActivity', () => {
        syncStatusBar();
    });

    // 编辑器右键菜单
    codeEditor.on('contextmenu', (cm, e) => {
        const hasSelection = codeEditor.somethingSelected();
        const items = [
            { label: tr('cmd.edit.undo'), action: () => codeEditor.undo() },
            { label: tr('cmd.edit.redo'), action: () => codeEditor.redo() },
            { divider: true },
            {
                label: tr('cmd.edit.cut'), disabled: !hasSelection, action: () => {
                    const selected = codeEditor.getSelection();
                    window.pywebview.api.set_clipboard_text(selected);
                    codeEditor.replaceSelection('');
                }
            },
            {
                label: tr('cmd.edit.copy'), disabled: !hasSelection, action: () => {
                    window.pywebview.api.set_clipboard_text(codeEditor.getSelection());
                }
            },
            {
                label: tr('cmd.edit.paste'), action: () => {
                    window.pywebview.api.get_clipboard_text().then(res => {
                        if (!res.success) return;
                        codeEditor.replaceSelection(res.text);
                    });
                }
            },
            { divider: true },
            { label: tr('cmd.edit.selectAll'), action: () => codeEditor.execCommand('selectAll') },
            { divider: true },
            { label: tr('cmd.edit.find'), action: () => codeEditor.execCommand('findPersistent') },
            { label: tr('cmd.edit.replace'), action: () => codeEditor.execCommand('replace') },
            { divider: true },
            { label: tr('cmd.edit.format'), action: formatCurrentCode },
            {
                label: tr('ctx.revealInTree'),
                disabled: !activeTab || !activeTab.path,
                action: () => { if (activeTab && activeTab.path) revealInTree(activeTab.path); }
            },
            { divider: true },
            {
                label: tr('ctx.loadAsdActive'),
                action: () => {
                    if (!activeTab?.path) {
                        setStatus(tr('status.noFileSaved'), true);
                        return;
                    }
                    setStatus(tr('status.asdLoading', { name: activeTab.name }));
                    window.pywebview.api.asdf_load_asd_file(activeTab.path).then(res => {
                        if (res.success) {
                            setStatus(tr('status.asdLoaded', { name: activeTab.name }));
                            loadAsdfSystems();
                            loadEnvPackages();
                        } else {
                            setStatus(tr('status.loadFailed', { msg: res.message }), true);
                        }
                    });
                }
            }
        ];
        showContextMenu(e, items);
    });

    // ===== 按键绑定：补全 + 缩进 + 回车自动缩进 =====
    // 具体逻辑在 app-utils.js 的 handleTabKey / handleEnterKey 里，
    // 这样脱离整个界面也能单独验证。
    codeEditor.setOption('extraKeys', {
        Tab: function (cm) {
            handleTabKey(cm);
            return true;
        },
        'Shift-Tab': function (cm) {
            cm.execCommand('indentLess');
            return true;
        },
        Enter: function (cm) {
            handleEnterKey(cm);
            return true;
        }
    });

    // ===== 输入防抖触发补全 =====
    codeEditor.on('change', function (cm, change) {
        if (change.origin !== '+input') return;
        if (SET && SET.get('editor.autoComplete', true) === false) return;
        clearTimeout(hintTimer);
        hintTimer = setTimeout(() => {
            // 兜底：缓存为空时尝试重建一次
            if (autoCompleteSymbols.length === 0) {
                rebuildAutoCompleteCache();
            }
            // 这里不能因为"扁平列表为空"就提前返回：:keyword 和 pkg:sym 查的是
            // packageSymbolCache，跟勾选了哪些包无关（一个包都没勾也应该能用）。
            CodeMirror.showHint(cm, lispAutoComplete, {
                completeSingle: false,
                alignWithWord: true,
                closeOnUnfocus: true
            });
        }, 150);
    });

    // 补全关闭时清空引用
    codeEditor.on('endCompletion', () => {
        hintWidget = null;
    });

    // 布局稳定后双重刷新，确保高度撑满
    setTimeout(() => {
        codeEditor.refresh();
        // 窗口大小变化时自动刷新高度
        window.addEventListener('resize', () => codeEditor.refresh());
    }, 50);


    /* ===== 命令注册：菜单与快捷键共用同一份定义 ===== */
    (function registerCommands() {
        const C = window.Cretaceous && window.Cretaceous.Commands;
        if (!C) {
            console.warn('[app] 命令层未加载，菜单和快捷键不可用');
            return;
        }

        // 选工作区文件夹（原菜单内联逻辑，抽出来复用）
        function openWorkspaceDialog() {
            showFileSelectDialog(tr('fileSelect.titleWorkspace'), 'folder', function (folderPath) {
                window.pywebview.api.set_workspace_from_file(folderPath).then(function (res) {
                    if (res.success) {
                        setStatus(tr('status.workspace', { path: res.workspace }));
                        workspacePath = res.workspace;
                        updateWorkspaceDisplay(res.workspace);
                        loadDirectory(res.workspace);
                    } else {
                        setStatus(tr('status.failed', { msg: res.message }), true);
                    }
                });
            });
        }

        // 按路径直接设置工作区（欢迎页 Recent 的文件夹用）
        window.Cretaceous.setWorkspaceByPath = function (folderPath) {
            window.pywebview.api.set_workspace_from_file(folderPath).then(function (res) {
                if (res.success) {
                    setStatus(tr('status.workspace', { path: res.workspace }));
                    workspacePath = res.workspace;
                    updateWorkspaceDisplay(res.workspace);
                    loadDirectory(res.workspace);
                    if (window.Cretaceous.Pages) window.Cretaceous.Pages.renderRecent();
                } else {
                    setStatus(tr('status.failed', { msg: res.message }), true);
                }
            });
        };

        // 把当前文件所在目录设为工作区
        function setWorkspaceFromActiveFile() {
            if (!activeTab || !activeTab.path) {
                setStatus(tr('status.noFileOpened'), true);
                return;
            }
            window.pywebview.api.set_workspace_from_file(activeTab.path).then(function (res) {
                if (res.success) {
                    setStatus(tr('status.workspace', { path: res.workspace }));
                    workspacePath = res.workspace;
                    updateWorkspaceDisplay(res.workspace);
                    loadDirectory(res.workspace);
                } else {
                    setStatus(tr('status.failed', { msg: res.message }), true);
                }
            });
        }

        function clickIfPresent(id) {
            const el = document.getElementById(id);
            if (el) el.click();
        }

        C.registerAll([
            /* ---- 文件 ---- */
            { id: 'file.new', label: 'New File', keys: 'Ctrl+N', run: createFile },
            { id: 'file.newTab', label: 'New Editor Tab', keys: 'Ctrl+T', run: createNewEditorTab },
            { id: 'file.newFolder', label: 'New Folder', run: createFolder },
            { id: 'file.open', label: 'Open File', keys: 'Ctrl+O', run: loadFileToEditor },
            { id: 'file.openFolder', label: 'Open Folder', keys: 'Ctrl+Shift+O', run: openWorkspaceDialog },
            {
                id: 'file.quickOpen', label: 'Quick Open File', keys: 'Ctrl+P',
                when: function () { return !(window.Cretaceous.QuickOpen && window.Cretaceous.QuickOpen.isOpen()); },
                run: function () {
                    const QO = window.Cretaceous.QuickOpen;
                    if (!QO) { setStatus(tr('status.quickOpenNotLoaded'), true); return; }
                    QO.showFiles({
                        onPick: openFileFromPath,
                        isOpen: function (path) { return !!findTab(path); },
                        onClose: function () { if (codeEditor) codeEditor.focus(); }
                    });
                }
            },
            { id: 'file.save', label: 'Save', keys: 'Ctrl+S', run: saveCurrentFile },
            { id: 'file.saveAs', label: 'Save As', keys: 'Ctrl+Shift+S', run: saveFileAs },
            {
                id: 'file.closeTab', label: 'Close Tab', keys: 'Ctrl+W',
                when: function () { return !!activeTab; },
                run: function () { if (activeTab) closeTab(activeTab); }
            },
            { id: 'file.setWorkspace', label: 'Set as Workspace', run: setWorkspaceFromActiveFile },
            {
                id: 'file.revealInTree', label: 'Reveal in File Explorer',
                when: function () { return !!(activeTab && activeTab.path); },
                run: function () {
                    if (activeTab && activeTab.path) revealInTree(activeTab.path);
                    else setStatus(tr('status.noFileSaved'), true);
                }
            },
            { id: 'file.exit', label: 'Exit', run: function () { window.close(); } },
            { id: 'settings.open', label: 'Settings', keys: 'Ctrl+,', run: function () { SET.openDialog(); } },

            /* ---- 帮助 ---- */
            { id: 'help.welcome', label: 'Welcome Page', run: function () { window.Cretaceous.Pages.showWelcome(); } },
            { id: 'help.shortcuts', label: 'Keyboard Shortcuts', keys: 'F1', run: function () { window.Cretaceous.Pages.openShortcuts(); } },
            { id: 'help.homepage', label: 'Project Homepage', run: function () { window.Cretaceous.Pages.openHomepage(); } },
            { id: 'help.about', label: 'About', run: function () { window.Cretaceous.Pages.openAbout(); } },

            /* ---- 编辑 ----
             * bind:false：只在菜单里显示快捷键，不抢按键。
             * Ctrl+Z / Ctrl+C / Ctrl+V 必须留给 CodeMirror 和系统原生处理，
             * 否则 REPL 输入框里按 Ctrl+Z 会误操作代码编辑器。 */
            { id: 'edit.undo', label: 'Undo', keys: 'Ctrl+Z', bind: false, scope: 'editor', run: function () { codeEditor.undo(); } },
            { id: 'edit.redo', label: 'Redo', keys: 'Ctrl+Y', bind: false, scope: 'editor', run: function () { codeEditor.redo(); } },
            { id: 'edit.cut', label: 'Cut', keys: 'Ctrl+X', bind: false, scope: 'editor', run: function () { codeEditor.execCommand('cut'); } },
            { id: 'edit.copy', label: 'Copy', keys: 'Ctrl+C', bind: false, scope: 'editor', run: function () { codeEditor.execCommand('copy'); } },
            { id: 'edit.paste', label: 'Paste', keys: 'Ctrl+V', bind: false, scope: 'editor', run: function () { codeEditor.execCommand('paste'); } },
            { id: 'edit.selectAll', label: 'Select All', keys: 'Ctrl+A', bind: false, scope: 'editor', run: function () { codeEditor.execCommand('selectAll'); } },
            {
                id: 'edit.gotoLine', label: 'Go to Line', keys: 'Ctrl+G',
                when: function () { return !!codeEditor && !(window.Cretaceous.QuickOpen && window.Cretaceous.QuickOpen.isOpen()); },
                run: function () {
                    const QO = window.Cretaceous.QuickOpen;
                    if (!QO) { setStatus(tr('status.quickOpenNotLoaded'), true); return; }
                    QO.showGotoLine({ getEditor: function () { return codeEditor; } });
                }
            },
            { id: 'edit.format', label: 'Format Code', keys: 'Ctrl+Alt+L', run: formatCurrentCode },
            {
                id: 'edit.find', label: 'Find', keys: 'Ctrl+F', scope: 'editor',
                run: function () { if (codeEditor) codeEditor.execCommand('findPersistent'); }
            },
            {
                id: 'edit.replace', label: 'Replace', keys: 'Ctrl+H', scope: 'editor',
                run: function () { if (codeEditor) codeEditor.execCommand('replace'); }
            },
            {
                id: 'edit.findNext', label: 'Find Next', keys: 'F3', scope: 'editor',
                run: function () {
                    if (!codeEditor) return;
                    const st = codeEditor.state.search;
                    // 已经搜过一轮就静默找下一个，没搜过才弹框
                    if (st && st.query) codeEditor.execCommand('findNext');
                    else codeEditor.execCommand('findPersistent');
                }
            },
            {
                id: 'edit.findPrev', label: 'Find Previous', keys: 'Shift+F3', scope: 'editor',
                run: function () {
                    if (!codeEditor) return;
                    const st = codeEditor.state.search;
                    if (st && st.query) codeEditor.execCommand('findPrev');
                    else codeEditor.execCommand('findPersistent');
                }
            },

            /* ---- 视图 ---- */
            { id: 'view.leftSidebar', label: 'Toggle Left Sidebar', keys: 'Ctrl+B', run: function () { toggleLeftBtn.click(); } },
            { id: 'view.rightSidebar', label: 'Toggle Right Sidebar', keys: 'Ctrl+E', run: function () { toggleRightBtn.click(); } },
            {
                id: 'view.wordWrap', label: 'Toggle Word Wrap', keys: 'Alt+Z',
                run: function () {
                    if (!codeEditor) return;
                    codeEditor.setOption('lineWrapping', !codeEditor.getOption('lineWrapping'));
                }
            },
            { id: 'view.refresh', label: 'Refresh Layout', run: function () { if (codeEditor) codeEditor.refresh(); } },

            /* ---- 工作区 ---- */
            { id: 'ws.setWorkspace', label: 'Set as Workspace', run: setWorkspaceFromActiveFile },
            { id: 'ws.refreshFiles', label: 'Refresh File Tree', keys: 'Ctrl+R', run: function () { loadDirectory(currentDir); } },
            { id: 'ws.refreshEnv', label: 'Refresh Environment', run: function () { loadEnvPackages(); } },
            { id: 'ws.refreshAsdf', label: 'Refresh ASDF Systems', run: function () { loadAsdfSystems(); } },
            { id: 'ws.runFile', label: 'Run File', keys: 'F5', run: runFile },
            { id: 'ws.runSelection', label: 'Run Selection', keys: 'Shift+F5', run: runSelection },
            { id: 'ws.newRepl', label: 'New REPL', keys: 'Ctrl+Shift+R', run: showReplSelectDialog },
            { id: 'ws.clearRepl', label: 'Clear REPL Output', run: function () { clickIfPresent('clear-btn'); } },
            { id: 'ws.interruptRepl', label: 'Interrupt', run: function () { clickIfPresent('interrupt-btn'); } },
            { id: 'ws.restartRepl', label: 'Restart REPL', run: function () { clickIfPresent('restart-btn'); } }
        ]);

        C.bindMenus();

        // 命令注册完再渲染一次欢迎页的常用快捷键（否则启动时会先显示命令 id）
        if (window.Cretaceous.Pages && window.Cretaceous.Pages.renderQuickKeys) {
            window.Cretaceous.Pages.renderQuickKeys();
        }
    })();

});

/* ==========================================================================
 * 查找 / 替换对话框文案
 * --------------------------------------------------------------------------
 * addon/search/search.js 里所有界面文字都走 cm.phrase(key)，键是英文原文。
 * CodeMirror 的 phrases 选项做的正是这张映射表，所以这里把英文原文按当前
 * 语言换成译文——不需要改 addon 源码，也不会在中文界面里夹英文。
 * ========================================================================== */
function applyEditorPhrases() {
    if (!codeEditor) return;
    codeEditor.setOption('phrases', {
        "Search:": tr('find.search'),
        "Search for:": tr('find.searchFor'),
        "(Use /re/ syntax for regexp search)": tr('find.regexpHint'),
        "With:": tr('find.with'),
        "Replace?": tr('find.replaceConfirm'),
        "Yes": tr('find.yes'),
        "No": tr('find.no'),
        "All": tr('find.all'),
        "Stop": tr('find.stop'),
        "Replace:": tr('find.replace'),
        "Replace all:": tr('find.replaceAll'),
        "Replace with:": tr('find.replaceWith')
    });
}