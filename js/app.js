import { setLanguage, getLanguage, t, tr } from './i18n.js';
import { loadData, saveData, clearData, snapshotNetWorth, normalize } from './storage.js';
import { listAssets, getAsset, createAsset, updateAsset, deleteAsset, defaultAssetName } from './assets.js';
import { listLiabilities, getLiability, createLiability, updateLiability, deleteLiability, projectLiability, totalLiabilities } from './liabilities.js';
import { refreshPortfolioHoldings, loadCatalog, loadFeed, quoteFromFeed, searchCatalog, lookupSymbol, isSecurityNumber, normalizeSymbol } from './market.js';
import { projectAsset, computeTargetForecast, getAssetCurrentValue, computeRequiredMonthly, fiAnalysis, portfolioOutlook, ASSET_CLASSES } from './calculations.js';
import { trackRate } from './reviews.js';
import { renderProjectionChart, renderAllocationChart, renderHistoryChart, renderBarChart } from './charts.js';
import { formatCurrency } from './utils.js';
import { generateInsights } from './insights.js';
import { buildDemoData } from './demo.js';
import { renderDashboard, buildAllocationSlices } from '../templates/dashboard.js';
import { renderProduct, holdingEditRow, portfolioSlices, renderOutlook } from '../templates/product.js';
import { renderLiability } from '../templates/liability.js';
import { renderTypePicker } from '../templates/type-picker.js';
import { renderPlanning, renderTargetResult, renderFiResult, renderPensionResult, renderDebtResult, feeBars } from '../templates/planning.js';
import { renderQuickUpdate } from '../templates/update.js';
import { renderSettings } from '../templates/settings.js';
import { renderSimulator, renderAccordionBody } from '../templates/simulator.js';
import {
  initSimulator, getSimHorizon, setSimHorizon,
  setOverride, resetOverride,
  isAccordionOpen, toggleAccordion,
  projectWithOverrides, buildSimDatasets,
  baselineTotal, scenarioTotal,
  baselineMonthly, scenarioMonthly,
  baselineAvgReturn, scenarioAvgReturn,
} from './simulator.js';

const app = document.getElementById('app');
const PRIMARY = () => document.documentElement.getAttribute('data-theme') === 'dark' ? '#338ced' : '#257de0';
const NEUTRAL = '#8c8c8c';

let _allocMode = 'type';
let _holdingsMode = 'holding';
let _dashHorizon = 240;
let _dashChart = 'forecast';
let _lastBase = null;

function navigate(hash) { window.location.hash = hash; }

function currentRoute() {
  const hash = window.location.hash || '#dashboard';
  const hashPath = hash.replace('#', '').split('?')[0];
  const [base, param] = hashPath.split('/');
  const queryStr = hash.includes('?') ? hash.split('?')[1] : '';
  return { base: base || 'dashboard', param, type: new URLSearchParams(queryStr).get('type') };
}

// ─── Shell ────────────────────────────────────────────────────────
const NAV_ITEMS = () => [
  { key: 'dashboard', icon: '🏠', label: tr('סקירה', 'Overview') },
  { key: 'planning',  icon: '🧭', label: tr('תכנון', 'Planning') },
  { key: 'add',       icon: '＋', label: tr('הוספה', 'Add'), hash: '#product/new', isAdd: true },
  { key: 'update',    icon: '🔄', label: tr('עדכון', 'Update') },
  { key: 'simulator', icon: '🎛️', label: tr('סימולטור', 'Simulator') },
];

function renderShell(active) {
  const items = NAV_ITEMS();
  const link = (it, cls) => {
    const isActive = active === it.key || (it.isAdd && active === 'product' && /new/.test(location.hash));
    return `<a href="${it.hash || '#' + it.key}" class="${cls}${isActive ? ' active' : ''}${it.isAdd ? ' is-add' : ''}" ${isActive ? 'aria-current="page"' : ''}>
      <span class="nav-ico" aria-hidden="true">${it.icon}</span><span class="nav-txt">${it.label}</span></a>`;
  };
  return `
    <a class="skip-link" href="#main">${tr('דלג לתוכן', 'Skip to content')}</a>
    <header class="topbar">
      <a href="#dashboard" class="brand" dir="ltr" aria-label="MyWealth">
        <span class="brand-mark" aria-hidden="true">◆</span> My<span>Wealth</span>
      </a>
      <nav class="topnav" aria-label="${tr('ניווט ראשי', 'Main navigation')}">
        ${items.filter(i => !i.isAdd).map(i => link(i, 'topnav-link')).join('')}
      </nav>
      <div class="topbar-actions">
        <button type="button" class="btn btn-primary btn-sm hide-mobile" onclick="window.__navigate('#product/new')">${t('nav.addAsset')}</button>
        <a href="#settings" class="icon-btn${active === 'settings' ? ' active' : ''}" aria-label="${tr('הגדרות', 'Settings')}" title="${tr('הגדרות', 'Settings')}">⚙️</a>
      </div>
    </header>
    <nav class="bottomnav" aria-label="${tr('ניווט ראשי', 'Main navigation')}">
      ${items.map(i => link(i, 'bottomnav-link')).join('')}
    </nav>`;
}

function mount(html, active) {
  app.innerHTML = renderShell(active) + `<main id="main" tabindex="-1">${html}</main><div id="toast" class="toast" role="status" aria-live="polite"></div>`;
}

function toast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), 2600);
}

// ─── Data helpers ─────────────────────────────────────────────────
function insightsFor(data) {
  return generateInsights({ assets: data.assets, liabilities: data.liabilities, settings: data.settings, history: data.history });
}

