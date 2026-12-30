/* ==========================================================================
 * Cretaceous — 环境浏览器 / 符号 / ASDF / 调试弹窗
 *
 * 本文件是普通脚本，没有 IIFE，
 * 与 app-state.js / app-utils.js / features/*.js 共享同一个全局作用域：
 * 全局变量和函数在其它文件里可以直接用，不需要 import。
 * ========================================================================== */

/* 环境浏览器 */
function loadEnvPackages() {
    window.pywebview.api.env_list_packages().then(res => {
        if (!res.success) return;
        renderEnvPackages(res.packages);
        // 后端环境可能刚变过（代码里删了包 / 重启 REPL 重新加载），
        // 先拿勾选集和符号缓存跟新列表对一遍账，再同步符号。
        // 不做这一步的话，删掉的包会一直保持勾选，还会被反复请求符号。
        reconcileEnvPackages(res.packages);
        // 包列表刷新了，已勾选包的符号可能增减，顺手重新同步一遍
        refreshSelectedPackageSymbols();
        // KEYWORD 不在"可勾选补全"的语义里，但 :keyword 这种写法天天用，
        // 静默拉一份放着（有缓存/失败记录就直接跳过）
        requestPackageSymbols(['KEYWORD']);
    });
}

/* 包列表刷新后的对账：勾选集与符号缓存里那些"这次没出现"的包必须清掉。
   漏掉这一步的后果（三个叠在一起，就是"刷新不灵敏、多刷几次才好"）：
     * 代码里删掉的包仍然保持勾选，复选框还亮着，也还能点；
     * refreshSelectedPackageSymbols 不断向已经不存在的包要符号，每次都失败；
     * 失败包留下的旧符号继续留在缓存里参与补全。
   同名包在代码里被重新 defpackage 出来时，勾选状态照旧保留 —— 那是用户的选择。 */
function reconcileEnvPackages(packages) {
    // 空数组/异常返回时不动勾选：REPL 没连上时后端可能给个空列表
    if (!Array.isArray(packages) || !packages.length) return;

    const live = new Set(packages);
    const gone = [];
    selectedPackages.forEach(pkg => { if (!live.has(pkg)) gone.push(pkg); });
    if (!gone.length) return;

    gone.forEach(pkg => {
        selectedPackages.delete(pkg);
        if (Object.prototype.hasOwnProperty.call(packageSymbolCache, pkg)) delete packageSymbolCache[pkg];
        symbolLoadFailed.delete(pkg);
        expandedPackages.delete(pkg);
        dropQueuedSymbolRequest(pkg);
    });
    rebuildAutoCompleteCache();
}

// 丢掉某个包还在排队中的符号请求。正在请求的那一个没法取消，
// 它回来时 settle 会用 isKnownPackage() 把结果丢掉。
function dropQueuedSymbolRequest(pkg) {
    symbolQueue = symbolQueue.filter(item => {
        if (item.pkg !== pkg) return true;
        item.waiters.forEach(w => {
            if (w.resolve) { try { w.resolve(false); } catch (e) { /* 调用方自己处理 */ } }
        });
        return false;
    });
}

// 这个包还在后端列表里吗？列表还没拿到时一律当"在"，不要误删
function isKnownPackage(pkg) {
    if (pkg === 'KEYWORD') return true;                      // 关键字伪包，不在包列表里
    if (!Array.isArray(allPackages) || !allPackages.length) return true;
    return allPackages.indexOf(pkg) >= 0;
}

// 全部加入补全
function selectAllPackages() {
    symbolLoadFailed.clear(); // 用户主动全选时，允许重试此前失败的包
    allPackages.forEach(pkg => {
        if (!selectedPackages.has(pkg)) {
            selectedPackages.add(pkg);
        }
    });
    refreshPackageChecks();
    rebuildAutoCompleteCache();
    setStatus(tr('status.pkgAllAdded'));
}

// 全部移出补全
function deselectAllPackages() {
    selectedPackages.clear();
    refreshPackageChecks();
    rebuildAutoCompleteCache();
    setStatus(tr('status.pkgAllRemoved'));
}

