/* ==========================================================================
 * Cretaceous — 新建 / 重命名 / 文件选择弹窗
 *
 * 本文件是普通脚本，没有 IIFE，
 * 与 app-state.js / app-utils.js / features/*.js 共享同一个全局作用域：
 * 全局变量和函数在其它文件里可以直接用，不需要 import。
 * ========================================================================== */

/* 新建弹窗 */

// 显示弹窗
function showCreateModal(title, callback) {
    document.getElementById('create-modal-title').textContent = title;
    document.getElementById('create-modal-path').textContent = tr('create.in', { path: currentDir || tr('sidebar.root') });
    const input = document.getElementById('create-modal-input');
    input.value = '';
    modalCallback = callback;
    document.getElementById('create-modal').classList.add('show');
    input.focus();
}

// 关闭弹窗
function closeCreateModal() {
    document.getElementById('create-modal').classList.remove('show');
    modalCallback = null;
}

// 创建文件
function createFile() {
    showCreateModal(tr('create.titleFile'), (name) => {
        const parent = currentDir || workspacePath;
        window.pywebview.api.create_file(parent, name).then(res => {
            if (res.success) {
                loadDirectory(currentDir);
                setStatus(tr('status.fileCreated', { name: name }));
                // 新建后自动打开到编辑器
                const fullPath = parent.endsWith('\\') || parent.endsWith('/')
                    ? parent + name
                    : parent + (parent.includes('\\') ? '\\' : '/') + name;
                openFileFromPath(fullPath);
            } else {
                setStatus(tr('status.createFailed', { msg: res.message }), true);
            }
        });
    });
}

// 创建目录
function createFolder() {
    showCreateModal(tr('create.titleFolder'), (name) => {
        window.pywebview.api.create_directory(currentDir, name).then(res => {
            if (res.success) {
                loadDirectory(currentDir);
                setStatus(tr('status.folderCreated', { name: name }));
            } else {
                setStatus(tr('status.createFailed', { msg: res.message }), true);
            }
        });
    });
}

/* 文件/目录选择弹窗 */

// 显示文件/目录选择弹窗
function showFileSelectDialog(title, mode, callback, defaultName = '') {
    fileSelectMode = mode;
    fileSelectCallback = callback;
    fileSelectSelectedPath = null;
    document.getElementById('file-select-title').textContent = title;
    // 保存模式显示文件名输入框
    const saveRow = document.getElementById('file-save-name-row');
    if (mode === 'save') {
        saveRow.style.display = 'block';
        document.getElementById('file-save-name-input').value = defaultName;
    } else {
        saveRow.style.display = 'none';
    }
    // 初始定位到工作区
    fileSelectCurrentDir = workspacePath;
    loadFileSelectList(workspacePath);
    document.getElementById('file-select-modal').classList.add('show');
}

// 关闭文件/目录选择弹窗
function closeFileSelectDialog() {
    document.getElementById('file-select-modal').classList.remove('show');
    fileSelectCallback = null;
}

// 加载文件选择列表
function loadFileSelectList(dirPath) {
    fileSelectSelectedPath = null;
    window.pywebview.api.list_directory(dirPath).then(res => {
        if (!res.success) {
            document.getElementById('file-select-path').textContent = res.message || tr('status.loadFailedBare');
            renderFileSelectList([]);
            return;
        }
        fileSelectCurrentDir = normalizeDrivePath(dirPath);
        document.getElementById('file-select-path').textContent = fileSelectCurrentDir || tr('sidebar.root');
        renderFileSelectList(res.files);
        document.getElementById('file-select-up').disabled = false
    });
}

// 渲染文件选择列表
function renderFileSelectList(files) {
    const listEl = document.getElementById('file-select-list');
    listEl.innerHTML = '';
    const items = fileSelectMode === 'folder' ? files.filter(f => f.is_dir) : files;

    if (items.length === 0) {
        listEl.innerHTML = '<p style="padding: 10px; color: var(--text-muted);">' + tr('sidebar.empty') + '</p>';
        return;
    }

    items.forEach(file => {
        const item = document.createElement('div');
        item.className = `file-select-item ${file.is_dir ? 'dir' : 'file'}`;
        item.dataset.path = file.path;
        item.innerHTML = `
            <span class="file-node-icon">${file.is_dir ? '▸' : '•'}</span>
            <span>${file.name}</span>
        `;
        item.addEventListener('click', () => {
            if (file.is_dir) {
                if (fileSelectMode === 'folder') {
                    listEl.querySelectorAll('.file-select-item').forEach(i => i.classList.remove('selected'));
                    item.classList.add('selected');
                    fileSelectSelectedPath = file.path;
                } else {
                    loadFileSelectList(file.path);
                }
            } else {
                listEl.querySelectorAll('.file-select-item').forEach(i => i.classList.remove('selected'));
                item.classList.add('selected');
                fileSelectSelectedPath = file.path;
            }
        });
        item.addEventListener('dblclick', () => {
            if (file.is_dir) {
                loadFileSelectList(file.path);
            } else if (fileSelectCallback) {
                fileSelectSelectedPath = file.path;
                fileSelectCallback(fileSelectSelectedPath);
                closeFileSelectDialog();
            }
        });
        listEl.appendChild(item);
    });
}

// 渲染盘符选择列表
function renderDriveList(drives) {
    const listEl = document.getElementById('file-select-list');
    listEl.innerHTML = '';
    drives.forEach(drive => {
        const item = document.createElement('div');
        item.className = 'file-select-item dir';
        item.dataset.path = drive;
        item.innerHTML = `
            <span class="file-node-icon">🖴</span>
            <span>${drive.replace(/\\$/, '')}</span>
        `;
        // 单击选中盘符
        item.addEventListener('click', () => {
            listEl.querySelectorAll('.file-select-item').forEach(i => i.classList.remove('selected'));
            item.classList.add('selected');
            fileSelectSelectedPath = drive;
        });
        // 双击进入盘符根目录
        item.addEventListener('dblclick', () => {
            loadFileSelectList(drive);
        });
        listEl.appendChild(item);
    });
}

// 加载盘符选择界面
function loadDriveSelectList() {
    window.pywebview.api.get_available_drives().then(res => {
        if (!res.success) return;
        fileSelectCurrentDir = DRIVES_VIEW;
        fileSelectSelectedPath = null;
        document.getElementById('file-select-path').textContent = tr('sidebar.myComputer');
        renderDriveList(res.drives);
        document.getElementById('file-select-up').disabled = true;
    });
}

