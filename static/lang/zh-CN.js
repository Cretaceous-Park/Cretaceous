/* 简体中文语言包
 * key 必须与 en-US.js 完全一致；缺 key 时运行时会回落到英文。 */
window.Cretaceous = window.Cretaceous || {};
window.Cretaceous.Lang = window.Cretaceous.Lang || {};

window.Cretaceous.Lang['zh-CN'] = {
    /* ---------- 顶层菜单 ---------- */
    "menu.file": "文件",
    "menu.edit": "编辑",
    "menu.view": "视图",
    "menu.workspace": "工作区",
    "menu.help": "帮助",

    /* ---------- 命令 / 菜单项 ---------- */
    "cmd.file.new": "新建文件",
    "cmd.file.newTab": "新建标签页",
    "cmd.file.newFolder": "新建文件夹",
    "cmd.file.open": "打开文件…",
    "cmd.file.openFolder": "打开文件夹…",
    "cmd.file.quickOpen": "快速打开文件…",
    "cmd.file.save": "保存",
    "cmd.file.saveAs": "另存为…",
    "cmd.file.closeTab": "关闭标签页",
    "cmd.file.setWorkspace": "设为工作区",
    "cmd.file.revealInTree": "在文件浏览器中显示",
    "cmd.file.exit": "退出",
    "cmd.settings.open": "设置…",

    "cmd.edit.undo": "撤销",
    "cmd.edit.redo": "重做",
    "cmd.edit.cut": "剪切",
    "cmd.edit.copy": "复制",
    "cmd.edit.paste": "粘贴",
    "cmd.edit.selectAll": "全选",
    "cmd.edit.find": "查找…",
    "cmd.edit.replace": "替换…",
    "cmd.edit.findNext": "查找下一个",
    "cmd.edit.findPrev": "查找上一个",
    "cmd.edit.gotoLine": "跳转到行…",
    "cmd.edit.format": "格式化代码",

    "cmd.view.leftSidebar": "显示/隐藏左侧栏",
    "cmd.view.rightSidebar": "显示/隐藏右侧栏",
    "cmd.view.wordWrap": "自动换行",
    "cmd.view.refresh": "刷新布局",

    "cmd.ws.setWorkspace": "设为工作区",
    "cmd.ws.refreshFiles": "刷新文件树",
    "cmd.ws.refreshEnv": "刷新环境",
    "cmd.ws.refreshAsdf": "刷新 ASDF 系统",
    "cmd.ws.runFile": "运行文件",
    "cmd.ws.runSelection": "运行选中",
    "cmd.ws.newRepl": "新建 REPL",
    "cmd.ws.clearRepl": "清空 REPL 输出",
    "cmd.ws.interruptRepl": "中断",
    "cmd.ws.restartRepl": "重启 REPL",

    "cmd.help.welcome": "欢迎页",
    "cmd.help.shortcuts": "快捷键一览",
    "cmd.help.homepage": "项目主页",
    "cmd.help.about": "关于 Cretaceous",

    /* ---------- 工具栏 ---------- */
    "toolbar.files": "◀ 文件",
    "toolbar.env": "环境 ▶",
    "toolbar.newFile": "新建文件",
    "toolbar.newFolder": "新建文件夹",
    "toolbar.openFile": "打开文件",
    "toolbar.openFolder": "打开文件夹",
    "toolbar.save": "保存",
    "toolbar.saveAs": "另存为",
    "toolbar.newTab": "新建标签页",
    "toolbar.newRepl": "新建 REPL",

    /* ---------- 设置弹窗 ---------- */
    "settings.language.section": "语言",
    "settings.language.label": "界面语言",
    "settings.language.auto": "跟随系统",
    "settings.language.zh": "简体中文",
    "settings.language.en": "English",
    "settings.dataSection": "会话与历史",
    "settings.sessionEnabled": "启动时恢复上次打开的标签（含滚动位置）",
    "settings.historyEnabled": "记住最近打开的文件和文件夹",

    /* ---------- 快速打开 / 跳转到行 ---------- */
    "quickopen.placeholder.files": "输入文件名筛选（模糊匹配，多个词用空格分隔，例如 core set）",
    "quickopen.placeholder.line": "行号，例如 12 或 12:5（行:列）· 共 {total} 行",
    "quickopen.indexing": "正在索引工作区…",
    "quickopen.error.notReady": "后端未就绪",
    "quickopen.error.truncated": "文件过多，只索引了前 {count} 个",
    "quickopen.error.indexFailed": "索引失败",
    "quickopen.error.retryHint": "（先用 Ctrl+Shift+O 选一个工作区再重试）",
    "quickopen.empty.noFiles": "没有可打开的文件，先用 Ctrl+Shift+O 选一个工作区目录",
    "quickopen.badge.opened": "已打开",
    "quickopen.line.noEditor": "没有打开的编辑器",
    "quickopen.line.cursor": "当前位置：第 {line} 行，第 {col} 列 · 全文共 {total} 行",
    "quickopen.footer.count": "{shown} / {total} 个文件",
    "quickopen.footer.keysFiles": "↑↓ 选择 · Enter 打开 · Esc 关闭",
    "quickopen.footer.keysLine": "Enter 跳转 · Esc 关闭",
    "quickopen.line.invalid": "请输入行号，例如 12 或 12:5",

    /* ---------- 左侧栏 ---------- */
    "sidebar.explorer": "文件浏览器",
    "sidebar.workspace": "工作区",
    "sidebar.notSet": "未设置",
    "sidebar.root": "工作区根目录",
    "sidebar.parentDir": "上级目录",
    "sidebar.toRoot": "回到工作区根目录",
    "sidebar.refresh": "刷新",
    "sidebar.myComputer": "我的电脑",

    /* ---------- 编辑区 ---------- */
    "editor.runFileTitle": "运行整个文件",
    "editor.runSelectionTitle": "运行选中的代码",
    "editor.placeholder": "打开一个代码文件开始编辑…",

    /* ---------- 欢迎页 ---------- */
    "welcome.subtitle": "面向 REPL 的 Common Lisp IDE",
    "welcome.settings": "设置",
    "welcome.shortcuts": "快捷键",
    "welcome.quickKeys": "常用快捷键",
    "welcome.recent": "最近打开",
    "welcome.clear": "清空",
    "welcome.hint": "Ctrl+O 打开文件 · F5 运行 · F1 全部快捷键",

    /* ---------- REPL 面板 ---------- */
    "repl.newTitle": "启动新 REPL",
    "repl.copy": "复制",
    "repl.copyTitle": "复制全部输出",
    "repl.clear": "清空",
    "repl.clearTitle": "清空输出",
    "repl.interruptTitle": "中断执行",
    "repl.restart": "重启",
    "repl.restartTitle": "重启 REPL",
    "repl.placeholder": "Enter 执行 · Shift+Enter 换行 · Ctrl+Enter 发送输入",
    "repl.copySelection": "复制选中内容",
    "repl.paste": "粘贴",
    "repl.pasteTitle": "粘贴到输入框",
    "repl.run": "运行",
    "repl.idle": "没有活动的 REPL 会话。点击“+ REPL”启动一个。",

    /* ---------- 右侧环境栏 ---------- */
    "env.title": "环境浏览",
    "env.hint": "右键点击包可管理补全范围",
    "env.filterPackages": "筛选包…",
    "env.asdf": "ASDF 系统",
    "env.systemName": "系统名…",
    "env.load": "加载",
    "env.loadTitle": "加载系统",
    "env.loadFile": "文件",
    "env.loadFileTitle": "加载 .asd 文件",
    "env.asdfHint": "可发现的系统 · 点击加载 / 重新加载",
    "env.asdfNoMatch": "无匹配",
    "env.asdfNoSystems": "没有登记的系统",
    "env.packages": "包",

    /* ---------- 状态栏 ---------- */
    "status.noSession": "没有活动的 REPL 会话。",

    /* ---------- 通用按钮 ---------- */
    "common.cancel": "取消",
    "common.ok": "确定",
    "common.close": "关闭",
    "common.refresh": "刷新",

    /* ---------- 新建条目弹窗 ---------- */
    "create.title": "新建",
    "create.titleFile": "新建文件",
    "create.titleFolder": "新建文件夹",
    "create.in": "位置：{path}",
    "create.placeholder": "输入名称…",

    /* ---------- 文件选择弹窗 ---------- */
    "fileSelect.title": "选择文件",
    "fileSelect.titleOpen": "打开文件",
    "fileSelect.titleSaveAs": "另存为",
    "fileSelect.upParent": "↑ 上级",
    "fileSelect.refresh": "⟳ 刷新",
    "fileSelect.fileName": "文件名：",

    /* ---------- 确认弹窗 ---------- */
    "confirm.title": "确认",

    /* ---------- 符号信息弹窗 ---------- */
    "symbol.signature": "签名",
    "symbol.documentation": "文档",

    /* ---------- 运行时错误弹窗 ---------- */
    "debug.title": "运行时错误",
    "debug.unknownError": "未知错误",
    "debug.sourceLocation": "源码位置",
    "debug.backtrace": "调用栈",
    "debug.restarts": "重启选项",

    /* ---------- 启动 REPL 弹窗 ---------- */
    "replSelect.title": "启动 REPL 会话",
    "replSelect.none": "没有找到 Lisp 解释器",
    "replSelect.noneHint": "Cretaceous 驱动的是 PATH 上的 SBCL。Windows 官方安装包会自动配好 PATH：装完重启 Cretaceous 即可被识别。",
    "replSelect.downloadSbcl": "下载 SBCL",

    /* ---------- 设置弹窗 ---------- */
    "settings.title": "设置",
    "settings.editorSection": "编辑器",
    "settings.fontSize": "字号（px）",
    "settings.tabSize": "Tab 宽度",
    "settings.wordWrap": "自动换行",
    "settings.lineNumbers": "显示行号",
    "settings.autoComplete": "输入时自动补全",
    "settings.layoutSection": "布局",
    "settings.leftOpen": "启动时展开左栏",
    "settings.rightOpen": "启动时展开右栏",
    "settings.restore": "恢复默认",
    "settings.save": "保存",

    /* ---------- 关于弹窗 ---------- */
    "about.title": "关于 Cretaceous",
    "about.version": "版本",
    "about.kind": "类型",
    "about.host": "运行方式",
    "about.editor": "编辑器",
    "about.backend": "后端",
    "about.indentation": "缩进规则",
    "about.indentValue": "移植自 SLIME 2.32",
    "about.note": "Cretaceous 是一个独立的非商业项目。它通过本地套接字与你自己的 SBCL 进程通信，不会把代码上传到任何地方。",
    "about.homepage": "项目主页",

    /* ---------- 快捷键一览 ---------- */
    "shortcuts.title": "快捷键一览",

    /* ---------- 右键菜单 ---------- */
    "ctx.open": "打开",
    "ctx.rename": "重命名",
    "ctx.renameFile": "重命名文件",
    "ctx.renameFolder": "重命名文件夹",
    "ctx.delete": "删除",
    "ctx.runInRepl": "在 REPL 中运行",
    "ctx.loadAsd": "加载 ASD 系统",
    "ctx.loadAsdActive": "作为 ASD 系统加载",
    "ctx.setParentWorkspace": "上级目录设为工作区",
    "ctx.pkgAdd": "加入自动补全",
    "ctx.pkgRemove": "移出自动补全",
    "ctx.pkgAddAll": "全部加入自动补全",
    "ctx.pkgRemoveAll": "全部移出自动补全",
    "ctx.revealInTree": "在文件浏览器中显示",
    "ctx.pkgIncluded": "已加入自动补全 —— 点击移出",
    "ctx.pkgExcluded": "未加入自动补全 —— 点击加入",

    /* ---------- 查找 / 替换 ---------- */
    "find.search": "查找：",
    "find.searchFor": "查找内容：",
    "find.regexpHint": "（/re/ 为正则语法）",
    "find.with": "替换为：",
    "find.replaceConfirm": "替换这次？",
    "find.yes": "是",
    "find.no": "否",
    "find.all": "全部",
    "find.stop": "停止",
    "find.replace": "替换：",
    "find.replaceAll": "全部替换：",
    "find.replaceWith": "替换内容：",

    /* ---------- 确认对话框 ---------- */
    "confirm.deleteFile": "删除文件\"{name}\"？",
    "confirm.deleteFolder": "删除文件夹\"{name}\"？",
    "confirm.closeUnsaved": "\"{name}\"有未保存的更改，确定关闭？",
    "confirm.stopRepl": "确定停止 REPL 会话\"{name}\"？",

    /* ---------- 状态栏动态消息 ---------- */
    "status.createFailed": "创建失败：{msg}",
    "status.renameFailed": "重命名失败：{msg}",
    "status.deleteFailed": "删除失败：{msg}",
    "status.pasteFailed": "粘贴失败：{msg}",
    "status.copied": "已复制到剪贴板",
    "status.cut": "已剪切到剪贴板",
    "status.workspace": "工作区：{path}",
    "status.failed": "失败：{msg}",
    "status.asdLoading": "正在加载 ASD：{name}",
    "status.asdLoaded": "ASD 已加载：{name}",
    "status.loadFailed": "加载失败：{msg}",
    "status.loadFailedBare": "加载失败",
    "status.opened": "已打开：{path}",
    "status.fileGone": "文件已不存在：{path}",
    "status.openFailed": "打开失败：{msg}",
    "status.fileCreated": "已创建文件：{name}",
    "status.folderCreated": "已创建文件夹：{name}",
    "status.replStarted": "REPL 已启动：{name}",
    "status.startFailed": "启动失败：{msg}",
    "status.pkgAllAdded": "已将所有包加入自动补全",
    "status.pkgAllRemoved": "已将所有包移出自动补全",
    "status.pkgAdded": "{name}：已加入自动补全",
    "status.pkgRemoved": "{name}：已移出自动补全",
    "status.asdfListFailed": "获取 ASDF 系统列表失败：{msg}",
    "status.asdfSysLoading": "正在加载 ASDF 系统：{name}",
    "status.loaded": "已加载：{name}",
    "status.noFormatter": "该文件类型没有可用的格式化器",
    "status.alreadyFormatted": "代码已是格式化状态",
    "status.formatted": "代码已格式化",
    "status.saved": "已保存：{path}",
    "status.saveFailed": "保存失败：{msg}",
    "status.replRestarting": "正在重启 REPL...",
    "status.sessionReady": "会话已就绪。",
    "status.restartFailed": "重启失败：{msg}",
    "status.asdFileLoading": "正在加载 ASD 文件...",
    "status.asdFileLoaded": "ASD 加载成功",
    "status.noFileSaved": "当前文件尚未保存",
    "status.noFileOpened": "当前没有打开的文件",
    "status.quickOpenNotLoaded": "快速打开模块未加载",
    "status.cmdError": "命令执行出错：{msg}",
    "status.openBrowserFailed": "打开浏览器失败：{msg}",

    /* ---------- 运行时错误弹窗（补充） ---------- */
    "debug.noMessage": "发生了未知的运行时错误",
    "debug.noBacktrace": "无可用调用栈",
    "debug.noRestarts": "没有可用的重启选项",
    "debug.restartLabel": "重启",

    /* ---------- 符号信息（补充） ---------- */
    "symbol.noDoc": "无文档。",

    /* ---------- 环境栏（补充） ---------- */
    "env.alreadyLoaded": "已加载 · 点击重新加载",
    "env.clickToLoad": "点击加载",
    "env.loadedBadge": "✓ 已加载",

    /* ---------- 左侧栏（补充） ---------- */
    "sidebar.empty": "目录为空",

    /* ---------- 欢迎页（补充） ---------- */
    "welcome.noHistory": "暂无记录",
    "welcome.historyOff": "文件历史已在设置中关闭",
    "welcome.folders": "文件夹",

    /* ---------- 快捷键一览（补充） ---------- */
    "shortcuts.noCommandLayer": "命令层未加载。",
    "shortcuts.none": "没有已注册的快捷键。",

    /* ---------- 设置弹窗（补充） ---------- */
    "settings.saved": "设置已保存",
    "settings.saveFailed": "保存设置失败：{msg}",
    "settings.defaultsLoaded": "已载入默认值，点击保存生效",
    "settings.notLoaded": "（未加载）",
    "tabs.deleted": "（已删除）",
    "status.deletedOpenTabs": "删除完成：关闭 {closed} 个标签，标记 {marked} 个未保存标签",

    /* ---------- 通用（补充） ---------- */
    "common.unknownError": "未知错误",

    /* ---------- 启动 REPL 弹窗（补充） ---------- */
    "replSelect.alreadyRunning": "已在运行",

    /* ---------- REPL 面板（补充） ---------- */
    "repl.copied": "已复制",

    /* ---------- 文件选择弹窗（补充） ---------- */
    "fileSelect.titleWorkspace": "选择工作区文件夹",
    "fileSelect.titleAsd": "加载 ASD 文件",

    /* ---------- 会话恢复提示 ---------- */
    "status.restored": "已从上次会话恢复 {count} 个标签",

    /* ---------- 状态栏：光标 / 选区 / 语言 ---------- */
    "status.lineCol": "行 {line}，列 {col}",
    "status.selChars": "已选 {count} 字符",
    "lang.plain": "纯文本",
    "lang.common_lisp": "Common Lisp"
};