// 切换单个包的补全勾选（右键菜单 & 点击标记都走这里）
function togglePackageSelect(pkg) {
    if (selectedPackages.has(pkg)) {
        selectedPackages.delete(pkg);
        setStatus(tr('status.pkgRemoved', { name: pkg }));
    } else {
        selectedPackages.add(pkg);
        symbolLoadFailed.delete(pkg); // 重新勾选时允许重试
        setStatus(tr('status.pkgAdded', { name: pkg }));
    }
    refreshPackageChecks();
    rebuildAutoCompleteCache();
}

// 刷新所有包的勾选标记（不重建 DOM，保留展开状态与滚动位置）
function refreshPackageChecks() {
    document.querySelectorAll('.env-package').forEach(item => {
        updatePackageCheck(item, item.dataset.package);
    });
}

// 更新单个包的勾选标记
function updatePackageCheck(item, pkg) {
    const check = item.querySelector('.env-package-check');
    if (!check) return;
    const on = selectedPackages.has(pkg);
    check.textContent = on ? '☑' : '☐';
    check.classList.toggle('checked', on);
    check.title = on
        ? tr('ctx.pkgIncluded')
        : tr('ctx.pkgExcluded');
}

function renderEnvPackages(packages) {
    const container = document.getElementById('env-package-list');
    container.innerHTML = '';

    if (!Array.isArray(packages)) {
        console.warn('Packages data is not an array:', packages);
        return;
    }
    // 保存完整列表快照（未过滤），供勾选/全选重绘使用
    allPackages = packages.slice();

    const keyword = (document.getElementById('env-search')?.value || '').trim().toUpperCase();

    packages.forEach(pkg => {
        if (keyword && !pkg.toUpperCase().includes(keyword)) return;

        const item = document.createElement('div');
        item.className = 'env-package';
        item.dataset.package = pkg;
        item.innerHTML = `
            <span class="env-package-check"></span>
            <span class="env-package-name"></span>
            <span class="env-package-arrow">▸</span>
        `;
        item.querySelector('.env-package-name').textContent = pkg;
        updatePackageCheck(item, pkg);

        const symbolList = document.createElement('div');
        symbolList.className = 'env-symbol-list';
        symbolList.dataset.package = pkg;

        // 左键：点在勾选方框上 → 切换补全范围；点其它位置 → 展开/收起符号
        item.addEventListener('click', (e) => {
            if (e.target.closest('.env-package-check')) {
                togglePackageSelect(pkg);
                return;
            }
            const arrow = item.querySelector('.env-package-arrow');
            if (symbolList.classList.contains('open')) {
                symbolList.classList.remove('open');
                arrow.textContent = '▸';
                expandedPackages.delete(pkg);
            } else {
                if (!symbolList.children.length) loadEnvSymbols(pkg, symbolList);
                symbolList.classList.add('open');
                arrow.textContent = '▾';
                expandedPackages.add(pkg);
            }
        });

        // 右键：补全范围管理菜单
        item.addEventListener('contextmenu', (e) => {
            e.stopPropagation();
            const items = [
                {
                    label: selectedPackages.has(pkg) ? tr('ctx.pkgRemove') : tr('ctx.pkgAdd'),
                    action: () => togglePackageSelect(pkg)
                },
                { divider: true },
                { label: tr('ctx.pkgAddAll'), action: selectAllPackages },
                { label: tr('ctx.pkgRemoveAll'), action: deselectAllPackages }
            ];
            showContextMenu(e, items);
        });

        container.appendChild(item);
        container.appendChild(symbolList);
    });

    const pkgCountEl = document.getElementById('pkg-count');
    if (pkgCountEl) pkgCountEl.textContent = packages.length;

    // 仅恢复用户此前手动展开过的包，不再默认展开 COMMON-LISP
    expandedPackages.forEach(pkg => {
        const item = container.querySelector(`.env-package[data-package="${pkg}"]`);
        if (!item) return;
        const listEl = item.nextElementSibling;
        if (!listEl || !listEl.classList.contains('env-symbol-list')) return;
        if (!listEl.children.length) loadEnvSymbols(pkg, listEl);
        listEl.classList.add('open');
        item.querySelector('.env-package-arrow').textContent = '▾';
    });

    rebuildAutoCompleteCache();
}

