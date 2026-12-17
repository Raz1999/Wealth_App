/* Shared UI building blocks (return HTML strings). */
import { tr, t } from '../js/i18n.js';
import { formatCurrency, escapeHtml } from '../js/utils.js';

// Categorical palette — fixed order, CVD-validated (light / dark steps of the same hues).
const PALETTE_LIGHT = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
const PALETTE_DARK  = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
const OTHER_GRAY = '#8c8c8c';

// Each asset *type* owns a fixed slot, so a type keeps its color everywhere.
const TYPE_SLOT = { pension: 0, portfolio: 1, hashtalamut: 2, gemel: 3, kesafi: 4, checking: 5, deposit: 6, realestate: 7 };

export function isDark() {
  return typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark';
}

export function typeColor(type) {
  const slot = TYPE_SLOT[type];
  if (slot == null) return OTHER_GRAY;
  return (isDark() ? PALETTE_DARK : PALETTE_LIGHT)[slot];
}

/** Color for the n-th slice of a single-entity breakdown (e.g. holdings). Past 7 → "other" gray. */
export function sliceColor(i) {
  const p = isDark() ? PALETTE_DARK : PALETTE_LIGHT;
  return i < 7 ? p[i] : OTHER_GRAY;
}

/** Fold slices beyond `max` into one "Other" slice. */
export function foldSlices(slices, max = 7) {
  if (slices.length <= max + 1) return slices;
  const head = slices.slice(0, max);
  const rest = slices.slice(max);
  return [...head, { label: tr('אחר', 'Other'), value: rest.reduce((s, x) => s + x.value, 0), color: OTHER_GRAY, isOther: true }];
}

/**
 * Donut card: chart + HTML legend (label, value, %) that doubles as the table view.
 * slices: [{label, value, color, hash?, sub?}]
 */
export function donutBlock(canvasId, slices, { centerLabel = '', centerValue = '', emptyText = '' } = {}) {
  const total = slices.reduce((s, x) => s + x.value, 0);
  if (!total) return `<div class="empty-mini">${emptyText || tr('אין נתונים עדיין', 'No data yet')}</div>`;
  const rows = slices.map(s => {
    const pct = (s.value / total * 100);
    const tag = s.hash ? 'button' : 'div';
    const click = s.hash ? ` type="button" onclick="window.__navigate('${s.hash}')"` : '';
    return `
      <${tag} class="legend-row${s.hash ? ' is-link' : ''}"${click}>
        <span class="legend-swatch" style="background:${s.color}" aria-hidden="true"></span>
        <span class="legend-label">${escapeHtml(s.label)}${s.sub ? `<span class="legend-sub ltr-auto">${escapeHtml(s.sub)}</span>` : ''}</span>
        <span class="legend-value">${formatCurrency(s.value)}</span>
        <span class="legend-pct">${pct.toFixed(1)}%</span>
      </${tag}>`;
  }).join('');
  return `
    <div class="donut-layout">
      <div class="donut-wrap">
        <canvas id="${canvasId}" role="img" aria-label="${escapeHtml(centerLabel)} ${escapeHtml(centerValue)}"></canvas>
        <div class="donut-center" aria-hidden="true">
          <div class="donut-center-label">${escapeHtml(centerLabel)}</div>
          <div class="donut-center-value">${escapeHtml(centerValue)}</div>
        </div>
      </div>
      <div class="legend" role="table" aria-label="${tr('פירוט', 'Breakdown')}">${rows}</div>
    </div>`;
}

/**
 * "?" help button. Hover or focus shows the explanation; click pins it (works on touch).
 * The text lives in data-help and is shown in one shared floating bubble (see app.js).
 */
export function helpTip(text, label = '') {
  if (!text) return '';
  return `<button type="button" class="help-btn" data-help="${escapeHtml(text)}" aria-label="${escapeHtml(label || tr('הסבר', 'Explanation'))}"
    onmouseenter="window.__help(this,'show')" onmouseleave="window.__help(this,'hide')" onfocus="window.__help(this,'show')" onblur="window.__help(this,'hide')"
    onclick="event.stopPropagation();window.__help(this,'toggle')">?</button>`;
}

export function kpi(label, value, { sub = '', tone = '', icon = '', help = '' } = {}) {
  return `
    <div class="kpi ${tone ? 'kpi-' + tone : ''}">
      <div class="kpi-label">${icon ? `<span aria-hidden="true">${icon}</span> ` : ''}${label}${help ? ' ' + helpTip(help, label) : ''}</div>
      <div class="kpi-value">${value}</div>
      ${sub ? `<div class="kpi-sub">${sub}</div>` : ''}
    </div>`;
}