/** Net worth projection: assets minus liability balances, by month. */
function buildNetSeries(months) {
  const data = loadData();
  const map = {};
  data.assets.forEach(a => projectAsset(a, months).forEach(p => { map[p.month] = (map[p.month] || 0) + p.value; }));
  const assetsSeries = Object.entries(map).map(([m, v]) => ({ x: +m, y: v })).sort((a, b) => a.x - b.x);
  if (!data.liabilities.length) return { assets: assetsSeries, net: null };
  const lmap = {};
  data.liabilities.forEach(l => projectLiability(l, months, data.settings.inflationRate || 0).forEach(p => { lmap[p.month] = (lmap[p.month] || 0) + p.value; }));
  const net = assetsSeries.map(p => ({ x: p.x, y: p.y - (lmap[p.x] || 0) }));
  return { assets: assetsSeries, net };
}

function renderGlobalChart(months) {
  const { assets, net } = buildNetSeries(months);
  if (!assets.length) return;
  const ds = net
    ? [
        { label: tr('שווי נקי', 'Net worth'), data: net, color: PRIMARY(), fill: true, width: 2.5 },
        { label: tr('נכסים', 'Assets'), data: assets, color: NEUTRAL, dashed: true, width: 1.5 },
      ]
    : [{ label: tr('נכסים', 'Assets'), data: assets, color: PRIMARY(), fill: true, width: 2.5 }];
  renderProjectionChart('chart-global', ds, { months });
}

// ─── Router ───────────────────────────────────────────────────────
function route() {
  const { base, param, type } = currentRoute();
  if (base !== _lastBase && base !== 'simulator') _simActive = false;
  const changed = base !== _lastBase || base === 'product' || base === 'liability';
  _lastBase = base;

  if (base === 'dashboard') {
    const pre = loadData();
    const totalA = pre.assets.reduce((s, a) => s + getAssetCurrentValue(a), 0);
    const totalL = totalLiabilities(pre.liabilities);
    if (pre.assets.length || pre.liabilities.length) snapshotNetWorth(totalA - totalL, { assets: Math.round(totalA), liabilities: Math.round(totalL) });
    const data = loadData();
    mount(renderDashboard({ ...data, insights: insightsFor(data), allocMode: _allocMode, horizon: _dashHorizon, chartMode: _dashChart }), 'dashboard');
    if (document.getElementById('chart-global')) renderGlobalChart(_dashHorizon);
    const slices = buildAllocationSlices(data.assets, _allocMode);
    if (slices.length) renderAllocationChart('chart-allocation', slices, {
      onClick: _allocMode === 'asset' ? (i) => slices[i]?.hash && navigate(slices[i].hash) : undefined,
    });
    if (document.getElementById('chart-history')) renderHistoryChart('chart-history', data.history, { color: PRIMARY() });

  } else if (base === 'product') {
    if (param === 'new' && !type) { mount(renderTypePicker(), 'add'); }
    else {
      const assetId = param === 'new' ? null : param;
      mount(renderProduct(assetId, type, { settings: loadData().settings, holdingsMode: _holdingsMode }), assetId ? 'dashboard' : 'add');
      if (type === 'portfolio' || getAsset(assetId)?.type === 'portfolio') warmSearch();
      const asset = assetId ? getAsset(assetId) : null;
      if (asset) {
        if (asset.type === 'portfolio') { renderHoldingsDonut(asset); renderOutlookChart(asset, 10); }
        else {
          renderProductChart(asset, 240);
          if ((asset.valueHistory || []).length >= 2) renderHistoryChart('chart-asset-history', asset.valueHistory, { color: asset.color });
        }
      }
    }

  } else if (base === 'liability') {
    const id = param === 'new' ? null : param;
    if (!id && !type) { mount(renderTypePicker(), 'add'); }
    else {
      const settings = loadData().settings;
      mount(renderLiability(id, type, settings.inflationRate || 0), id ? 'dashboard' : 'add');
      const l = id ? getLiability(id) : null;
      if (l) {
        const months = 360;
        const pts = projectLiability(l, months, settings.inflationRate || 0);
        const last = pts.findIndex(p => p.value === 0);
        const cut = last > 0 ? Math.min(pts.length, last + 6) : pts.length;
        const m = pts[cut - 1]?.month || months;
        renderProjectionChart('chart-liability', [{ label: tr('יתרה', 'Balance'), data: pts.slice(0, cut).map(p => ({ x: p.month, y: p.value })), color: '#dc3c3d', fill: true }], { months: m });
      }
    }

  } else if (base === 'planning') {
    const data = loadData();
    mount(renderPlanning({ ...data, insights: insightsFor(data) }), 'planning');
    renderFiChart();
    const bars = feeBars(data.assets, data.settings);
    if (bars.length) renderBarChart('chart-fees', bars);

  } else if (base === 'update') {
    mount(renderQuickUpdate(loadData()), 'update');

  } else if (base === 'settings') {
    mount(renderSettings(loadData().settings), 'settings');
    if (_installPrompt) document.getElementById('install-btn')?.removeAttribute('hidden');

  } else if (base === 'simulator') {
    const focusedId = param || null;
    if (!_simActive) { initSimulator(loadData().settings.defaultHorizon || 20); _simActive = true; }
    mount(renderSimulator(focusedId), 'simulator');
    updateSimChart();
    listAssets().forEach(a => { if (isAccordionOpen(a.id)) updateSimMiniChart(a.id); });

  } else {
    mount(`<div class="page"><div class="card empty-mini">${tr('הדף לא נמצא', 'Page not found')} — <a href="#dashboard">${tr('לסקירה', 'Overview')}</a></div></div>`, '');
  }

  if (changed) window.scrollTo({ top: 0 });
}

function renderProductChart(asset, months) {
  const pts = projectAsset(asset, months);
  renderProjectionChart('chart-product', [{ label: asset.name, data: pts.map(p => ({ x: p.month, y: p.value })), color: asset.color, fill: true }], { months });
}

function renderHoldingsDonut(asset) {
  const slices = portfolioSlices(asset, _holdingsMode);
  if (slices.some(s => s.value > 0)) renderAllocationChart('chart-holdings', slices);
}