/* ===== 包符号：串行拉取队列 =====
   后端 env_query 是"一个请求一个等待槽位"的同步通道，同时发多个请求时，
   先回来的结果会被后发的请求读走，导致符号串包（现象就是只有第一个包能补全）。
   所以所有符号请求都排进这里，一次只发一个；同一个包在排队期间被多次请求
   （勾选、展开、刷新）会合并成一次网络往返。 */
let symbolQueue = [];         // [{ pkg, waiters: [{ container, resolve }] }]
let symbolLoadingItem = null; // 正在请求的那一项

function pumpSymbolQueue() {
    if (symbolLoadingItem || !symbolQueue.length) return;
    const item = symbolQueue.shift();
    symbolLoadingItem = item;

    const settle = (ok, symbols, err) => {
        symbolLoadingItem = null;

        // 请求期间这个包可能被删掉了（对账已经清过缓存和勾选）。
        // 这种结果直接丢弃，否则符号会被写回缓存、在补全里"诈尸"。
        if (ok && !isKnownPackage(item.pkg)) {
            item.waiters.forEach(w => { if (w.resolve) w.resolve(false); });
            rebuildAutoCompleteCache();
            pumpSymbolQueue();
            return;
        }

        if (ok) {
            // 存完整对象：展开渲染和补全都够用，不必再请求一次
            packageSymbolCache[item.pkg] = symbols;
            symbolLoadFailed.delete(item.pkg);
        } else {
            if (err) console.warn('[env] 拉取符号失败:', item.pkg, err);
            symbolLoadFailed.add(item.pkg);
        }
        item.waiters.forEach(w => {
            if (ok && w.container) renderEnvSymbolList(item.pkg, w.container, symbols);
            if (w.resolve) w.resolve(ok);
        });
        rebuildAutoCompleteCache();
        pumpSymbolQueue();
    };

    try {
        Promise.resolve(window.pywebview.api.env_list_symbols(item.pkg)).then(res => {
            if (!res || !res.success || !Array.isArray(res.symbols)) {
                settle(false, null, (res && res.message) || 'no data');
                return;
            }
            settle(true, res.symbols);
        }, err => settle(false, null, err));
    } catch (e) {
        settle(false, null, e);
    }
}

// 把一个包排进队列；同一个包的多次请求合并成一次
function queuePackageSymbols(pkg, container, resolve) {
    if (!pkg) {
        if (resolve) resolve(false);
        return;
    }
    if (symbolLoadingItem && symbolLoadingItem.pkg === pkg) {
        symbolLoadingItem.waiters.push({ container: container, resolve: resolve });
        return;
    }
    const queued = symbolQueue.find(it => it.pkg === pkg);
    if (queued) {
        queued.waiters.push({ container: container, resolve: resolve });
        return;
    }
    symbolQueue.push({ pkg: pkg, waiters: [{ container: container, resolve: resolve }] });
    pumpSymbolQueue();
}

// 只把"还没有缓存"的包排进队列，不等结果（补全重建时调用）
function requestPackageSymbols(pkgs) {
    (pkgs || []).forEach(pkg => {
        if (!pkg || packageSymbolCache[pkg] || symbolLoadFailed.has(pkg)) return;
        queuePackageSymbols(pkg, null, null);
    });
}

// 环境刷新后重新同步已勾选包的符号；不清旧缓存，避免补全列表短暂变空
function refreshSelectedPackageSymbols() {
    // 只同步"这次列表里还有的"包。对账已经剔掉了消失的包，
    // 这里再过滤一次是防列表还没刷新时的竞态；
    // 同时也保证不会每次刷新都去请求那些已经不存在的包。
    const pkgs = Array.from(selectedPackages).filter(isKnownPackage);
    if (!pkgs.length) {
        rebuildAutoCompleteCache();
        return;
    }
    symbolLoadFailed.clear();   // 环境刚变过，之前失败的包值得再试一次
    pkgs.forEach(pkg => queuePackageSymbols(pkg, null, null));
}

// 渲染符号列表（展开包时用）
function renderEnvSymbolList(pkg, container, symbols) {
    const list = symbols || packageSymbolCache[pkg] || [];
    container.innerHTML = '';
    list.forEach(sym => {
        const isExported = sym.exported === "true";
        const el = document.createElement('div');
        el.className = `env-symbol ${isExported ? '' : 'env-symbol-internal'}`;
        el.innerHTML = `
            <span>${sym.name}${isExported ? '' : ' <span style="font-size:10px;">[int]</span>'}</span>
            <span class="env-symbol-type">${sym.type}</span>
        `;
        el.addEventListener('click', () => showSymbolInfo(pkg, sym.name));
        container.appendChild(el);
    });
}

