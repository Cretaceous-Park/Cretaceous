/* ==========================================================================
 * Cretaceous — 文件树 / 目录导航 / 打开文件
 *
 * 本文件是普通脚本，没有 IIFE，
 * 与 app-state.js / app-utils.js / features/*.js 共享同一个全局作用域：
 * 全局变量和函数在其它文件里可以直接用，不需要 import。
 * ========================================================================== */

/* 左侧文件浏览器 */

// 渲染文件树
function renderFileTree(files) {
    fileTreeEl.innerHTML = '';

    if (files.length === 0) {
        fileTreeEl.innerHTML = '<p style="padding: 10px; color: var(--text-muted);">' + tr('sidebar.empty') + '</p>';
        return;
    }

    files.forEach(file => {
        const node = document.createElement('div');
        node.className = `file-node ${file.is_dir ? 'dir' : 'file'}`;
        node.dataset.path = file.path;
        node.innerHTML = `
            <span class="file-node-icon">${file.is_dir ? '▸' : '•'}</span>
            <span>${file.name}</span>
        `;
        node.addEventListener('click', () => {
            if (file.is_dir) {
                loadDirectory(file.path);
            }
        });
        node.addEventListener('dblclick', () => {
            if (!file.is_dir) {
                openFileFromPath(file.path);
            }
        });
        node.addEventListener('contextmenu', (e) => {
            const items = [];
            if (file.is_dir) {
                items.push({ label: tr('ctx.open'), action: () => loadDirectory(file.path) });
                items.push({ divider: true });
                items.push({
                    label: tr('create.titleFile'), action: () => {
                        showCreateModal(tr('create.titleFile'), (name) => {
                            window.pywebview.api.create_file(file.path, name).then(res => {
                                if (res.success) loadDirectory(currentDir); else setStatus(tr('status.createFailed', { msg: res.message }), true);
                            });
                        });
                    }
                });
                items.push({
                    label: tr('create.titleFolder'), action: () => {
                        showCreateModal(tr('create.titleFolder'), (name) => {
                            window.pywebview.api.create_directory(file.path, name).then(res => {
                                if (res.success) loadDirectory(currentDir); else setStatus(tr('status.createFailed', { msg: res.message }), true);
                            });
                        });
                    }
                });
                items.push({ divider: true });
                items.push({
                    label: tr('ctx.rename'), action: () => {
                        showCreateModal(tr('ctx.renameFolder'), (newName) => {
                            window.pywebview.api.rename_file(file.path, newName).then(res => {
                                if (res.success) loadDirectory(currentDir); else setStatus(tr('status.renameFailed', { msg: res.message }), true);
                            });
                        });
                    }
                });
                items.push({
                    label: tr('ctx.delete'), action: () => {
                        showConfirm(tr('confirm.deleteFolder', { name: file.name }), () => {
                            window.pywebview.api.delete_file(file.path).then(res => {
                                if (res.success) {
                                    loadDirectory(currentDir);
                                    // 删掉的是整个文件夹：它下面已经打开的标签也要一起收拾
                                    handleDeletedEntries(file.path);
                                } else setStatus(tr('status.deleteFailed', { msg: res.message }), true);
                            });
                        });
                    }
                });

                items.push({ divider: true });
                items.push({
                    label: tr('cmd.edit.copy'), action: () => {
                        window.pywebview.api.copy_file(file.path).then(() => setStatus(tr('status.copied')));
                    }
                });
                items.push({
                    label: tr('cmd.edit.cut'), action: () => {
                        window.pywebview.api.cut_file(file.path).then(() => setStatus(tr('status.cut')));
                    }
                });
                items.push({
                    label: tr('cmd.edit.paste'), action: () => {
                        window.pywebview.api.paste_file(file.path).then(res => {
                            if (res.success) loadDirectory(currentDir); else setStatus(tr('status.pasteFailed', { msg: res.message }), true);
                        });
                    }
                });
                items.push({ divider: true });
                items.push({
                    label: tr('cmd.file.setWorkspace'), action: () => {
                        window.pywebview.api.set_workspace_from_file(file.path).then(res => {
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
                });
            } else {
                items.push({ label: tr('ctx.open'), action: () => openFileFromPath(file.path) });
                items.push({
                    label: tr('ctx.runInRepl'), action: () => {
                        openFileFromPath(file.path);
                        runFile();
                    }
                });
                items.push({ divider: true });
                items.push({
                    label: tr('ctx.rename'), action: () => {
                        showCreateModal(tr('ctx.renameFile'), (newName) => {
                            window.pywebview.api.rename_file(file.path, newName).then(res => {
                                if (res.success) loadDirectory(currentDir); else setStatus(tr('status.renameFailed', { msg: res.message }), true);
                            });
                        });
                    }
                });
                items.push({
                    label: tr('ctx.delete'), action: () => {
                        showConfirm(tr('confirm.deleteFile', { name: file.name }), () => {
                            window.pywebview.api.delete_file(file.path).then(res => {
                                if (res.success) {
                                    loadDirectory(currentDir);
                                    // 这个文件可能正开在标签里，一并处理
                                    handleDeletedEntries(file.path);
                                } else setStatus(tr('status.deleteFailed', { msg: res.message }), true);
                            });
                        });
                    }
                });
                items.push({ divider: true });
                items.push({
                    label: tr('cmd.edit.copy'), action: () => {
                        window.pywebview.api.copy_file(file.path).then(() => setStatus(tr('status.copied')));
                    }
                });
                items.push({
                    label: tr('cmd.edit.cut'), action: () => {
                        window.pywebview.api.cut_file(file.path).then(() => setStatus(tr('status.cut')));
                    }
                });
                items.push({ divider: true });
                items.push({
                    label: tr('ctx.loadAsd'),
                    action: () => {
                        setStatus(tr('status.asdLoading', { name: file.name }));
                        window.pywebview.api.asdf_load_asd_file(file.path).then(res => {
                            if (res.success) {
                                setStatus(tr('status.asdLoaded', { name: file.name }));
                                loadAsdfSystems();
                                loadEnvPackages();
                            } else {
                                setStatus(tr('status.loadFailed', { msg: res.message }), true);
                            }
                        });
                    }
                });
                items.push({ divider: true });
                items.push({
                    label: tr('ctx.setParentWorkspace'), action: () => {
                        window.pywebview.api.set_workspace_from_file(file.path).then(res => {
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
                });
            }
            showContextMenu(e, items);
        });
        fileTreeEl.appendChild(node);
    });
}

// 加载盘符列表到左侧文件树
function loadDriveTree() {
    window.pywebview.api.get_available_drives().then(res => {
        if (!res.success) return;
        currentDir = DRIVES_VIEW;
        setFilePathDisplay(tr('sidebar.myComputer'));
        renderDriveTree(res.drives);
    });
}

// 渲染左侧盘符树
function renderDriveTree(drives) {
    fileTreeEl.innerHTML = '';
    drives.forEach(drive => {
        const node = document.createElement('div');
        node.className = 'file-node dir';
        node.dataset.path = drive;
        node.innerHTML = `
            <span class="file-node-icon">🖴</span>
            <span>${drive.replace(/\\$/, '')}</span>
        `;
        node.addEventListener('click', () => {
            loadDirectory(drive);
        });
        fileTreeEl.appendChild(node);
    });
}

// 载入目录
// 返回 Promise：载入完成（无论成功失败）后 resolve，供"定位到文件"等流程串接
function loadDirectory(dirPath = null) {
    return window.pywebview.api.list_directory(dirPath).then(res => {
        if (!res.success) {
            setFilePathDisplay(res.message || tr('status.loadFailedBare'));
            renderFileTree([]);
            return;
        }

        currentDir = dirPath;
        setFilePathDisplay(dirPath || tr('sidebar.root'));
        renderFileTree(res.files);
    });
}

// 从目录打开文件
function openFileFromPath(filePath) {
    window.pywebview.api.read_file_by_path(filePath).then(res => {
        if (res.success) {
            openFileInTab(res.path, res.name, res.content);
            setStatus(tr('status.opened', { path: res.path }));
            return;
        }
        // 文件在 IDE 开着的时候被删掉了：把这条死记录摘掉，别一直挂在最近打开里
        if (res.notFound) {
            if (window.Cretaceous && window.Cretaceous.Pages) {
                window.Cretaceous.Pages.dropRecentFile(filePath);
            }
            setStatus(tr('status.fileGone', { path: filePath }), true);
            return;
        }
        setStatus(tr('status.openFailed', { msg: res.message }), true);
    }).catch(err => {
        // 兜底：桥接层出异常也不能变成控制台里的 Uncaught (in promise)
        console.error('[open] read_file_by_path 失败', err);
        setStatus(tr('status.openFailed', { msg: err }), true);
    });
}

// 路径太长时省略中间：留住开头的盘符和结尾的目录名，比单纯截尾有用得多。
// 能用元素实际宽度估算最多放几个字符，侧栏拖宽后也大致跟着变。
function shortPathForDisplay(path, el) {
    if (!path) return '';
    const width = (el && el.clientWidth) || 160;
    const max = Math.max(14, Math.floor(width / 6.2) - 1);
    if (path.length <= max) return path;
    const keepTail = Math.max(8, Math.ceil((max - 3) * 0.55));
    const keepHead = Math.max(4, max - 3 - keepTail);
    return path.slice(0, keepHead) + '...' + path.slice(-keepTail);
}

// 统一写文件路径条：正向显示省略版，title 里留全路径
function setFilePathDisplay(text) {
    filePathDisplay.textContent = shortPathForDisplay(text, filePathDisplay);
    filePathDisplay.title = text || '';
}

/* ==========================================================================
 * 在文件浏览器中定位文件
 * --------------------------------------------------------------------------
 * 文件树是单层导航（点目录就整片替换），所以"定位"= 切到文件所在目录 + 把
 * 那一行高亮一下，不需要逐级展开的逻辑。
 * ========================================================================== */

// 折叠状态下的定位等于白做，先展开左栏
function ensureLeftSidebarVisible() {
    if (!leftSidebar) return;
    if (leftSidebar.classList.contains('collapsed')) {
        leftSidebar.classList.remove('collapsed');
        if (toggleLeftBtn) toggleLeftBtn.classList.add('active');
    }
}

// 高亮目录列表里的某一行，两秒后淡掉
function highlightFileNode(filePath) {
    const nodes = fileTreeEl.querySelectorAll('.file-node');
    let target = null;
    for (let i = 0; i < nodes.length; i++) {
        if (nodes[i].dataset.path === filePath) { target = nodes[i]; break; }
    }
    if (!target) return;

    target.classList.add('file-node-revealed');
    if (target.scrollIntoView) target.scrollIntoView({ block: 'nearest' });
    setTimeout(function () {
        target.classList.remove('file-node-revealed');
    }, 1800);
}

// 在文件浏览器里显示某个文件
function revealInTree(filePath) {
    if (!filePath) return;
    const parent = getParentDir(filePath);
    if (!parent) return;

    ensureLeftSidebarVisible();
    loadDirectory(parent).then(function () {
        highlightFileNode(filePath);
    }).catch(function () { /* 列目录失败时浏览器已经把错误写到路径条上了 */ });
}

// 更新工作区显示条
function updateWorkspaceDisplay(path) {
    const el = document.getElementById('workspace-path-text');
    el.textContent = path ? shortPathForDisplay(path, el) : tr('sidebar.notSet');
    el.title = path || '';
    // 工作区变了，快速打开的文件索引也失效
    if (window.Cretaceous && window.Cretaceous.QuickOpen) window.Cretaceous.QuickOpen.invalidate();
}