/** Fan chart: expected path with the 10th–90th percentile band. */
function renderOutlookChart(asset, years) {
  if (!document.getElementById('chart-outlook')) return;
  const pts = [];
  for (let y = 0; y <= years; y++) pts.push({ y, ...portfolioOutlook(asset, y) });
  const c = PRIMARY();
  renderProjectionChart('chart-outlook', [
    { label: tr('תרחיש חלש', 'Weak scenario'), data: pts.map(p => ({ x: p.y * 12, y: Math.round(p.low) })), color: NEUTRAL, width: 1, dashed: true },
    { label: tr('תרחיש חזק', 'Strong scenario'), data: pts.map(p => ({ x: p.y * 12, y: Math.round(p.high) })), color: NEUTRAL, width: 1, dashed: true, fill: '-1', fillColor: c, fillOpacity: 0.1 },
    { label: tr('צפוי', 'Expected'), data: pts.map(p => ({ x: p.y * 12, y: Math.round(p.expected) })), color: c, width: 2.5 },
  ], { months: years * 12 });
}

window.__setHoldingsMode = (mode) => {
  _holdingsMode = mode;
  document.querySelectorAll('[onclick^="window.__setHoldingsMode"]').forEach(b => {
    const on = b.getAttribute('onclick').includes(`'${mode}'`);
    b.classList.toggle('active', on); b.setAttribute('aria-pressed', on);
  });
  const asset = getAsset(currentRoute().param);
  if (!asset) return;
  const y = window.scrollY; route(); window.scrollTo({ top: y });
};

window.__setOutlook = (years, btn) => {
  btn.parentElement.querySelectorAll('.seg-btn').forEach(b => { b.classList.toggle('active', b === btn); b.setAttribute('aria-pressed', b === btn); });
  const asset = getAsset(currentRoute().param);
  if (!asset) return;
  document.getElementById('outlook-result').innerHTML = renderOutlook(asset, years);
  renderOutlookChart(asset, years);
};

// ─── Holding autocomplete (combobox) ──────────────────────────────
// Catalog `he` is the real Hebrew name only for TASE securities; for foreign ones it is a search keyword.
const displayName = it => (it.cur === 'ILA' && it.he) ? it.he : it.n;
let _catalogItems = [];
let _acFeed = null;
function warmSearch() {
  if (!_catalogItems.length) loadCatalog().then(items => { _catalogItems = items; });
  if (!_acFeed) loadFeed().then(f => { _acFeed = f; });
}

function acItems(input) {
  const q = input.value.trim();
  const res = q ? searchCatalog(_catalogItems, q, 10) : [];
  // A symbol from the watchlist: priced in the feed but not in the catalogs.
  const sym = normalizeSymbol(q);
  const fq = _acFeed?.quotes?.[sym];
  if (fq && !res.some(r => r.s === sym)) res.unshift({ s: sym, n: fq.name || sym, c: 'stock', cur: fq.currency });
  const out = res.map(it => ({ kind: 'item', it }));
  if (q && isSecurityNumber(q) && !res.some(r => r.s === normalizeSymbol(q)))
    out.push({ kind: 'manual', label: tr(`נייר מספר ${q} — הזנה ידנית של שם ושווי`, `Security #${q} — enter name & value manually`) });
  else if (q && !res.length)
    out.push({ kind: 'manual', label: tr(`"${q}" לא ברשימה — הזן שם ושווי ידנית`, `"${q}" not in list — enter name & value manually`) });
  else if (q)
    out.push({ kind: 'manual', label: tr('לא מצאת? הזן שם ושווי ידנית', 'Not here? Enter name & value manually') });
  return out;
}

function acRender(input) {
  const list = input.parentElement.querySelector('.ac-list');
  const items = acItems(input);
  input._acItems = items; input._acIndex = -1;
  if (!items.length || document.activeElement !== input) { list.hidden = true; input.setAttribute('aria-expanded', 'false'); return; }
  list.innerHTML = items.map((x, i) => x.kind === 'item'
    ? `<li role="option" id="ac-${i}" class="ac-opt" onmousedown="event.preventDefault();window.__acPick(this, ${i})">
         <span class="ac-sym ltr">${x.it.s}</span><span class="ac-name">${displayName(x.it)}</span>
         <span class="ac-cls">${acPrice(x.it)}${tr(ASSET_CLASSES[x.it.c]?.he || '', ASSET_CLASSES[x.it.c]?.en || '')}${x.it.auto && x.it.n ? ` · <span class="ltr">${x.it.n}</span>` : ''}</span></li>`
    : `<li role="option" id="ac-${i}" class="ac-opt ac-manual" onmousedown="event.preventDefault();window.__acPick(this, ${i})">✍️ ${x.label}</li>`).join('');
  list.hidden = false; input.setAttribute('aria-expanded', 'true');
}

/** Price per unit in ₪ — lets you match the fund to the unit price shown in your broker app. */
function acPrice(it) {
  const q = quoteFromFeed(_acFeed, it.s);
  if (!q?.priceILS) return '';
  const p = q.priceILS;
  return `<strong class="ltr">₪${p.toLocaleString('en-US', { maximumFractionDigits: p < 100 ? 2 : 0 })}</strong> · `;
}

window.__acInput = (input) => {
  if (!_catalogItems.length || !_acFeed) {
    Promise.all([loadCatalog(), loadFeed()]).then(([items, feed]) => { _catalogItems = items; _acFeed = feed; acRender(input); });
  }
  acRender(input);
};
window.__acClose = (input) => {
  const list = input.parentElement.querySelector('.ac-list');
  if (list) list.hidden = true;
  input.setAttribute('aria-expanded', 'false');
};
window.__acKey = (e, input) => {
  const items = input._acItems || [];
  const list = input.parentElement.querySelector('.ac-list');
  if (!items.length || list.hidden) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    input._acIndex = (input._acIndex + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    list.querySelectorAll('.ac-opt').forEach((li, i) => li.classList.toggle('active', i === input._acIndex));
    input.setAttribute('aria-activedescendant', 'ac-' + input._acIndex);
  } else if (e.key === 'Enter') {
    e.preventDefault();
    choose(input, Math.max(0, input._acIndex));
  } else if (e.key === 'Escape') { window.__acClose(input); }
};
window.__acPick = (li, i) => choose(li.closest('.ac-wrap').querySelector('input'), i);