function loadEnvSymbols(pkg, container) {
    // 已有缓存：展开时直接渲染，不再打扰后端
    if (packageSymbolCache[pkg]) {
        if (container) renderEnvSymbolList(pkg, container);
        return Promise.resolve(true);
    }
    return new Promise(resolve => queuePackageSymbols(pkg, container, resolve));
}

function showSymbolInfo(pkg, name) {
    window.pywebview.api.env_symbol_info(pkg, name).then(res => {
        if (!res.success) return;
        const info = res.info;
        document.getElementById('symbol-info-title').textContent = info.name;

        const meta = document.getElementById('symbol-info-meta');
        meta.innerHTML = '';
        (info.types || []).forEach(t => {
            const tag = document.createElement('span');
            tag.className = 'symbol-info-tag';
            tag.textContent = t;
            meta.appendChild(tag);
        });
        const pkgTag = document.createElement('span');
        pkgTag.className = 'symbol-info-tag';
        pkgTag.textContent = 'package: ' + info.package;
        meta.appendChild(pkgTag);

        document.getElementById('symbol-info-arglist').textContent = info.arglist || '-';
        const doc = info.documentation || info.variable_doc || tr('symbol.noDoc');
        document.getElementById('symbol-info-doc').textContent = doc;

        document.getElementById('symbol-info-modal').classList.add('show');
    });
}

function closeSymbolInfo() {
    document.getElementById('symbol-info-modal').classList.remove('show');
}

/* ASDF 系统管理 */
function loadAsdfSystems() {
    window.pywebview.api.asdf_list_systems().then(res => {
        if (!res.success) {
            setStatus(tr('status.asdfListFailed', { msg: res.message || '' }), true);
            return;
        }
        asdfSystemsCache = Array.isArray(res.systems) ? res.systems : [];
        renderAsdfSystems();
    });
}

function renderAsdfSystems() {
    const container = document.getElementById('asdf-system-list');
    const countEl = document.getElementById('asdf-count');
    const keyword = document.getElementById('asdf-input').value.trim().toLowerCase();

    // 统一成 {name, loaded} 结构，兼容后端返回纯字符串的旧格式
    const items = asdfSystemsCache.map(it => typeof it === 'string'
        ? { name: it, loaded: false }
        : { name: it.name, loaded: it.loaded === 'true' || it.loaded === true });

    if (countEl) countEl.textContent = items.length;
    container.innerHTML = '';

    const visible = keyword ? items.filter(it => it.name.toLowerCase().includes(keyword)) : items;
    if (!visible.length) {
        container.innerHTML = `<div class="asdf-hint" style="padding:8px 12px;">${items.length ? tr('env.asdfNoMatch') : tr('env.asdfNoSystems')}</div>`;
        return;
    }

    visible.forEach(it => {
        const el = document.createElement('div');
        el.className = 'asdf-item' + (it.loaded ? ' loaded' : '');
        el.dataset.name = it.name;
        el.title = it.loaded ? tr('env.alreadyLoaded') : tr('env.clickToLoad');

        const nameEl = document.createElement('span');
        nameEl.className = 'asdf-name';
        nameEl.textContent = it.name;

        const stateEl = document.createElement('span');
        stateEl.className = 'asdf-state';
        stateEl.textContent = it.loaded ? tr('env.loadedBadge') : '↓';

        el.append(nameEl, stateEl);
        el.addEventListener('click', () => loadAsdfSystem(it.name, el, stateEl));
        container.appendChild(el);
    });
}

