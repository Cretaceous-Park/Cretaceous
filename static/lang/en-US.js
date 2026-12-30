/* 英文语言包（基准语言）
 * 新增 key 时先加到这里，再补 zh-CN；两边的 key 必须完全一致。 */
window.Cretaceous = window.Cretaceous || {};
window.Cretaceous.Lang = window.Cretaceous.Lang || {};

window.Cretaceous.Lang['en-US'] = {
    /* ---------- 顶层菜单 ---------- */
    "menu.file": "File",
    "menu.edit": "Edit",
    "menu.view": "View",
    "menu.workspace": "Workspace",
    "menu.help": "Help",

    /* ---------- 命令 / 菜单项（key = cmd. + 命令 id） ---------- */
    "cmd.file.new": "New File",
    "cmd.file.newTab": "New Editor Tab",
    "cmd.file.newFolder": "New Folder",
    "cmd.file.open": "Open File...",
    "cmd.file.openFolder": "Open Folder...",
    "cmd.file.quickOpen": "Quick Open File...",
    "cmd.file.save": "Save",
    "cmd.file.saveAs": "Save As...",
    "cmd.file.closeTab": "Close Tab",
    "cmd.file.setWorkspace": "Set as Workspace",
    "cmd.file.revealInTree": "Reveal in File Explorer",
    "cmd.file.exit": "Exit",
    "cmd.settings.open": "Settings...",

    "cmd.edit.undo": "Undo",
    "cmd.edit.redo": "Redo",
    "cmd.edit.cut": "Cut",
    "cmd.edit.copy": "Copy",
    "cmd.edit.paste": "Paste",
    "cmd.edit.selectAll": "Select All",
    "cmd.edit.find": "Find...",
    "cmd.edit.replace": "Replace...",
    "cmd.edit.findNext": "Find Next",
    "cmd.edit.findPrev": "Find Previous",
    "cmd.edit.gotoLine": "Go to Line...",
    "cmd.edit.format": "Format Code",

    "cmd.view.leftSidebar": "Toggle Left Sidebar",
    "cmd.view.rightSidebar": "Toggle Right Sidebar",
    "cmd.view.wordWrap": "Toggle Word Wrap",
    "cmd.view.refresh": "Refresh Layout",

    "cmd.ws.setWorkspace": "Set as Workspace",
    "cmd.ws.refreshFiles": "Refresh File Tree",
    "cmd.ws.refreshEnv": "Refresh Environment",
    "cmd.ws.refreshAsdf": "Refresh ASDF Systems",
    "cmd.ws.runFile": "Run File",
    "cmd.ws.runSelection": "Run Selection",
    "cmd.ws.newRepl": "New REPL",
    "cmd.ws.clearRepl": "Clear REPL Output",
    "cmd.ws.interruptRepl": "Interrupt",
    "cmd.ws.restartRepl": "Restart REPL",

    "cmd.help.welcome": "Welcome Page",
    "cmd.help.shortcuts": "Keyboard Shortcuts",
    "cmd.help.homepage": "Project Homepage",
    "cmd.help.about": "About Cretaceous",

    /* ---------- 工具栏 ---------- */
    "toolbar.files": "◀ Files",
    "toolbar.env": "Env ▶",
    "toolbar.newFile": "New File",
    "toolbar.newFolder": "New Folder",
    "toolbar.openFile": "Open File",
    "toolbar.openFolder": "Open Folder",
    "toolbar.save": "Save",
    "toolbar.saveAs": "Save As",
    "toolbar.newTab": "New Editor Tab",
    "toolbar.newRepl": "New REPL",

    /* ---------- 设置弹窗 ---------- */
    "settings.language.section": "Language",
    "settings.language.label": "Interface language",
    "settings.language.auto": "Follow system",
    "settings.language.zh": "Simplified Chinese",
    "settings.language.en": "English",
    "settings.dataSection": "Session & history",
    "settings.sessionEnabled": "Restore open tabs on startup (with scroll position)",
    "settings.historyEnabled": "Remember recently opened files and folders",

    /* ---------- 快速打开 / 跳转到行 ---------- */
    "quickopen.placeholder.files": "Type to filter files (fuzzy; multiple words with space, e.g. core set)",
    "quickopen.placeholder.line": "Line number, e.g. 12 or 12:5 (line:column) - {total} lines",
    "quickopen.indexing": "Indexing workspace...",
    "quickopen.error.notReady": "Backend not ready",
    "quickopen.error.truncated": "Too many files, only the first {count} are indexed",
    "quickopen.error.indexFailed": "Index failed",
    "quickopen.error.retryHint": " (set a workspace via Ctrl+Shift+O and retry)",
    "quickopen.empty.noFiles": "No files to open. Choose a workspace folder with Ctrl+Shift+O first.",
    "quickopen.badge.opened": "open",
    "quickopen.line.noEditor": "No editor is open",
    "quickopen.line.cursor": "Current position: line {line}, column {col} - {total} lines in file",
    "quickopen.footer.count": "{shown} / {total} files",
    "quickopen.footer.keysFiles": "Up/Down select - Enter open - Esc close",
    "quickopen.footer.keysLine": "Enter jump - Esc close",
    "quickopen.line.invalid": "Please type a line number, e.g. 12 or 12:5",
    /* ---------- 左侧栏 ---------- */
    "sidebar.explorer": "File Explorer",
    "sidebar.workspace": "Workspace",
    "sidebar.notSet": "not set",
    "sidebar.root": "workspace root",
    "sidebar.parentDir": "Parent directory",
    "sidebar.toRoot": "Workspace root",
    "sidebar.refresh": "Refresh",
    "sidebar.myComputer": "My Computer",

    /* ---------- 编辑区 ---------- */
    "editor.runFileTitle": "Run whole file",
    "editor.runSelectionTitle": "Run selected code",
    "editor.placeholder": "Open a code file to start editing...",

    /* ---------- 欢迎页 ---------- */
    "welcome.subtitle": "REPL-oriented IDE for Common Lisp",
    "welcome.settings": "Settings",
    "welcome.shortcuts": "Shortcuts",
    "welcome.quickKeys": "Quick keys",
    "welcome.recent": "Recent",
    "welcome.clear": "Clear",
    "welcome.hint": "Ctrl+O open file · F5 run · F1 all shortcuts",

    /* ---------- REPL 面板 ---------- */
    "repl.newTitle": "Start new REPL",
    "repl.copy": "Copy",
    "repl.copyTitle": "Copy all output",
    "repl.clear": "Clear",
    "repl.clearTitle": "Clear output",
    "repl.interruptTitle": "Interrupt execution",
    "repl.restart": "Restart",
    "repl.restartTitle": "Restart REPL",
    "repl.placeholder": "Enter to execute, Shift+Enter for new line, Ctrl+Enter to send input",
    "repl.copySelection": "Copy selection",
    "repl.paste": "Paste",
    "repl.pasteTitle": "Paste to input",
    "repl.run": "Run",
    "repl.idle": "No active REPL session. Click \"+ REPL\" to start one.",

    /* ---------- 右侧环境栏 ---------- */
    "env.title": "Environment Browser",
    "env.hint": "Right-click package to manage autocomplete scope",
    "env.filterPackages": "Filter packages...",
    "env.asdf": "ASDF Systems",
    "env.systemName": "System name...",
    "env.load": "Load",
    "env.loadTitle": "Load system",
    "env.loadFile": "File",
    "env.loadFileTitle": "Load .asd file",
    "env.asdfHint": "Discoverable systems · click to load / reload",
    "env.asdfNoMatch": "No match",
    "env.asdfNoSystems": "No systems registered",
    "env.packages": "Packages",

    /* ---------- 状态栏 ---------- */
    "status.noSession": "No active REPL session.",

    /* ---------- 通用按钮 ---------- */
    "common.cancel": "Cancel",
    "common.ok": "OK",
    "common.close": "Close",
    "common.refresh": "Refresh",

    /* ---------- 新建条目弹窗 ---------- */
    "create.title": "New Item",
    "create.titleFile": "New File",
    "create.titleFolder": "New Folder",
    "create.in": "In: {path}",
    "create.placeholder": "Enter name...",

    /* ---------- 文件选择弹窗 ---------- */
    "fileSelect.title": "Select File",
    "fileSelect.titleOpen": "Open File",
    "fileSelect.titleSaveAs": "Save As",
    "fileSelect.upParent": "↑ Parent",
    "fileSelect.refresh": "⟳ Refresh",
    "fileSelect.fileName": "File name:",

    /* ---------- 确认弹窗 ---------- */
    "confirm.title": "Confirm",

    /* ---------- 符号信息弹窗 ---------- */
    "symbol.signature": "Signature",
    "symbol.documentation": "Documentation",

    /* ---------- 运行时错误弹窗 ---------- */
    "debug.title": "Runtime Error",
    "debug.unknownError": "Unknown error",
    "debug.sourceLocation": "Source Location",
    "debug.backtrace": "Backtrace",
    "debug.restarts": "Restart Options",

    /* ---------- 启动 REPL 弹窗 ---------- */
    "replSelect.title": "Start REPL Session",
    "replSelect.none": "No Lisp interpreter found",
    "replSelect.noneHint": "Cretaceous drives whichever SBCL it finds on your PATH. The official Windows installer sets PATH for you: install it, restart Cretaceous, and it will be detected.",
    "replSelect.downloadSbcl": "Get SBCL",

    /* ---------- 设置弹窗 ---------- */
    "settings.title": "Settings",
    "settings.editorSection": "Editor",
    "settings.fontSize": "Font size (px)",
    "settings.tabSize": "Tab size",
    "settings.wordWrap": "Word wrap",
    "settings.lineNumbers": "Show line numbers",
    "settings.autoComplete": "Auto complete while typing",
    "settings.layoutSection": "Layout",
    "settings.leftOpen": "Left sidebar open on start",
    "settings.rightOpen": "Right sidebar open on start",
    "settings.restore": "Restore Defaults",
    "settings.save": "Save",

    /* ---------- 关于弹窗 ---------- */
    "about.title": "About Cretaceous",
    "about.version": "Version",
    "about.kind": "Kind",
    "about.host": "Host",
    "about.editor": "Editor",
    "about.backend": "Backend",
    "about.indentation": "Indentation",
    "about.indentValue": "ported from SLIME 2.32",
    "about.note": "Cretaceous is an independent, non-commercial project. It talks to your own SBCL process over a local socket and never uploads your code anywhere.",
    "about.homepage": "Project Homepage",

    /* ---------- 快捷键一览 ---------- */
    "shortcuts.title": "Keyboard Shortcuts",

    /* ---------- 右键菜单 ---------- */
    "ctx.open": "Open",
    "ctx.rename": "Rename",
    "ctx.renameFile": "Rename File",
    "ctx.renameFolder": "Rename Folder",
    "ctx.delete": "Delete",
    "ctx.runInRepl": "Run in REPL",
    "ctx.loadAsd": "Load ASD System",
    "ctx.loadAsdActive": "Load as ASD System",
    "ctx.setParentWorkspace": "Set Parent as Workspace",
    "ctx.pkgAdd": "Add to autocomplete",
    "ctx.pkgRemove": "Remove from autocomplete",
    "ctx.pkgAddAll": "Add all to autocomplete",
    "ctx.pkgRemoveAll": "Remove all from autocomplete",
    "ctx.revealInTree": "Reveal in File Explorer",
    "ctx.pkgIncluded": "Included in autocomplete — click to exclude",
    "ctx.pkgExcluded": "Excluded from autocomplete — click to include",

    /* ---------- 查找 / 替换 ---------- */
    "find.search": "Search:",
    "find.searchFor": "Search for:",
    "find.regexpHint": "(Use /re/ syntax for regexp search)",
    "find.with": "With:",
    "find.replaceConfirm": "Replace?",
    "find.yes": "Yes",
    "find.no": "No",
    "find.all": "All",
    "find.stop": "Stop",
    "find.replace": "Replace:",
    "find.replaceAll": "Replace all:",
    "find.replaceWith": "Replace with:",

    /* ---------- 确认对话框 ---------- */
    "confirm.deleteFile": "Delete file \"{name}\"?",
    "confirm.deleteFolder": "Delete folder \"{name}\"?",
    "confirm.closeUnsaved": "Close unsaved changes to \"{name}\"?",
    "confirm.stopRepl": "Stop REPL session \"{name}\"?",

    /* ---------- 状态栏动态消息 ---------- */
    "status.createFailed": "Create failed: {msg}",
    "status.renameFailed": "Rename failed: {msg}",
    "status.deleteFailed": "Delete failed: {msg}",
    "status.pasteFailed": "Paste failed: {msg}",
    "status.copied": "Copied to clipboard",
    "status.cut": "Cut to clipboard",
    "status.workspace": "Workspace: {path}",
    "status.failed": "Failed: {msg}",
    "status.asdLoading": "Loading ASD: {name}",
    "status.asdLoaded": "ASD loaded: {name}",
    "status.loadFailed": "Load failed: {msg}",
    "status.loadFailedBare": "Load failed",
    "status.opened": "Opened: {path}",
    "status.fileGone": "File no longer exists: {path}",
    "status.openFailed": "Open failed: {msg}",
    "status.fileCreated": "File created: {name}",
    "status.folderCreated": "Folder created: {name}",
    "status.replStarted": "REPL started: {name}",
    "status.startFailed": "Start failed: {msg}",
    "status.pkgAllAdded": "All packages added to autocomplete",
    "status.pkgAllRemoved": "All packages removed from autocomplete",
    "status.pkgAdded": "{name}: added to autocomplete",
    "status.pkgRemoved": "{name}: removed from autocomplete",
    "status.asdfListFailed": "ASDF list failed: {msg}",
    "status.asdfSysLoading": "Loading ASDF system: {name}",
    "status.loaded": "Loaded: {name}",
    "status.noFormatter": "No formatter for this file type",
    "status.alreadyFormatted": "Code already formatted",
    "status.formatted": "Code formatted",
    "status.saved": "Saved: {path}",
    "status.saveFailed": "Save failed: {msg}",
    "status.replRestarting": "Restarting REPL...",
    "status.sessionReady": "Session ready.",
    "status.restartFailed": "Restart failed: {msg}",
    "status.asdFileLoading": "Loading ASD file...",
    "status.asdFileLoaded": "ASD loaded successfully",
    "status.noFileSaved": "No file saved",
    "status.noFileOpened": "No file opened",
    "status.quickOpenNotLoaded": "Quick open not loaded",
    "status.cmdError": "Command failed: {msg}",
    "status.openBrowserFailed": "Open browser failed: {msg}",

    /* ---------- 运行时错误弹窗（补充） ---------- */
    "debug.noMessage": "Unknown runtime error occurred",
    "debug.noBacktrace": "Backtrace unavailable",
    "debug.noRestarts": "No restart options available",
    "debug.restartLabel": "Restart",

    /* ---------- 符号信息（补充） ---------- */
    "symbol.noDoc": "No documentation.",

    /* ---------- 环境栏（补充） ---------- */
    "env.alreadyLoaded": "Already loaded · click to reload",
    "env.clickToLoad": "Click to load",
    "env.loadedBadge": "✓ loaded",

    /* ---------- 左侧栏（补充） ---------- */
    "sidebar.empty": "Empty directory",

    /* ---------- 欢迎页（补充） ---------- */
    "welcome.noHistory": "No history yet",
    "welcome.historyOff": "File history is off in Settings",
    "welcome.folders": "Folders",

    /* ---------- 快捷键一览（补充） ---------- */
    "shortcuts.noCommandLayer": "Command layer not loaded.",
    "shortcuts.none": "No shortcuts registered.",

    /* ---------- 设置弹窗（补充） ---------- */
    "settings.saved": "Settings saved",
    "settings.saveFailed": "Save settings failed: {msg}",
    "settings.defaultsLoaded": "Defaults loaded, click Save to apply",
    "settings.notLoaded": "(not loaded)",
    "tabs.deleted": " (deleted)",
    "status.deletedOpenTabs": "Deleted: closed {closed} tab(s), marked {marked} unsaved tab(s)",

    /* ---------- 通用（补充） ---------- */
    "common.unknownError": "unknown error",

    /* ---------- 启动 REPL 弹窗（补充） ---------- */
    "replSelect.alreadyRunning": "Already running",

    /* ---------- REPL 面板（补充） ---------- */
    "repl.copied": "Copied",

    /* ---------- 文件选择弹窗（补充） ---------- */
    "fileSelect.titleWorkspace": "Select Workspace Folder",
    "fileSelect.titleAsd": "Load ASD File",

    /* ---------- 会话恢复提示 ---------- */
    "status.restored": "Restored {count} tab(s) from last session",

    /* ---------- 状态栏：光标 / 选区 / 语言 ---------- */
    "status.lineCol": "Ln {line}, Col {col}",
    "status.selChars": "{count} chars selected",
    "lang.plain": "Plain Text",
    "lang.common_lisp": "Common Lisp"
};