async function choose(input, i) {
  const x = input._acItems?.[i];
  const row = input.closest('[data-holding]');
  if (!x || !row) return;
  const set = (f, v) => { const el = row.querySelector(`[data-f="${f}"]`); if (el) el.value = v ?? ''; };
  const res = row.querySelector('.he-resolved');
  window.__acClose(input);
  if (x.kind === 'manual') {
    const q = input.value.trim();
    const name = prompt(tr('שם הנייר (כפי שמופיע באפליקציה):', 'Security name:'), row.querySelector('[data-f="name"]').value || '') || q;
    set('name', name); set('cg', ''); set('assetClass', row.querySelector('[data-f="assetClass"]').value || 'manual');
    row.querySelector('.he-manual').hidden = row.querySelector('[data-f="assetClass"]').value !== 'manual';
    row.dataset.priceIls = '';
    res.innerHTML = `<span class="he-res-name">${name}</span><span class="pill">${tr('שווי ידני', 'Manual value')}</span>`;
    row.querySelector('[data-f="totalValue"]').focus();
    return;
  }
  const it = x.it;
  input.value = it.s;
  set('name', displayName(it)); set('cg', it.cg || '');
  set('assetClass', it.c); row.querySelector('.he-manual').hidden = it.c !== 'manual';
  res.innerHTML = `<span class="he-res-name">${displayName(it)}</span><span class="pill">${tr('מושך מחיר…', 'Fetching price…')}</span>`;
  row.querySelector('[data-f="quantity"]').focus();
  const { quote } = await lookupSymbol(it.s);
  if (quote?.priceILS) {
    row.dataset.priceIls = quote.priceILS;
    res.querySelector('.pill').outerHTML = `<span class="pill pill-good">${tr('מחיר', 'Price')} ${formatCurrency(quote.priceILS)}</span>`;
    window.__holdingQty(row.querySelector('[data-f="quantity"]'));
  } else {
    row.dataset.priceIls = '';
    res.querySelector('.pill').outerHTML = `<span class="pill">${tr('אין מחיר כרגע — הזן שווי', 'No price now — enter value')}</span>`;
  }
}

/** Quantity typed → value = quantity × known price. */
window.__holdingQty = (qtyInput) => {
  const row = qtyInput.closest('[data-holding]');
  const p = Number(row?.dataset.priceIls);
  const q = Number(qtyInput.value);
  if (p && q) row.querySelector('[data-f="totalValue"]').value = Math.round(p * q);
};

window.__trackChanged = (sel) => {
  const r = trackRate(sel.value, loadData().settings.currentAge);
  const el = document.getElementById('f-expectedReturn');
  if (r != null && el) el.value = r;
};

function renderFiChart() {
  const data = loadData();
  const fi = fiAnalysis(data.assets, data.settings);
  if (!fi.fiNumber || !document.getElementById('chart-fi')) return;
  const years = Math.min(50, Math.max(15, (fi.yearsToFi ?? 30) + 5));
  const series = fi.series.slice(0, years + 1);
  renderProjectionChart('chart-fi', [
    { label: tr('נכסים נזילים (ערכי היום)', 'Investable (today\'s money)'), data: series.map(p => ({ x: p.year * 12, y: p.real })), color: PRIMARY(), fill: true },
    { label: tr('יעד עצמאות כלכלית', 'FI number'), data: series.map(p => ({ x: p.year * 12, y: fi.fiNumber })), color: '#0aac23', dashed: true, width: 2 },
  ], { months: years * 12 });
}

// ─── Market prices ────────────────────────────────────────────────
let _refreshing = false;

async function refreshAsset(asset) {
  const { holdings, updated, manual } = await refreshPortfolioHoldings(asset);
  if (updated) updateAsset(asset.id, { fields: { holdings, pricesUpdatedAt: new Date().toISOString() } });
  return { updated, manual };
}

const priceMsg = (updated, manual) => updated
  ? tr(`עודכנו ${updated} ניירות${manual.length ? ` · בשווי ידני: ${manual.join(', ')}` : ''}`, `Updated ${updated}${manual.length ? ` · manual: ${manual.join(', ')}` : ''}`)
  : manual.length ? tr('אין מחיר אוטומטי לניירות האלה — השווי נשאר כפי שהזנת', 'No automatic prices for these — values kept as entered')
  : tr('לא התקבלו מחירים — בדוק חיבור לאינטרנט', 'No prices received — check your connection');

function setPriceStatus(text) {
  const el = document.getElementById('prices-status');
  if (el) el.textContent = text;
}

window.__refreshAssetPrices = async (id) => {
  const asset = getAsset(id);
  if (!asset || _refreshing) return;
  _refreshing = true;
  const btn = document.getElementById('btn-refresh-prices');
  if (btn) { btn.disabled = true; btn.textContent = tr('מעדכן…', 'Updating…'); }
  setPriceStatus(tr('מושך מחירים…', 'Fetching prices…'));
  const { updated, manual } = await refreshAsset(asset);
  _refreshing = false;
  route();
  setPriceStatus(priceMsg(updated, manual));
};

window.__refreshAllPrices = async (manual = false) => {
  if (_refreshing) return;
  const portfolios = listAssets().filter(a => a.type === 'portfolio' && (a.fields?.holdings || []).some(h => h.ticker));
  if (!portfolios.length) return;
  _refreshing = true;
  if (manual) setPriceStatus(tr('מושך מחירים…', 'Fetching prices…'));
  let total = 0; const manualAll = [];
  for (const p of portfolios) {
    const r = await refreshAsset(p);
    total += r.updated; manualAll.push(...r.manual);
  }
  const fresh = loadData(); fresh.settings.lastPriceRefresh = new Date().toISOString(); saveData(fresh);
  _refreshing = false;
  const { base } = currentRoute();
  if (manual || base === 'dashboard') route();
  if (manual) setPriceStatus(priceMsg(total, manualAll));
  else if (total) toast(tr(`מחירי שוק עודכנו (${total})`, `Market prices updated (${total})`));
};

