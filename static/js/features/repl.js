/* ==========================================================================
 * Cretaceous — REPL 会话 / 启动选择弹窗
 *
 * 本文件是普通脚本，没有 IIFE，
 * 与 app-state.js / app-utils.js / features/*.js 共享同一个全局作用域：
 * 全局变量和函数在其它文件里可以直接用，不需要 import。
 * ========================================================================== */

/* REPL多标签管理 */
function renderReplTabs() {
    const container = document.getElementById('repl-tabs');
    container.innerHTML = '';
    Object.keys(replSessions).forEach(id => {
        const el = document.createElement('div');
        el.className = 'tab' + (id === activeReplId ? ' active' : '');
        el.innerHTML = `<span>${id}</span><span class="tab-close">×</span>`;
        el.addEventListener('click', () => switchReplSession(id));
        el.querySelector('.tab-close').addEventListener('click', (e) => {
            e.stopPropagation();
            closeReplSession(id);
        });
        container.appendChild(el);
    });
}

function switchReplSession(id) {
    if (!replSessions[id]) return;
    activeReplId = id;
    // 切换输出显示
    const outputEl = document.getElementById('repl-output');
    outputEl.innerHTML = replSessions[id].output;
    outputEl.scrollTop = outputEl.scrollHeight;
    // 同步输入框状态
    const ready = replSessions[id].status === 'ready';
    document.getElementById('repl-input').disabled = !ready;
    document.getElementById('run-btn').disabled = !ready;
    document.getElementById('repl-copy-btn').disabled = !ready;
    document.getElementById('repl-paste-btn').disabled = !ready;
    renderReplTabs();
    // 通知后端切换活动会话
    window.pywebview.api.set_active_session(id);
    // 切换会话后刷新环境浏览器
    loadEnvPackages();
    // 根据会话能力显示/隐藏 ASDF 面板
    const capabilities = replSessions[id]?.capabilities || [];
    const asdfSection = document.getElementById('asdf-section');
    if (asdfSection) {
        asdfSection.style.display =
            capabilities.includes('asdf') ? 'block' : 'none';
    }
    if (capabilities.includes('asdf')) {
        loadAsdfSystems();
    }
    applyEditorProfile();
}

function appendReplOutput(id, text, isError = false) {
    if (!replSessions[id]) return;
    const line = document.createElement('div');
    line.textContent = text;
    if (isError) line.classList.add('error');
    // 追加到缓存
    const wrapper = document.createElement('div');
    wrapper.appendChild(line);
    replSessions[id].output += wrapper.innerHTML;
    // 活动会话同步刷新显示
    if (id === activeReplId) {
        const outputEl = document.getElementById('repl-output');
        outputEl.appendChild(line);
        outputEl.scrollTop = outputEl.scrollHeight;
    }

}

function closeReplSession(id) {
    showConfirm(tr('confirm.stopRepl', { name: id }), () => {
        window.pywebview.api.stop_session(id).then(res => {
            if (res.success) {
                delete replSessions[id];
                if (activeReplId === id) {
                    const remaining = Object.keys(replSessions);
                    activeReplId = remaining[0] || null;
                    const outputEl = document.getElementById('repl-output');
                    outputEl.innerHTML = activeReplId ? replSessions[activeReplId].output : '';
                }
                renderReplTabs();
            }
        });
    });
}

/* 没有可用解释器时的空状态 */
function renderReplSelectEmpty(container) {
    const box = document.createElement('div');
    box.className = 'repl-select-empty';

    const title = document.createElement('div');
    title.className = 'repl-select-empty-title';
    title.textContent = tr('replSelect.none');

    const hint = document.createElement('div');
    hint.className = 'repl-select-empty-hint';
    hint.textContent = tr('replSelect.noneHint');

    const btn = document.createElement('button');
    btn.className = 'tool-btn repl-select-empty-btn';
    btn.textContent = tr('replSelect.downloadSbcl');
    btn.addEventListener('click', () => {
        window.pywebview.api.open_external_url('https://www.sbcl.org/platform-table.html');
    });

    box.appendChild(title);
    box.appendChild(hint);
    box.appendChild(btn);
    container.appendChild(box);
}

/* 启动REPL选择弹窗 */
function showReplSelectDialog() {
    window.pywebview.api.get_available_interpreters().then(list => {
        const listEl = document.getElementById('repl-select-list');
        listEl.innerHTML = '';

        if (!list.length) {
            renderReplSelectEmpty(listEl);
            document.getElementById('repl-select-modal').classList.add('show');
            return;
        }

        list.forEach(item => {
            const fullName = `${item.language}_${item.interpreter}`;
            const running = !!replSessions[fullName];
            const el = document.createElement('div');
            el.className = 'repl-select-item' + (running ? ' disabled' : '');
            el.innerHTML = `
                <div>
                    <div>${item.description}</div>
                    <div class="repl-select-status ${running ? 'running' : ''}">
                        ${running ? tr('replSelect.alreadyRunning') : item.path}
                    </div>
                </div>
                ${!running ? '<span>▶</span>' : ''}
            `;
            if (!running) {
                el.addEventListener('click', () => {
                    startReplSession(fullName);
                    closeReplSelectDialog();
                });
            }
            listEl.appendChild(el);
        });
        document.getElementById('repl-select-modal').classList.add('show');
    });
}

function closeReplSelectDialog() {
    document.getElementById('repl-select-modal').classList.remove('show');
}

function startReplSession(fullName) {
    window.pywebview.api.start_repl(fullName).then(res => {
        if (res.success) {
            if (!replSessions[fullName]) {
                const interpreterInfo = availableInterpretersMap[fullName] || {};
                replSessions[fullName] = {
                    output: '',
                    status: 'ready',
                    capabilities: interpreterInfo.capabilities || []
                };
                appendReplOutput(fullName, ';; REPL session started\n');
            }
            switchReplSession(fullName);
            setStatus(tr('status.replStarted', { name: fullName }));
        } else {
            setStatus(tr('status.startFailed', { msg: res.message }), true);
        }
    });
}