const SEVERITY_LABEL = () => ({
  high:   tr('דחוף', 'Priority'),
  medium: tr('כדאי', 'Suggested'),
  low:    tr('טיפ', 'Tip'),
  good:   tr('מצוין', 'Good'),
});

export function insightCard(i, { compact = false } = {}) {
  const label = SEVERITY_LABEL()[i.severity];
  // compact cards expand in place on click to show the full explanation
  return `
    <article class="insight insight-${i.severity}${compact ? ' is-compact' : ''}" ${compact ? `onclick="if(!event.target.closest('button,a'))this.classList.toggle('expanded')"` : ''}>
      <div class="insight-icon" aria-hidden="true">${i.icon || '💡'}</div>
      <div class="insight-main">
        <div class="insight-head">
          <span class="status-pill status-${i.severity}">${label}</span>
          <h3 class="insight-title">${escapeHtml(i.title)}</h3>
          ${helpTip(i.why, tr('למה ההמלצה הזו?', 'Why this recommendation?'))}
        </div>
        <p class="insight-body">${escapeHtml(i.body)}</p>
        <div class="insight-actions">
          ${i.action ? `<button type="button" class="btn btn-ghost btn-sm" onclick="window.__navigate('${i.action.hash}')">${escapeHtml(i.action.label)} ›</button>` : ''}
          ${compact ? `<button type="button" class="link-btn" onclick="this.closest('.insight').classList.toggle('expanded')">${tr('פרטים', 'Details')}</button>` : ''}
          ${!compact && i.severity !== 'high' ? `<button type="button" class="link-btn" onclick="window.__dismissInsight('${i.id}')">${tr('הסתר', 'Dismiss')}</button>` : ''}
        </div>
      </div>
    </article>`;
}

export function pageHeader(title, { back = null, actions = '', sub = '' } = {}) {
  return `
    <header class="page-header">
      <div class="page-header-main">
        ${back ? `<button type="button" class="icon-btn" onclick="window.__navigate('${back}')" aria-label="${tr('חזרה', 'Back')}">‹</button>` : ''}
        <div>
          <h1 class="page-title">${title}</h1>
          ${sub ? `<div class="page-sub">${sub}</div>` : ''}
        </div>
      </div>
      ${actions ? `<div class="page-header-actions">${actions}</div>` : ''}
    </header>`;
}

export function horizonControls(handler, active = 240) {
  const opts = [[60, '5'], [120, '10'], [240, '20'], [360, '30']];
  return `<div class="seg" role="group" aria-label="${tr('אופק זמן', 'Time horizon')}">
    ${opts.map(([m, l]) => `<button type="button" class="seg-btn${m === active ? ' active' : ''}" aria-pressed="${m === active}" onclick="${handler}(${m},this)">${l}${tr(' ש׳', 'Y')}</button>`).join('')}
  </div>`;
}

export function relativeDate(iso) {
  if (!iso) return '';
  const days = Math.round((Date.now() - new Date(iso)) / 86400000);
  if (days <= 0) return tr('היום', 'today');
  if (days === 1) return tr('אתמול', 'yesterday');
  if (days < 30) return tr(`לפני ${days} ימים`, `${days} days ago`);
  const months = Math.round(days / 30);
  return tr(`לפני ${months} חודשים`, `${months} months ago`);
}

export function typeLabel(type) { return t('type.' + type); }

/** Review findings (pension/fund opinion). items: [{tone,title,text,why}] */
export function reviewList(items) {
  const icon = { good: '✓', warning: '!', critical: '!', info: 'i' };
  const label = { good: tr('תקין', 'Good'), warning: tr('לשיפור', 'Improve'), critical: tr('דורש טיפול', 'Action needed'), info: tr('לידיעה', 'Note') };
  return `<ul class="review-list">${items.map(r => `
    <li class="review review-${r.tone}">
      <span class="review-icon" aria-hidden="true">${icon[r.tone]}</span>
      <div class="review-main">
        <div class="review-head"><span class="visually-hidden">${label[r.tone]}: </span><strong>${escapeHtml(r.title)}</strong>${helpTip(r.why)}</div>
        ${r.text ? `<p>${escapeHtml(r.text)}</p>` : ''}
      </div>
    </li>`).join('')}</ul>`;
}