function autoRefreshIfStale() {
  const s = loadData().settings;
  const last = s.lastPriceRefresh ? new Date(s.lastPriceRefresh).getTime() : 0;
  if (Date.now() - last > 6 * 3600 * 1000 && navigator.onLine !== false) window.__refreshAllPrices(false);
}

// ─── Global handlers (called from inline handlers in templates) ───
window.__navigate = navigate;

/** Re-render the current page without jumping to the top. */
function rerender() { const y = window.scrollY; route(); window.scrollTo({ top: y }); }

window.__setAllocMode = (mode) => { _allocMode = mode; rerender(); };
window.__setDashChart = (mode) => { _dashChart = mode; rerender(); };
window.__setHorizon = (months) => { _dashHorizon = months; rerender(); };

window.__setProductHorizon = (months, btn) => {
  btn.parentElement.querySelectorAll('.seg-btn').forEach(b => { b.classList.toggle('active', b === btn); b.setAttribute('aria-pressed', b === btn); });
  const asset = getAsset(currentRoute().param);
  if (asset) renderProductChart(asset, months);
};

function parseNumberish(v) {
  if (v === '' || v == null) return v;
  const n = Number(String(v).replace(/,/g, ''));
  return isNaN(n) ? v : n;
}

window.__saveAsset = (e, idOrNew, type) => {
  e.preventDefault();
  const form = e.target;
  if (!form.reportValidity()) return;
  const data = Object.fromEntries(new FormData(form));
  const sameType = listAssets().filter(a => a.type === type && a.id !== idOrNew).map(a => a.name);
  const name = (data.name || '').trim() || defaultAssetName(t('type.' + type), sameType);
  const icon = (data.icon || '').trim();
  delete data.name; delete data.icon;
  const fields = {};
  Object.entries(data).forEach(([k, v]) => { fields[k] = ['company', 'track', 'trackKey', 'broker', 'bank', 'fundName', 'description', 'address', 'exchange', 'maturityDate', 'liquidityDate', 'interestType', 'autoRenew'].includes(k) ? v : parseNumberish(v); });

  if (type === 'portfolio') {
    const prev = idOrNew === 'new' ? [] : (getAsset(idOrNew)?.fields?.holdings || []);
    fields.holdings = [];
    form.querySelectorAll('[data-holding]').forEach(row => {
      const get = f => row.querySelector(`[data-f="${f}"]`)?.value?.trim() ?? '';
      const ticker = get('ticker').toUpperCase();
      if (!ticker) return;
      const old = prev.find(h => h.ticker === ticker) || {};
      const quantity = Number(get('quantity')) || null;
      let totalValue = Number(get('totalValue')) || null;
      const priceILS = Number(row.dataset.priceIls) || old.priceILS || null;
      const qtyChanged = quantity !== (old.quantity ?? null);
      if (quantity && priceILS && (!totalValue || qtyChanged)) totalValue = Math.round(quantity * priceILS);
      const gainRaw = get('gainILS');
      const gainILS = gainRaw === '' ? null : Number(gainRaw);
      const { projectionMode, ...rest } = old;
      fields.holdings.push({
        ...rest,
        ticker,
        name: get('name') || old.name || ticker,
        cg: get('cg') || old.cg || '',
        quantity,
        totalValue,
        gainILS: Number.isFinite(gainILS) ? gainILS : null,
        costBasis: Number.isFinite(gainILS) && gainILS !== null && totalValue ? totalValue - gainILS : null,
        assetClass: get('assetClass') || 'manual',
        manualReturn: get('manualReturn') === '' ? 6 : Number(get('manualReturn')) || 0,
        ...(priceILS && !old.priceILS ? { priceILS } : {}),
      });
    });
  }
  let saved;
  if (idOrNew === 'new') saved = createAsset(type, name, { ...fields, icon });
  else saved = updateAsset(idOrNew, { name, ...(icon ? { icon } : {}), fields });
  toast(tr('נשמר ✓', 'Saved ✓'));
  if (type === 'portfolio' && (fields.holdings || []).some(h => h.quantity)) {
    navigate(`#product/${saved.id}`);
    setTimeout(() => window.__refreshAssetPrices(saved.id), 50);
  } else {
    navigate(idOrNew === 'new' ? '#dashboard' : `#product/${saved.id}`);
    if (idOrNew !== 'new') route();
  }
};

window.__deleteAsset = (id) => {
  if (confirm(tr('למחוק את הנכס? לא ניתן לבטל.', 'Delete this asset? This cannot be undone.'))) { deleteAsset(id); navigate('#dashboard'); }
};

window.__addHoldingRow = () => {
  const list = document.getElementById('holdings-body');
  list.insertAdjacentHTML('beforeend', holdingEditRow({}));
  list.lastElementChild?.querySelector('input')?.focus();
};

window.__saveLiability = (e, idOrNew, type) => {
  e.preventDefault();
  const form = e.target;
  if (!form.reportValidity()) return;
  const data = Object.fromEntries(new FormData(form));
  const sameType = listLiabilities().filter(l => l.type === type && l.id !== idOrNew).map(l => l.name);
  const name = (data.name || '').trim() || defaultAssetName(t('ltype.' + type), sameType);
  const icon = (data.icon || '').trim();
  const fields = {
    lender: data.lender || '',
    balance: Number(data.balance) || 0,
    interestRate: Number(data.interestRate) || 0,
    monthlyPayment: Number(data.monthlyPayment) || 0,
    endDate: data.endDate || '',
    cpiLinked: data.cpiLinked === 'true',
  };
  if (idOrNew === 'new') createLiability(type, name, fields, icon);
  else updateLiability(idOrNew, { name, ...(icon ? { icon } : {}), fields });
  toast(tr('נשמר ✓', 'Saved ✓'));
  navigate('#dashboard');
};

