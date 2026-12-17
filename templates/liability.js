import { t, tr } from '../js/i18n.js';
import { defaultAssetName } from '../js/assets.js';
import { listLiabilities, getLiability, liabilitySummary, extraPaymentImpact, LIABILITY_ICONS } from '../js/liabilities.js';
import { formatCurrency, escapeHtml } from '../js/utils.js';
import { kpi, pageHeader } from './ui.js';

const esc = v => escapeHtml(v ?? '');

function field(id, label, value = '', type = 'number', { extra = '', hint = '', suffix = '' } = {}) {
  const num = type === 'number';
  return `
    <div class="form-group">
      <label class="form-label" for="f-${id}">${label}</label>
      <div class="input-wrap${suffix ? ' has-suffix' : ''}">
        <input class="form-input" id="f-${id}" name="${id}" type="${type}" value="${esc(value)}" ${num ? 'step="any" inputmode="decimal"' : ''} ${extra}>
        ${suffix ? `<span class="input-suffix">${suffix}</span>` : ''}
      </div>
      ${hint ? `<div class="form-hint">${hint}</div>` : ''}
    </div>`;
}

const DEFAULT_RATES = { mortgage: 4.5, loan: 7, car: 6.5, creditCard: 12, overdraft: 11, other: 6 };

function monthLabel(offset) {
  if (offset == null) return tr('לא נפרע בקצב הנוכחי', 'Never at current pace');
  const d = new Date();
  d.setMonth(d.getMonth() + offset);
  return d.toLocaleDateString('he-IL', { month: 'long', year: 'numeric' });
}

export function renderLiability(id, type, inflation = 3) {
  const isNew = !id;
  const l = isNew ? { type, name: defaultAssetName(t('ltype.' + type), listLiabilities().filter(x => x.type === type).map(x => x.name)), icon: LIABILITY_ICONS[type] || '📌', fields: {} } : getLiability(id);
  if (!l) return `<div class="page">${pageHeader(tr('לא נמצא', 'Not found'), { back: '#dashboard' })}</div>`;
  const f = l.fields || {};
  const s = isNew ? null : liabilitySummary(l, inflation);
  const extra = isNew ? null : extraPaymentImpact(l, 500, inflation);

  return `
    <div class="page">
      ${pageHeader(isNew ? `${tr('התחייבות חדשה', 'New liability')}: ${t('ltype.' + l.type)}` : `${esc(l.icon)} ${esc(l.name)}`,
        { back: '#dashboard', sub: isNew ? '' : t('ltype.' + l.type) })}

      ${s ? `
      <section class="kpi-grid">
        ${kpi(tr('יתרה לסילוק', 'Balance'), formatCurrency(f.balance || 0), { tone: 'critical' })}
        ${kpi(tr('החזר חודשי', 'Monthly payment'), formatCurrency(s.payment))}
        ${kpi(tr('סיום צפוי', 'Payoff'), monthLabel(s.payoffMonth))}
        ${kpi(tr('ריבית שנותרה לשלם', 'Interest remaining'), formatCurrency(s.totalInterest))}
      </section>
      ${extra && extra.interestSaved > 0 ? `
      <section class="card callout">
        <strong>💡 ${tr('תוספת של ₪500 בחודש', 'Adding ₪500/month')}</strong>
        ${tr(`תחסוך כ-${formatCurrency(extra.interestSaved)} ריבית${extra.monthsSaved ? ` ותסיים ${extra.monthsSaved} חודשים מוקדם יותר` : ''}.`,
             `saves about ${formatCurrency(extra.interestSaved)} in interest${extra.monthsSaved ? ` and ${extra.monthsSaved} months` : ''}.`)}
        <button type="button" class="link-btn" onclick="window.__navigate('#planning')">${tr('למחשבון ההחזר', 'Payoff calculator')} ›</button>
      </section>` : ''}
      <section class="card">
        <div class="card-head"><h2 class="card-title">${tr('יתרת החוב לאורך זמן', 'Balance over time')}</h2></div>
        <div class="chart-wrap chart-lg"><canvas id="chart-liability" role="img" aria-label="${tr('יתרת החוב לאורך זמן', 'Balance over time')}"></canvas></div>
      </section>` : ''}

      <form class="card form-card" onsubmit="window.__saveLiability(event, '${isNew ? 'new' : l.id}', '${l.type}')" novalidate>
        <div class="form-grid-name">
          ${field('name', t('field.name'), l.name, 'text', { extra: `placeholder="${tr('למשל: משכנתא — מסלול פריים', 'e.g. Mortgage — prime track')}"` })}
          ${field('icon', t('field.icon'), l.icon, 'text', { extra: 'maxlength="4"' })}
        </div>
        ${field('lender', tr('גוף מלווה', 'Lender'), f.lender || '', 'text')}
        <div class="form-grid-2">
          ${field('balance', tr('יתרה לסילוק (₪)', 'Outstanding balance (₪)'), f.balance || '', 'number', { suffix: '₪', hint: tr('מופיע בדוח יתרות מהבנק / באפליקציה', 'from your bank statement') })}
          ${field('interestRate', tr('ריבית שנתית (%)', 'Annual interest (%)'), f.interestRate ?? DEFAULT_RATES[l.type] ?? 5, 'number', { suffix: '%' })}
        </div>
        <div class="form-grid-2">
          ${field('monthlyPayment', tr('החזר חודשי (₪)', 'Monthly payment (₪)'), f.monthlyPayment || '', 'number', { suffix: '₪', hint: tr('השאר ריק כדי לחשב לפי תאריך הסיום', 'leave empty to derive from end date') })}
          ${field('endDate', tr('תאריך סיום', 'End date'), f.endDate || '', 'date')}
        </div>
        ${l.type === 'mortgage' || l.type === 'loan' ? `
        <label class="check-row">
          <input type="checkbox" name="cpiLinked" value="true" ${f.cpiLinked === true || f.cpiLinked === 'true' ? 'checked' : ''}>
          <span>${tr('צמוד למדד (היתרה עולה עם האינפלציה)', 'CPI-linked (balance grows with inflation)')}</span>
        </label>` : ''}
        <div class="btn-row sticky-actions">
          <button type="submit" class="btn btn-primary">${t('asset.save')}</button>
          <button type="button" class="btn btn-ghost" onclick="window.__navigate('#dashboard')">${t('asset.cancel')}</button>
          ${!isNew ? `<button type="button" class="btn btn-danger btn-push" onclick="window.__deleteLiability('${l.id}')">${t('asset.delete')}</button>` : ''}
        </div>
      </form>
    </div>`;
}
