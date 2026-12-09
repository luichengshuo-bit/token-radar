(function () {
  'use strict';

  const D = window.RADAR || {
    as_of: '',
    source: '',
    floor_usd: 0,
    generated_rows: 0,
    watchlist_count: 0,
    candidate_count: 0,
    live_count: 0,
    total_implied_usd: 0,
    median_implied_usd: 0,
    global_multiple: 0,
    calibration: [],
    rows: [],
    live: [],
    categories: [],
    chains: []
  };

  const state = {
    q: '',
    cat: '',
    chain: '',
    tier: '',
    wl: false,
    sortKey: 'implied',
    sortDir: -1
  };

  const els = {
    prov: document.getElementById('prov'),
    modelPill: document.getElementById('model-pill'),
    statTotal: document.getElementById('stat-total'),
    statRows: document.getElementById('stat-rows'),
    statWatchlist: document.getElementById('stat-watchlist'),
    statLive: document.getElementById('stat-live'),
    calib: document.getElementById('calib'),
    q: document.getElementById('q'),
    fCat: document.getElementById('f-cat'),
    fChain: document.getElementById('f-chain'),
    fTier: document.getElementById('f-tier'),
    fWl: document.getElementById('f-wl'),
    fSort: document.getElementById('f-sort'),
    count: document.getElementById('count'),
    board: document.getElementById('board'),
    rows: document.getElementById('rows'),
    empty: document.getElementById('empty'),
    drawer: document.getElementById('drawer'),
    drawerBody: document.getElementById('drawer-body'),
    drawerClose: document.getElementById('drawer-close'),
    liveRows: document.getElementById('live-rows'),
    footerProv: document.getElementById('footer-prov')
  };

  function esc(s) {
    if (s == null) return '';
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function fmtUSD(n) {
    if (n == null || isNaN(n)) return '—';
    const abs = Math.abs(n);
    const sign = n < 0 ? '-' : '';
    if (abs >= 1e9) return sign + '$' + (abs / 1e9).toFixed(2) + 'B';
    if (abs >= 1e6) return sign + '$' + (abs / 1e6).toFixed(2) + 'M';
    if (abs >= 1e3) return sign + '$' + (abs / 1e3).toFixed(1) + 'K';
    return sign + '$' + abs.toFixed(0);
  }

  function fmtPct(x) {
    if (x == null || isNaN(x)) return '—';
    const sign = x > 0 ? '+' : '';
    return sign + (x * 100).toFixed(1) + '%';
  }

  function fmtDate(dStr) {
    if (!dStr) return '—';
    const d = new Date(dStr);
    if (isNaN(d.getTime())) return esc(dStr);
    return d.toISOString().slice(0, 10);
  }

  function debounce(fn, wait) {
    let t;
    return function (...args) {
      clearTimeout(t);
      t = setTimeout(() => fn.apply(this, args), wait);
    };
  }

  function fillHeader() {
    const provText = 'Snapshot ' + (D.as_of || '') + ' · ' + (D.source || '');
    if (els.prov) els.prov.textContent = provText;
    if (els.footerProv) els.footerProv.textContent = provText;

    if (els.modelPill) {
      const gm = typeof D.global_multiple === 'number' ? D.global_multiple.toFixed(3) : '0.000';
      const cc = D.candidate_count != null ? D.candidate_count : (D.rows ? D.rows.length : 0);
      els.modelPill.textContent = 'Global median mcap/TVL ' + gm + ' · ' + cc + ' pre-token candidates';
    }

    if (els.statTotal) els.statTotal.textContent = fmtUSD(D.total_implied_usd);
    if (els.statRows) els.statRows.textContent = (D.rows ? D.rows.length : 0) + ' ranked';
    if (els.statWatchlist) {
      const wlCount = D.watchlist_count != null ? D.watchlist_count : 0;
      els.statWatchlist.textContent = wlCount + ' / ' + wlCount + ' covered';
    }
    if (els.statLive) els.statLive.textContent = D.live_count + ' live benchmarks' + (D.live.length < D.live_count ? ' (top ' + D.live.length + ' shown)' : '');
  }

  function renderCalib() {
    if (!els.calib) return;
    const items = D.calibration || [];
    let html = '<p class="calib-caption">Category multiples are medians of live-token mcap/TVL, shrunk toward the global median (weight 10).</p>';
    html += '<div class="table-wrap"><table><thead><tr><th>Category</th><th class="num">Live n</th><th class="num">Median mcap/TVL</th><th class="num">Multiple used</th></tr></thead><tbody>';
    for (let i = 0; i < items.length; i++) {
      const c = items[i];
      const mult = typeof c.multiple === 'number' ? c.multiple.toFixed(3) : '—';
      const med = typeof c.median === 'number' ? c.median.toFixed(3) : '—';
      html += '<tr>' +
        '<td>' + esc(c.category) + '</td>' +
        '<td class="num">' + esc(c.n) + '</td>' +
        '<td class="num">' + esc(med) + '</td>' +
        '<td class="num"><strong>' + esc(mult) + '</strong></td>' +
        '</tr>';
    }
    html += '</tbody></table></div>';
    els.calib.innerHTML = html;
  }

  function fillFilterOptions() {
    if (els.fCat && D.categories) {
      let h = '<option value="">All Categories</option>';
      for (let i = 0; i < D.categories.length; i++) {
        const cat = D.categories[i];
        h += '<option value="' + esc(cat) + '">' + esc(cat) + '</option>';
      }
      els.fCat.innerHTML = h;
    }

    if (els.fChain && D.chains) {
      let h = '<option value="">All Chains</option>';
      for (let i = 0; i < D.chains.length; i++) {
        const ch = D.chains[i];
        h += '<option value="' + esc(ch) + '">' + esc(ch) + '</option>';
      }
      els.fChain.innerHTML = h;
    }

    if (els.fTier) {
      let h = '<option value="">All Tiers</option>';
      const tiers = ['S', 'A', 'B', 'C'];
      for (let i = 0; i < tiers.length; i++) {
        h += '<option value="' + tiers[i] + '">Tier ' + tiers[i] + '</option>';
      }
      els.fTier.innerHTML = h;
    }
  }

  function filteredRows() {
    const rows = D.rows || [];
    const q = state.q ? state.q.toLowerCase().trim() : '';
    const cat = state.cat;
    const chain = state.chain;
    const tier = state.tier;
    const wl = state.wl;

    const out = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (wl && !r.watchlist) continue;
      if (tier && r.tier !== tier) continue;
      if (cat && r.category !== cat) continue;
      if (chain) {
        if (!r.chains || !r.chains.includes(chain)) continue;
      }
      if (q) {
        const nameMatch = r.name && r.name.toLowerCase().includes(q);
        const slugMatch = r.slug && r.slug.toLowerCase().includes(q);
        const catMatch = r.category && r.category.toLowerCase().includes(q);
        const chainMatch = r.chains && r.chains.some(c => c.toLowerCase().includes(q));
        if (!nameMatch && !slugMatch && !catMatch && !chainMatch) continue;
      }
      out.push(r);
    }

    const key = state.sortKey;
    const dir = state.sortDir;

    const tierOrder = { S: 1, A: 2, B: 3, C: 4 };

    out.sort(function (a, b) {
      let valA, valB;

      if (key === 'rank') {
        valA = a.rank != null ? a.rank : 999999;
        valB = b.rank != null ? b.rank : 999999;
        if (valA !== valB) return (valA - valB) * dir;
      } else if (key === 'name') {
        valA = a.name || '';
        valB = b.name || '';
        const comp = valA.localeCompare(valB);
        if (comp !== 0) return comp * dir;
      } else if (key === 'tvl') {
        valA = a.tvl_usd != null ? a.tvl_usd : -1;
        valB = b.tvl_usd != null ? b.tvl_usd : -1;
        if (valA !== valB) return (valA - valB) * dir;
      } else if (key === 'implied') {
        valA = a.implied_value_usd != null ? a.implied_value_usd : -1;
        valB = b.implied_value_usd != null ? b.implied_value_usd : -1;
        if (valA !== valB) return (valA - valB) * dir;
      } else if (key === 'ratio') {
        valA = (a.implied_value_usd != null && a.tvl_usd) ? (a.implied_value_usd / a.tvl_usd) : -1;
        valB = (b.implied_value_usd != null && b.tvl_usd) ? (b.implied_value_usd / b.tvl_usd) : -1;
        if (valA !== valB) return (valA - valB) * dir;
      } else if (key === 'chg') {
        valA = a.change_7d != null ? a.change_7d : -999999;
        valB = b.change_7d != null ? b.change_7d : -999999;
        if (valA !== valB) return (valA - valB) * dir;
      } else if (key === 'tier') {
        valA = tierOrder[a.tier] || 99;
        valB = tierOrder[b.tier] || 99;
        if (valA !== valB) return (valA - valB) * dir;
        // secondary tie-break implied desc
        valA = a.implied_value_usd != null ? a.implied_value_usd : -1;
        valB = b.implied_value_usd != null ? b.implied_value_usd : -1;
        if (valA !== valB) return (valB - valA) * dir;
      }

      // stable tie-break rank asc
      const rA = a.rank != null ? a.rank : 999999;
      const rB = b.rank != null ? b.rank : 999999;
      return rA - rB;
    });

    return out;
  }

  function renderBoard() {
    const list = filteredRows();
    const totalCount = D.rows ? D.rows.length : 0;

    if (els.count) {
      els.count.textContent = 'Showing ' + list.length + ' of ' + totalCount + ' protocols';
    }

    if (els.empty) {
      if (list.length === 0) {
        els.empty.classList.remove('hidden');
      } else {
        els.empty.classList.add('hidden');
      }
    }

    if (!els.rows) return;

    let html = '';
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      const rank = r.rank != null ? r.rank : '—';
      const name = esc(r.name || r.slug);
      const slug = esc(r.slug);
      const cat = r.category ? esc(r.category) : '—';
      const wlSpan = r.watchlist ? ' <span class="wl">watchlist</span>' : '';
      
      let chainsHtml = '';
      if (r.chains && r.chains.length > 0) {
        const maxChains = 3;
        for (let c = 0; c < Math.min(r.chains.length, maxChains); c++) {
          chainsHtml += '<span class="chain-chip">' + esc(r.chains[c]) + '</span>';
        }
        if (r.chains.length > maxChains) {
          chainsHtml += '<span class="chain-chip plus">+' + (r.chains.length - maxChains) + '</span>';
        }
      } else {
        chainsHtml = '—';
      }

      const tvl = fmtUSD(r.tvl_usd);
      const implied = fmtUSD(r.implied_value_usd);

      let ratioStr = '—';
      if (r.implied_value_usd != null && r.tvl_usd && r.tvl_usd > 0) {
        ratioStr = (r.implied_value_usd / r.tvl_usd).toFixed(2) + '×';
      }

      let chgClass = '';
      let chgStr = '—';
      if (r.change_7d != null) {
        chgStr = fmtPct(r.change_7d);
        if (r.change_7d > 0) chgClass = 'pos';
        else if (r.change_7d < 0) chgClass = 'neg';
      }

      const tierStr = r.tier ? esc(r.tier) : '—';

      html += '<tr data-slug="' + slug + '" tabindex="0" role="button">' +
        '<td class="num rank-cell">' + rank + '</td>' +
        '<td class="proto-cell"><div class="proto-name"><strong>' + name + '</strong>' + wlSpan + '</div><small class="slug">' + slug + '</small></td>' +
        '<td>' + cat + '</td>' +
        '<td class="chains-cell">' + chainsHtml + '</td>' +
        '<td class="num">' + tvl + '</td>' +
        '<td class="num"><strong>' + implied + '</strong></td>' +
        '<td class="num">' + ratioStr + '</td>' +
        '<td class="num ' + chgClass + '">' + chgStr + '</td>' +
        '<td><span class="tier-pill tier-' + tierStr.toLowerCase() + '">' + tierStr + '</span></td>' +
        '</tr>';
    }

    els.rows.innerHTML = html;

    // Update sort header classes/attributes
    const thButtons = document.querySelectorAll('button.th-sort[data-key]');
    for (let i = 0; i < thButtons.length; i++) {
      const btn = thButtons[i];
      const key = btn.getAttribute('data-key');
      if (key === state.sortKey) {
        btn.classList.add('sorted');
        btn.setAttribute('aria-sort', state.sortDir === 1 ? 'ascending' : 'descending');
        btn.setAttribute('data-dir', state.sortDir === 1 ? 'asc' : 'desc');
      } else {
        btn.classList.remove('sorted');
        btn.removeAttribute('aria-sort');
        btn.removeAttribute('data-dir');
      }
    }
  }

  function renderLive() {
    if (!els.liveRows) return;
    const items = D.live || [];
    let html = '';
    for (let i = 0; i < items.length; i++) {
      const l = items[i];
      const name = esc(l.name || l.slug);
      const slug = esc(l.slug);
      const sym = esc(l.symbol || '');
      const cat = l.category ? esc(l.category) : '—';
      const tvl = fmtUSD(l.tvl_usd);
      const mcap = fmtUSD(l.mcap_usd);
      const ratio = l.ratio != null ? l.ratio.toFixed(3) + '×' : '—';

      let chainsHtml = '';
      if (l.chains && l.chains.length > 0) {
        for (let c = 0; c < Math.min(l.chains.length, 2); c++) {
          chainsHtml += '<span class="chain-chip">' + esc(l.chains[c]) + '</span>';
        }
        if (l.chains.length > 2) {
          chainsHtml += '<span class="chain-chip plus">+' + (l.chains.length - 2) + '</span>';
        }
      }

      html += '<tr>' +
        '<td><div class="proto-name"><strong>' + name + '</strong> <span class="sym">' + sym + '</span></div><small class="slug">' + slug + '</small></td>' +
        '<td>' + cat + '</td>' +
        '<td class="chains-cell">' + chainsHtml + '</td>' +
        '<td class="num">' + tvl + '</td>' +
        '<td class="num">' + mcap + '</td>' +
        '<td class="num"><strong>' + ratio + '</strong></td>' +
        '</tr>';
    }
    els.liveRows.innerHTML = html;
  }

  function applyFilters() {
    if (els.q) state.q = els.q.value;
    if (els.fCat) state.cat = els.fCat.value;
    if (els.fChain) state.chain = els.fChain.value;
    if (els.fTier) state.tier = els.fTier.value;
    if (els.fWl) state.wl = els.fWl.checked;
    renderBoard();
  }

  const debouncedApplyFilters = debounce(applyFilters, 120);

  // Wire up filter events right away
  if (els.q) els.q.addEventListener('input', debouncedApplyFilters);
  if (els.fCat) els.fCat.addEventListener('change', applyFilters);
  if (els.fChain) els.fChain.addEventListener('change', applyFilters);
  if (els.fTier) els.fTier.addEventListener('change', applyFilters);
  if (els.fWl) els.fWl.addEventListener('change', applyFilters);

  const thButtons = document.querySelectorAll('button.th-sort[data-key]');
  for (let i = 0; i < thButtons.length; i++) {
    thButtons[i].addEventListener('click', function () {
      const key = this.getAttribute('data-key');
      if (state.sortKey === key) {
        state.sortDir *= -1;
      } else {
        state.sortKey = key;
        // default descending for numerical/implied/tvl/ratio/chg, ascending for rank/name/tier
        if (key === 'rank' || key === 'name' || key === 'tier') {
          state.sortDir = 1;
        } else {
          state.sortDir = -1;
        }
      }
      renderBoard();
    });
  }

  // Initial population
  fillHeader();
  renderCalib();
  fillFilterOptions();
  renderBoard();
  renderLive();

  // Expose shared object for PART 2
  window.App = {
    R: D,
    state: state,
    els: els,
    fmtUSD: fmtUSD,
    fmtPct: fmtPct,
    esc: esc,
    applyFilters: applyFilters,
    renderBoard: renderBoard,
    openDetail: null
  };

    // --- PART 2: Backdrop, Detail Drawer, Interactions, URL Sync ---

  const backdrop = document.createElement('div');
  backdrop.className = 'backdrop';
  document.body.appendChild(backdrop);

  function getLogPct(val, minVal, maxVal) {
    if (!val || val <= minVal) return 4;
    const lMin = Math.log10(Math.max(minVal, 1));
    const lMax = Math.log10(Math.max(maxVal, 10));
    const lVal = Math.log10(Math.max(val, 1));
    const pct = ((lVal - lMin) / (lMax - lMin)) * 96 + 4;
    return Math.max(4, Math.min(100, pct));
  }

  function openDetail(slug) {
    const row = D.rows.find(r => r.slug === slug);
    if (!row) return;
    state.detailSlug = slug;

    // Build value breakdown steps
    // Steps: Base TVL -> x Category Multiple -> x Age -> x Momentum -> x Chain -> Implied Value
    const tvl = row.tvl_usd || 0;
    const mult = row.multiple || 1;
    const baseUsd = row.base_usd || (tvl * mult);
    const ageFac = row.f_age || 1;
    const momFac = row.f_mom || 1;
    const chainFac = row.f_chain || 1;
    const implied = row.implied_value_usd || 0;
    const isCapped = implied >= (tvl * 4 * 0.999);

    // Cumulative run values for bars
    const v1 = tvl;
    const v2 = baseUsd;
    const v3 = v2 * ageFac;
    const v4 = v3 * momFac;
    const v5 = implied;
    const maxBarVal = Math.max(v5, tvl * 4, 1e5);

    const step1W = getLogPct(v1, 1e3, maxBarVal);
    const step2W = getLogPct(v2, 1e3, maxBarVal);
    const step3W = getLogPct(v3, 1e3, maxBarVal);
    const step4W = getLogPct(v4, 1e3, maxBarVal);
    const step5W = getLogPct(v5, 1e3, maxBarVal);

    const stepsHtml = `
      <div class="d-breakdown">
        <h4>How the value is built</h4>
        <div class="bar-row">
          <div class="bar-label">TVL</div>
          <div class="bar-track"><div class="bar-fill" style="width:${step1W}%"></div></div>
          <div class="bar-val">${fmtUSD(tvl)}</div>
        </div>
        <div class="bar-row">
          <div class="bar-label">× Category (${esc(row.category)}, mult ${mult.toFixed(3)})</div>
          <div class="bar-track"><div class="bar-fill" style="width:${step2W}%"></div></div>
          <div class="bar-val">${fmtUSD(baseUsd)}</div>
        </div>
        <div class="bar-row">
          <div class="bar-label">× Age factor (${(row.age_years || 0).toFixed(1)} yrs tokenless)</div>
          <div class="bar-track"><div class="bar-fill" style="width:${step3W}%"></div></div>
          <div class="bar-val">${fmtUSD(v3)}</div>
        </div>
        <div class="bar-row">
          <div class="bar-label">× Momentum (7d ${fmtPct(row.change_7d)})</div>
          <div class="bar-track"><div class="bar-fill" style="width:${step4W}%"></div></div>
          <div class="bar-val">${fmtUSD(v4)}</div>
        </div>
        <div class="bar-row">
          <div class="bar-label">× Chain factor (${(row.chains || []).length} chains)</div>
          <div class="bar-track"><div class="bar-fill" style="width:${step5W}%"></div></div>
          <div class="bar-val">${fmtUSD(implied)}</div>
        </div>
        ${isCapped ? `<p class="d-note">Capped at 4x TVL.</p>` : ''}
      </div>
    `;

    const farmSteps = (row.farm_steps || []).map(s => `<li>${esc(s)}</li>`).join('');
    const farmHtml = farmSteps ? `<div class="d-farm"><h4>Farm plan</h4><ol class="farm">${farmSteps}</ol></div>` : '';

    const wlBadge = row.watchlist ? `<span class="badge badge-wl">Watchlist</span>` : '';
    const tokenStatus = row.has_token ? 'Yes — token recorded' : 'No — records no token in the snapshot';

    els.drawerBody.innerHTML = `
      <div class="d-head">
        <div class="d-title-row">
          <span class="d-rank">#${row.rank}</span>
          <h2 class="d-name">${esc(row.name)}</h2>
          ${wlBadge}
          <span class="badge tier-${row.tier}">${row.tier}</span>
        </div>
        <div class="d-sub">
          <span class="d-slug">slug: ${esc(row.slug)}</span> &bull; 
          <span class="d-cat">${esc(row.category)}</span>
        </div>
        <div class="d-implied-box">
          <div class="lbl">Implied Value</div>
          <div class="val">${fmtUSD(row.implied_value_usd)}</div>
        </div>
      </div>
      ${stepsHtml}
      ${farmHtml}
      <div class="d-meta">
        <h4>Raw Data & Metrics</h4>
        <dl class="raw">
          <dt>TVL</dt><dd>${fmtUSD(row.tvl_usd)}</dd>
          <dt>7d Change</dt><dd>${fmtPct(row.change_7d)}</dd>
          <dt>Listed</dt><dd>${esc(row.listed_at || 'not reported')}</dd>
          <dt>Chains</dt><dd>${esc((row.chains || []).join(', '))}</dd>
          <dt>Records a token</dt><dd>${tokenStatus}</dd>
          <dt>Watchlist</dt><dd>${row.watchlist ? 'Yes' : 'No'}</dd>
          <dt>Tier</dt><dd>Tier ${row.tier}</dd>
        </dl>
      </div>
    `;

    els.drawer.hidden = false;
    els.drawer.classList.add('open');
    backdrop.classList.add('open');
    els.drawerClose.focus();

    try {
      history.replaceState(null, '', '#p=' + slug);
    } catch (e) {}
  }

  function closeDetail() {
    state.detailSlug = null;
    els.drawer.classList.remove('open');
    backdrop.classList.remove('open');
    setTimeout(() => {
      if (!state.detailSlug) els.drawer.hidden = true;
    }, 200);

    try {
      history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch (e) {}
  }

  // Event Delegation for Rows
  els.rows.addEventListener('click', e => {
    const tr = e.target.closest('tr[data-slug]');
    if (!tr) return;
    openDetail(tr.getAttribute('data-slug'));
  });

  els.rows.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const tr = e.target.closest('tr[data-slug]');
    if (!tr) return;
    e.preventDefault();
    openDetail(tr.getAttribute('data-slug'));
  });

  els.drawerClose.addEventListener('click', closeDetail);
  backdrop.addEventListener('click', closeDetail);

  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      closeDetail();
    }
  });

  // Parse URL search and hash on load
  function initFromURL() {
    const params = new URLSearchParams(window.location.search);
    if (params.has('q')) {
      state.q = params.get('q');
      els.q.value = state.q;
    }
    if (params.has('cat')) {
      state.category = params.get('cat');
      els.fCat.value = state.category;
    }
    if (params.has('chain')) {
      state.chain = params.get('chain');
      els.fChain.value = state.chain;
    }
    if (params.has('tier')) {
      state.tier = params.get('tier');
      els.fTier.value = state.tier;
    }
    if (params.get('wl') === '1') {
      state.watchlistOnly = true;
      els.fWl.checked = true;
    }
    if (params.has('sort')) {
      state.sortKey = params.get('sort');
      els.fSort.value = state.sortKey;
    }

    applyFilters();

    // Check detail in query or hash
    let detailSlug = params.get('detail');
    if (!detailSlug) {
      const hash = window.location.hash;
      if (hash.startsWith('#p=')) {
        detailSlug = hash.slice(3);
      }
    }
    if (detailSlug) {
      openDetail(detailSlug);
    }
  }

  // Expose App API
  window.App.openDetail = openDetail;
  window.App.closeDetail = closeDetail;

  // Run initial URL parse
  initFromURL();

})();