window.__deleteLiability = (id) => {
  if (confirm(tr('למחוק את ההתחייבות?', 'Delete this liability?'))) { deleteLiability(id); navigate('#dashboard'); }
};

window.__saveQuickUpdate = (e) => {
  e.preventDefault();
  let n = 0;
  e.target.querySelectorAll('.qu-input').forEach(inp => {
    const v = Number(inp.value);
    if (isNaN(v) || inp.value === '') return;
    const { kind, id, field } = inp.dataset;
    if (kind === 'asset') {
      const a = getAsset(id);
      if (!a) return;
      // Always save: confirming an unchanged balance still marks it as up to date.
      updateAsset(id, { fields: { [field]: v } }); n++;
    } else {
      updateLiability(id, { fields: { [field]: v } }); n++;
    }
  });
  toast(tr(`עודכנו ${n} פריטים ✓`, `${n} items updated ✓`));
  navigate('#dashboard');
};

window.__saveProfile = (e) => {
  e.preventDefault();
  const fd = Object.fromEntries(new FormData(e.target));
  const data = loadData();
  ['currentAge', 'retirementAge', 'monthlyIncome', 'monthlyExpenses', 'inflationRate', 'withdrawalRate'].forEach(k => {
    if (fd[k] !== undefined) data.settings[k] = Number(fd[k]) || 0;
  });
  if (!data.settings.retirementAge) data.settings.retirementAge = 67;
  if (!data.settings.withdrawalRate) data.settings.withdrawalRate = 4;
  saveData(data);
  toast(tr('הפרופיל נשמר ✓', 'Profile saved ✓'));
  const st = document.getElementById('profile-status');
  if (st) st.textContent = tr('נשמר', 'Saved');
};

function applyTheme(dark) {
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#111418' : '#f6f7f9');
}

window.__setDark = (dark) => {
  const data = loadData(); data.settings.darkMode = !!dark; saveData(data);
  applyTheme(!!dark); route();
};
window.__toggleDark = () => window.__setDark(!loadData().settings.darkMode);

window.__setLang = (lang) => {
  const data = loadData(); data.settings.language = lang; saveData(data);
  setLanguage(lang); route();
};
window.__toggleLang = () => window.__setLang(getLanguage() === 'he' ? 'en' : 'he');

window.__exportData = () => {
  const data = loadData();
  data.settings.lastBackup = new Date().toISOString();
  saveData(data);
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url;
  a.download = `mywealth-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
  toast(tr('קובץ הגיבוי נוצר ✓', 'Backup file created ✓'));
};

window.__importData = (input) => {
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const parsed = JSON.parse(e.target.result);
      if (!parsed.assets || !parsed.settings) { alert(tr('קובץ לא תקין — חסרים שדות assets או settings', 'Invalid file')); return; }
      if (!confirm(tr('השחזור יחליף את כל הנתונים הנוכחיים. להמשיך?', 'Restoring replaces all current data. Continue?'))) return;
      saveData(normalize(parsed));
      const s = loadData().settings;
      setLanguage(s.language); applyTheme(s.darkMode);
      toast(tr('הנתונים שוחזרו ✓', 'Data restored ✓'));
      navigate('#dashboard'); route();
    } catch { alert(tr('שגיאה בקריאת הקובץ', 'Could not read the file')); }
  };
  reader.readAsText(file);
  input.value = '';
};

window.__loadDemo = () => {
  const data = loadData();
  if ((data.assets.length || data.liabilities.length) && !confirm(tr('נתוני הדוגמה יחליפו את הנתונים הקיימים. להמשיך? (כדאי לגבות קודם)', 'Demo data replaces your current data. Continue?'))) return;
  const demo = buildDemoData(data.settings);
  saveData(normalize({ ...data, ...demo, marketCache: {} }));
  toast(tr('נטענו נתוני דוגמה', 'Demo data loaded'));
  navigate('#dashboard'); route();
};

window.__clearAll = () => {
  if (!confirm(tr('למחוק את כל הנתונים מהמכשיר? מומלץ לגבות קודם.', 'Delete all data from this device? Back up first.'))) return;
  const lang = getLanguage();
  clearData();
  const d = loadData(); d.settings.language = lang; saveData(d);
  toast(tr('כל הנתונים נמחקו', 'All data deleted'));
  navigate('#dashboard'); route();
};

window.__dismissInsight = (id) => {
  const data = loadData();
  data.settings.dismissedInsights = [...new Set([...(data.settings.dismissedInsights || []), id])];
  saveData(data); route();
};
window.__resetInsights = () => { const d = loadData(); d.settings.dismissedInsights = []; saveData(d); route(); };

// Planning inputs (FI + pension) — save and refresh the affected results in place
window.__savePlanning = () => {
  const data = loadData();
  const val = id => document.getElementById(id)?.value;
  if (val('pl-ret-exp') !== undefined) data.settings.retirementExpenses = Number(val('pl-ret-exp')) || 0;
  if (val('pl-wr') !== undefined) data.settings.withdrawalRate = Number(val('pl-wr')) || 4;
  if (val('pl-age') !== undefined) data.settings.currentAge = Number(val('pl-age')) || 0;
  if (val('pl-ret-age') !== undefined) data.settings.retirementAge = Number(val('pl-ret-age')) || 67;
  if (val('pl-factor') !== undefined) data.settings.annuityFactor = Number(val('pl-factor')) || 200;
  saveData(data);
  const fiEl = document.getElementById('fi-result');
  if (fiEl) { fiEl.innerHTML = renderFiResult(data.assets, data.settings); renderFiChart(); }
  const pEl = document.getElementById('pension-result');
  if (pEl) pEl.innerHTML = renderPensionResult(data.assets, data.settings);
};

window.__debtExtra = (v) => {
  const data = loadData();
  const el = document.getElementById('debt-result');
  if (el) el.innerHTML = renderDebtResult(data.liabilities, Number(v) || 0, data.settings.inflationRate || 0);
};

window.__saveTarget = () => {
  const mode          = document.getElementById('target-mode')?.value || 'years';
  const targetValue   = Number(document.getElementById('target-value')?.value) || 20;
  const inflationRate = Number(document.getElementById('target-inflation')?.value ?? 3) || 0;
  const targetAmount  = Number(document.getElementById('target-amount')?.value) || 0;
  const data = loadData();
  Object.assign(data.settings, { targetMode: mode, targetValue, inflationRate, targetAmount });
  saveData(data);
  const { currentAge } = data.settings;
  const forecast = computeTargetForecast(data.assets, { currentAge, targetMode: mode, targetValue, inflationRate });
  const req = targetAmount ? computeRequiredMonthly(data.assets, { targetMode: mode, targetValue, currentAge, targetAmount }) : 0;
  const el = document.getElementById('target-result');
  if (el) el.innerHTML = renderTargetResult(forecast, req, targetAmount);
};

window.__saveRebalance = (type, value) => {
  const data = loadData();
  data.settings.targetAllocation = { ...(data.settings.targetAllocation || {}), [type]: Number(value) || 0 };
  saveData(data);
  const total = data.assets.reduce((s, a) => s + getAssetCurrentValue(a), 0);
  const typeVal = data.assets.filter(a => a.type === type).reduce((s, a) => s + getAssetCurrentValue(a), 0);
  const cur = total ? typeVal / total * 100 : 0;
  const tgt = Number(value) || 0;
  const drift = cur - tgt;
  const el = document.getElementById(`rebalance-drift-${type}`);
  if (el) {
    const diff = tgt / 100 * total - typeVal;
    el.hidden = !tgt;
    el.className = 'drift drift-' + (Math.abs(drift) < 2 ? 'good' : drift > 0 ? 'warning' : 'critical');
    el.textContent = tgt ? `${drift >= 0 ? '+' : ''}${drift.toFixed(1)}% · ${diff > 0 ? tr('להוסיף', 'add') : tr('להפחית', 'reduce')} ${formatCurrency(Math.abs(diff))}` : '';
  }
  const meter = el?.closest('.rebal-row')?.querySelector('.meter');
  if (meter) {
    meter.querySelector('.meter-target')?.remove();
    if (tgt) meter.insertAdjacentHTML('beforeend', `<span class="meter-target" style="inset-inline-start:${Math.min(100, tgt)}%"></span>`);
  }
  const warn = document.getElementById('rebalance-warning');
  if (warn) {
    const sum = Object.values(data.settings.targetAllocation).reduce((s, v) => s + (Number(v) || 0), 0);
    const show = sum > 0 && Math.abs(sum - 100) > 1;
    warn.hidden = !show;
    warn.textContent = show ? tr(`סה"כ יעד: ${sum}% (צריך להיות 100%)`, `Target total: ${sum}% (should be 100%)`) : '';
  }
};