function loadAsdfSystem(name, itemEl, stateEl) {
    if (!name) return;
    if (itemEl) {
        itemEl.classList.add('loading');
        stateEl.textContent = '…';
    }
    setStatus(tr('status.asdfSysLoading', { name: name }));

    window.pywebview.api.asdf_load_system(name).then(res => {
        if (itemEl) itemEl.classList.remove('loading');

        if (res.success) {
            setStatus(tr('status.loaded', { name: name }));
            if (itemEl) {
                itemEl.classList.add('loaded');
                stateEl.textContent = tr('env.loadedBadge');
            }
            // 只刷新包列表，不重排系统列表，避免视觉上"没反应"
            loadEnvPackages();
        } else {
            setStatus(tr('status.loadFailed', { msg: res.message || name }), true);
            if (itemEl) {
                itemEl.classList.add('error');
                stateEl.textContent = '✗';
                setTimeout(() => {
                    itemEl.classList.remove('error');
                    stateEl.textContent = '↓';
                }, 2000);
            }
        }
    }).catch(err => {
        if (itemEl) itemEl.classList.remove('loading');
        setStatus(tr('status.loadFailed', { msg: err }), true);
    });
}

/* 调试错误弹窗 */
function resolveErrorRange(data) {
    if (!data) return null;

    // 首选：顶层表单定位（form_line / form_line_end 是"本次提交代码"里的行号）
    if (typeof data.form_line === 'number' && data.form_line > 0) {
        if (!execContext || !execContext.tab) return null;

        const from = execContext.startLine + data.form_line - 1;
        let to = from;
        if (typeof data.form_line_end === 'number' && data.form_line_end >= data.form_line) {
            to = execContext.startLine + data.form_line_end - 1;
        }
        const range = { from, to };

        if (execContext.tab === activeTab) {
            return range;
        }
        // 用户切到了别的标签：只记录，等切回去再画
        execContext.tab.errorRange = range;
        return null;
    }

    // 兜底：文件:行号。目前后端只在 load/ASDF 的代码上才可能有值
    const loc = (data.source_location || '').trim();
    if (!loc) return null;
    const m = loc.match(/:(\d+)(?::\d+)?\s*$/);
    if (m) {
        const n = parseInt(m[1], 10) || 0;
        return { from: n, to: n };
    }
    if (/^\d+$/.test(loc)) {
        const n = parseInt(loc, 10) || 0;
        return { from: n, to: n };
    }
    return null;
}

function showDebugModal(sessionId, data) {
    // 解析并标记错误范围
    const errRange = resolveErrorRange(data);
    if (errRange && errRange.from > 0) {
        setErrorRange(errRange.from, errRange.to);
    }

    currentDebugErrorId = data?.error_id || 'unknown';
    // 错误信息兜底
    document.getElementById('debug-error-message').textContent =
        data?.message || tr('debug.noMessage');
    // 源码位置兜底
    const formSpan = (typeof data?.form_line === 'number')
        ? (typeof data?.form_line_end === 'number' && data.form_line_end > data.form_line
            ? `form ${data.form_index} · line ${data.form_line}–${data.form_line_end}`
            : `form ${data.form_index} · line ${data.form_line}`)
        : null;
    const locText = (data?.source_location && data.source_location.trim())
        ? data.source_location
        : (formSpan || '-');
    document.getElementById('debug-source-loc').textContent = locText;
    // 调用栈兜底
    document.getElementById('debug-backtrace').textContent =
        data?.backtrace || tr('debug.noBacktrace');

    // 重启按钮渲染，空数组也不会完全空白
    const restartsContainer = document.getElementById('debug-restarts');
    restartsContainer.innerHTML = '';
    const rawRestarts = Array.isArray(data?.restarts) ? data.restarts : [];

    // 按名称去重，保留第一个
    const seen = new Set();
    const restarts = rawRestarts.filter(r => {
        if (seen.has(r.name)) return false;
        seen.add(r.name);
        return true;
    });

    if (restarts.length === 0) {
        const tip = document.createElement('span');
        tip.style.color = 'var(--text-muted)';
        tip.style.fontSize = '11px';
        tip.textContent = tr('debug.noRestarts');
        restartsContainer.appendChild(tip);
    } else {
        restarts.forEach(r => {
            const btn = document.createElement('button');
            btn.className = 'debug-restart-btn';
            btn.textContent = r?.name || tr('debug.restartLabel');
            btn.title = r?.report || '';
            btn.addEventListener('click', () => {
                window.pywebview.api.debug_action(data.error_id, r.name).then(res => {
                    if (res.success) closeDebugModal();
                });
            });
            restartsContainer.appendChild(btn);
        });
    }

    document.getElementById('debug-modal').classList.add('show');
}

function closeDebugModal() {
    document.getElementById('debug-modal').classList.remove('show');
    currentDebugErrorId = null;
}

