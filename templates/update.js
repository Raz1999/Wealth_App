import { t, tr } from '../js/i18n.js';
import { getAssetCurrentValue } from '../js/calculations.js';
import { valueFieldFor } from '../js/assets.js';
import { formatCurrency, escapeHtml } from '../js/utils.js';
import { pageHeader, relativeDate } from './ui.js';

const esc = v => escapeHtml(v ?? '');

function assetRow(a) {
  const field = valueFieldFor(a.type);
  const value = getAssetCurrentValue(a);
  const input = field
    ? `<div class="input-wrap has-suffix"><input type="number" inputmode="decimal" step="any" class="form-input qu-input"
         data-kind="asset" data-id="${a.id}" data-field="${field}" value="${Math.round(value)}" aria-label="${esc(a.name)}"><span class="input-suffix">₪</span></div>`
    : `<div class="qu-portfolio">
         <span class="row-value">${formatCurrency(value)}</span>
         <button type="button" class="btn btn-ghost btn-sm" onclick="window.__navigate('#product/${a.id}')">${tr('אחזקות', 'Holdings')} ›</button>
       </div>`;
  return `
    <div class="qu-row">
      <span class="row-icon" style="--c:${a.color}" aria-hidden="true">${esc(a.icon)}</span>
      <span class="row-main">
        <span class="row-title">${esc(a.name)}</span>
        <span class="row-sub">${t('type.' + a.type)} · ${relativeDate(a.updatedAt)}</span>
      </span>
      ${input}
    </div>`;
}

function liabilityRow(l) {
  return `
    <div class="qu-row">
      <span class="row-icon" style="--c:var(--critical)" aria-hidden="true">${esc(l.icon)}</span>
      <span class="row-main">
        <span class="row-title">${esc(l.name)}</span>
        <span class="row-sub">${t('ltype.' + l.type)} · ${relativeDate(l.updatedAt)}</span>
      </span>
      <div class="input-wrap has-suffix"><input type="number" inputmode="decimal" step="any" class="form-input qu-input"
        data-kind="liability" data-id="${l.id}" data-field="balance" value="${Math.round(l.fields?.balance || 0)}" aria-label="${esc(l.name)}"><span class="input-suffix">₪</span></div>
    </div>`;
}

export function renderQuickUpdate({ assets, liabilities }) {
  const hasPortfolio = assets.some(a => a.type === 'portfolio' && (a.fields?.holdings || []).length);
  return `
    <div class="page">
      ${pageHeader(tr('עדכון חודשי מהיר', 'Quick monthly update'), {
        sub: tr('עדכן יתרות במסך אחד — כל עדכון נשמר בהיסטוריה של הנכס', 'Update all balances on one screen — each update is saved to history'),
      })}
      ${hasPortfolio ? `
      <section class="card callout row-between">
        <span>📈 ${tr('תיקי השקעות מתעדכנים לפי מחירי שוק', 'Portfolios update from market prices')}</span>
        <button type="button" class="btn btn-ghost btn-sm" onclick="window.__refreshAllPrices(true)">↻ ${tr('רענן את כל המחירים', 'Refresh all prices')}</button>
      </section>
      <div id="prices-status" class="status-line" role="status" aria-live="polite"></div>` : ''}

      <form class="card form-card" onsubmit="window.__saveQuickUpdate(event)">
        ${assets.length ? `<h2 class="subhead">${tr('נכסים', 'Assets')}</h2>${assets.map(assetRow).join('')}` : ''}
        ${liabilities.length ? `<h2 class="subhead">${tr('התחייבויות', 'Liabilities')}</h2>${liabilities.map(liabilityRow).join('')}` : ''}
        ${!assets.length && !liabilities.length ? `<div class="empty-mini">${tr('אין עדיין מה לעדכן', 'Nothing to update yet')}</div>` : `
        <div class="btn-row sticky-actions">
          <button type="submit" class="btn btn-primary">${tr('שמור הכל', 'Save all')}</button>
          <span id="qu-status" class="status-line" role="status" aria-live="polite"></span>
        </div>`}
      </form>
    </div>`;
}