// ─── Simulator ────────────────────────────────────────────────────
let _simActive = false;

function getCurrentSimFocusedId() {
  const { base, param } = currentRoute();
  return base === 'simulator' && param ? param : null;
}

function getSimDisplayAssets() {
  const focusedId = getCurrentSimFocusedId();
  const assets = listAssets();
  return focusedId ? assets.filter(a => a.id === focusedId) : assets;
}

function updateSimImpactBar() {
  const assets = getSimDisplayAssets();
  const months = getSimHorizon();
  const sT = scenarioTotal(assets, months), dT = sT - baselineTotal(assets, months);
  const sM = scenarioMonthly(assets), dM = sM - baselineMonthly(assets);
  const sR = scenarioAvgReturn(assets), dR = sR - baselineAvgReturn(assets);
  const el = id => document.getElementById(id);
  const cls = d => 'badge sim-metric-delta ' + (d >= 0 ? 'badge-positive' : 'badge-negative');
  const dtxt = (d, isCur) => (d >= 0 ? '+' : '−') + (isCur ? formatCurrency(Math.abs(d)) : Math.abs(d).toFixed(1) + '%');
  if (el('sim-total-val'))   { el('sim-total-val').textContent = formatCurrency(sT); el('sim-total-delta').textContent = dtxt(dT, true); el('sim-total-delta').className = cls(dT); }
  if (el('sim-monthly-val')) { el('sim-monthly-val').textContent = formatCurrency(sM); el('sim-monthly-delta').textContent = dtxt(dM, true); el('sim-monthly-delta').className = cls(dM); }
  if (el('sim-return-val'))  { el('sim-return-val').textContent = sR.toFixed(1) + '%'; el('sim-return-delta').textContent = dtxt(dR, false); el('sim-return-delta').className = cls(dR); }
}

function updateSimChart() {
  const assets = getSimDisplayAssets();
  const months = getSimHorizon();
  const { baseline, scenario } = buildSimDatasets(assets, months);
  renderProjectionChart('chart-sim', [
    { label: t('sim.currentTrajectory'), data: baseline, color: NEUTRAL, dashed: true, width: 1.5 },
    { label: t('sim.scenario'), data: scenario, color: PRIMARY(), fill: true, width: 2.5, fillOpacity: 0.16 },
  ], { months });
}

