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
    });
}

// 全部加入补全
function selectAllPackages() {
    allPackages.forEach(pkg => {
        if (!selectedPackages.has(pkg)) {
            selectedPackages.add(pkg);
            if (!packageSymbolCache[pkg]) loadEnvSymbols(pkg, null);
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
        if (!packageSymbolCache[pkg]) loadEnvSymbols(pkg, null);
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

function loadEnvSymbols(pkg, container) {
    window.pywebview.api.env_list_symbols(pkg).then(res => {
        if (!res.success) return;
        // 存入内存缓存，供补全使用（不依赖DOM）
        packageSymbolCache[pkg] = res.symbols.map(s => s.name);

        // 渲染DOM（仅展开时显示）
        if (container) {
            container.innerHTML = '';
            res.symbols.forEach(sym => {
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
        rebuildAutoCompleteCache();
    });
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