function updateSimMiniChart(assetId) {
  const asset = listAssets().find(a => a.id === assetId);
  if (!asset) return;
  const months = getSimHorizon();
  const baseline = projectAsset(asset, months).map(p => ({ x: p.month, y: p.value }));
  const scenario = projectWithOverrides(asset, months).map(p => ({ x: p.month, y: p.value }));
  renderProjectionChart(`chart-sim-${assetId}`, [
    { label: t('sim.currentTrajectory'), data: baseline, color: NEUTRAL, dashed: true, width: 1.5 },
    { label: t('sim.scenario'), data: scenario, color: asset.color, fill: true, width: 2, fillOpacity: 0.15 },
  ], { months });
  const delta = (scenario.at(-1)?.y ?? 0) - (baseline.at(-1)?.y ?? 0);
  const badge = document.getElementById(`sim-delta-badge-${assetId}`);
  if (badge) {
    badge.textContent = (delta >= 0 ? '+' : '−') + formatCurrency(Math.abs(delta));
    badge.className = 'badge ' + (delta >= 0 ? 'badge-positive' : 'badge-negative');
    badge.style.display = '';
  }
}

window.__simSlider = (assetId, field, rawValue) => {
  setOverride(assetId, field, rawValue);
  const span = document.getElementById(`sim-val-${assetId}-${field}`);
  if (span) {
    const v = Number(rawValue);
    const isCurrency = field === 'monthlyContribution' || field === 'salary';
    const decimals = (field === 'managementFee' || field === 'accumulationFee') ? 2 : 1;
    span.textContent = isCurrency ? formatCurrency(v) : v.toFixed(decimals) + '%';
  }
  updateSimImpactBar();
  updateSimChart();
  if (document.getElementById(`chart-sim-${assetId}`)) updateSimMiniChart(assetId);
};

window.__simHorizon = (months) => {
  setSimHorizon(months);
  const label = document.getElementById('sim-horizon-label');
  if (label) { const y = Math.round(months / 12); label.textContent = getLanguage() === 'he' ? `${y} שנים` : `${y} Years`; }
  updateSimImpactBar();
  updateSimChart();
  listAssets().forEach(a => { if (document.getElementById(`chart-sim-${a.id}`)) updateSimMiniChart(a.id); });
};

window.__simToggle = (assetId) => {
  toggleAccordion(assetId);
  const body = document.getElementById(`sim-acc-body-${assetId}`);
  const arrow = document.querySelector(`#sim-acc-${assetId} .sim-acc-header span:last-child`);
  const isOpen = isAccordionOpen(assetId);
  if (body) body.style.display = isOpen ? '' : 'none';
  if (arrow) arrow.textContent = isOpen ? '▲' : '▼';
  document.querySelector(`#sim-acc-${assetId} .sim-acc-header`)?.setAttribute('aria-expanded', isOpen);
  if (isOpen) updateSimMiniChart(assetId);
};

window.__simReset = (assetId) => {
  resetOverride(assetId);
  if (getCurrentSimFocusedId()) { route(); return; }
  const asset = listAssets().find(a => a.id === assetId);
  if (asset) {
    const body = document.getElementById(`sim-acc-body-${assetId}`);
    if (body) { body.innerHTML = renderAccordionBody(asset); if (isAccordionOpen(assetId)) updateSimMiniChart(assetId); }
    const badge = document.getElementById(`sim-delta-badge-${assetId}`);
    if (badge) badge.style.display = 'none';
  }
  updateSimImpactBar();
  updateSimChart();
};

// ─── Help tooltips ("?") ──────────────────────────────────────────
let _helpPinned = null;
function helpBubble() {
  let el = document.getElementById('help-bubble');
  if (!el) { el = document.createElement('div'); el.id = 'help-bubble'; el.className = 'help-bubble'; el.setAttribute('role', 'tooltip'); document.body.appendChild(el); }
  return el;
}
function placeBubble(btn, el) {
  el.textContent = btn.dataset.help;
  el.style.left = '0px'; el.style.top = '0px';
  el.classList.add('show');
  const r = btn.getBoundingClientRect(), b = el.getBoundingClientRect();
  const pad = 12;
  let left = r.left + r.width / 2 - b.width / 2;
  left = Math.max(pad, Math.min(left, window.innerWidth - b.width - pad));
  let top = r.bottom + 8;
  if (top + b.height > window.innerHeight - pad) top = r.top - b.height - 8;
  el.style.left = left + 'px'; el.style.top = Math.max(pad, top) + 'px';
}
window.__help = (btn, action) => {
  const el = helpBubble();
  if (action === 'toggle') {
    if (_helpPinned === btn) { _helpPinned = null; btn.setAttribute('aria-expanded', 'false'); el.classList.remove('show', 'pinned'); return; }
    if (_helpPinned) _helpPinned.setAttribute('aria-expanded', 'false');
    _helpPinned = btn; btn.setAttribute('aria-expanded', 'true');
    placeBubble(btn, el); el.classList.add('pinned');
    return;
  }
  if (_helpPinned) return; // a pinned bubble stays until closed
  if (action === 'show') placeBubble(btn, el); else el.classList.remove('show');
};
function closeHelp() {
  if (_helpPinned) _helpPinned.setAttribute('aria-expanded', 'false');
  _helpPinned = null;
  document.getElementById('help-bubble')?.classList.remove('show', 'pinned');
}
document.addEventListener('click', (e) => { if (!e.target.closest('.help-btn')) closeHelp(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeHelp(); });
window.addEventListener('scroll', closeHelp, { passive: true });
window.addEventListener('hashchange', closeHelp);

// ─── PWA: install prompt + service worker ─────────────────────────
let _installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  _installPrompt = e;
  document.getElementById('install-btn')?.removeAttribute('hidden');
});
window.__installApp = async () => {
  if (!_installPrompt) return;
  _installPrompt.prompt();
  await _installPrompt.userChoice;
  _installPrompt = null;
  document.getElementById('install-btn')?.setAttribute('hidden', '');
};

if ('serviceWorker' in navigator && location.protocol !== 'file:' && !['localhost', '127.0.0.1'].includes(location.hostname)) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}

// ─── Init ─────────────────────────────────────────────────────────
window.addEventListener('hashchange', route);
const _initData = loadData();
setLanguage(_initData.settings.language);
applyTheme(_initData.settings.darkMode || false);
route();
setTimeout(autoRefreshIfStale, 1500);
