import { t, tr } from '../js/i18n.js';
import { getAsset } from '../js/assets.js';
import { formatCurrency, escapeHtml } from '../js/utils.js';
import { getPortfolioEffectiveReturn, getAssetCurrentValue, assetAnnualReturn, projectedTotal, holdingsBreakdown, portfolioTax, feeImpact } from '../js/calculations.js';
import { donutBlock, kpi, pageHeader, horizonControls, sliceColor, foldSlices, relativeDate } from './ui.js';

const esc = v => escapeHtml(v ?? '');

// ─── Form helpers ───────────────────────────────────────────────
function field(id, labelKey, value = '', type = 'number', { extra = '', hint = '', suffix = '' } = {}) {
  const num = type === 'number';
  return `
    <div class="form-group">
      <label class="form-label" for="f-${id}">${labelKey.includes('.') ? t(labelKey) : labelKey}</label>
      <div class="input-wrap${suffix ? ' has-suffix' : ''}">
        <input class="form-input" id="f-${id}" name="${id}" type="${type}" value="${esc(value)}"
               ${num ? 'step="any" inputmode="decimal"' : ''} ${extra}>
        ${suffix ? `<span class="input-suffix">${suffix}</span>` : ''}
      </div>
      ${hint ? `<div class="form-hint">${hint}</div>` : ''}
    </div>`;
}

function select(id, labelKey, options, value = '') {
  const opts = options.map(([v, l]) => `<option value="${v}" ${String(v) === String(value) ? 'selected' : ''}>${l}</option>`).join('');
  return `
    <div class="form-group">
      <label class="form-label" for="f-${id}">${t(labelKey)}</label>
      <select class="form-input" id="f-${id}" name="${id}">${opts}</select>
    </div>`;
}

const HINT_FEES = () => tr('מופיע בדוח השנתי או באזור האישי באתר החברה', 'Shown in your annual statement');

// ─── Holdings editor (portfolio) ────────────────────────────────
const PROJ_MODES = () => [
  ['manual', tr('ידני (%)', 'Manual (%)')],
  ['market', 'S&P 500 (~10%)'],
  ['ta125', tr('ת"א 125 (~8%)', 'TA-125 (~8%)')],
  ['msci', 'MSCI World (~9%)'],
  ['historical', tr('CAGR היסטורי', 'Historical CAGR')],
  ['unknown', tr('לא ידוע (0%)', 'Unknown (0%)')],
];

export function holdingEditRow(h = {}) {
  const mode = h.projectionMode || 'manual';
  const showManual = mode === 'manual' || mode === 'historical';
  return `
    <div class="holding-edit" data-holding>
      <div class="he-cell he-ticker">
        <label class="he-label">${tr('טיקר / מס׳ נייר', 'Ticker / ID')}</label>
        <input class="form-input" data-f="ticker" value="${esc(h.ticker)}" placeholder="VOO / TEVA.TA" autocapitalize="characters" spellcheck="false">
      </div>
      <div class="he-cell he-name">
        <label class="he-label">${tr('שם', 'Name')}</label>
        <input class="form-input" data-f="name" value="${esc(h.name)}" placeholder="${tr('יתמלא אוטומטית', 'auto-filled')}">
      </div>
      <div class="he-cell">
        <label class="he-label">${tr('כמות יחידות', 'Quantity')}</label>
        <input class="form-input" data-f="quantity" type="number" step="any" inputmode="decimal" value="${h.quantity ?? ''}">
      </div>
      <div class="he-cell">
        <label class="he-label">${tr('עלות כוללת ₪', 'Cost basis ₪')}</label>
        <input class="form-input" data-f="costBasis" type="number" step="any" inputmode="decimal" value="${h.costBasis ?? ''}" placeholder="${tr('לחישוב רווח ומס', 'for gain & tax')}">
      </div>
      <div class="he-cell">
        <label class="he-label">${tr('שווי נוכחי ₪', 'Value ₪')}</label>
        <input class="form-input" data-f="totalValue" type="number" step="any" inputmode="decimal" value="${h.totalValue ?? ''}" placeholder="${tr('או כמות × מחיר', 'or qty × price')}">
      </div>
      <div class="he-cell">
        <label class="he-label">${tr('הנחת תשואה', 'Return assumption')}</label>
        <select class="form-input" data-f="projectionMode" onchange="this.closest('[data-holding]').querySelector('.he-manual').hidden=!(this.value==='manual'||this.value==='historical')">
          ${PROJ_MODES().map(([v, l]) => `<option value="${v}" ${v === mode ? 'selected' : ''}>${l}</option>`).join('')}
        </select>
      </div>
      <div class="he-cell he-manual" ${showManual ? '' : 'hidden'}>
        <label class="he-label">${tr('תשואה %', 'Return %')}</label>
        <input class="form-input" data-f="manualReturn" type="number" step="any" inputmode="decimal" value="${h.manualReturn ?? ''}" placeholder="7">
      </div>
      <button type="button" class="icon-btn he-remove" onclick="this.closest('[data-holding]').remove()" aria-label="${tr('הסר נייר', 'Remove holding')}">✕</button>
    </div>`;
}

// ─── Per-type form bodies ───────────────────────────────────────
function formPortfolio(f) {
  return `
    <div class="form-grid-2">
      ${field('broker', 'field.broker', f.broker || '', 'text', { extra: 'placeholder="IBKR / מיטב / אקסלנס"' })}
      ${field('managementFee', 'field.managementFee', f.managementFee ?? 0, 'number', { suffix: '%', hint: tr('דמי ניהול/משמרת שנתיים', 'annual custody/management fee') })}
    </div>
    <div class="form-grid-2">
      ${field('monthlyContribution', 'field.monthlyContrib', f.monthlyContribution || 0, 'number', { suffix: '₪' })}
      ${field('cash', tr('מזומן בתיק (₪)', 'Cash in account (₪)'), f.cash || 0, 'number', { suffix: '₪' })}
    </div>
    <div class="subhead">${tr('אחזקות', 'Holdings')}</div>
    <p class="form-hint">${tr('הזן טיקר וכמות — המחיר והשווי יתעדכנו אוטומטית (מניות ישראליות: TEVA.TA או מספר נייר). קרנות נאמנות שלא נמצאות — הזן שווי ידנית.', 'Enter ticker and quantity — price and value update automatically. For funds not found, enter the value manually.')}</p>
    <div id="holdings-body" class="holdings-edit-list">
      ${(f.holdings || []).map(holdingEditRow).join('')}
    </div>
    <div class="btn-row">
      <button type="button" class="btn btn-ghost btn-sm" onclick="window.__addHoldingRow()">${t('asset.addHolding')}</button>
    </div>`;
}

function formPensionLike(f, defaults) {
  return `
    <div class="form-grid-2">
      ${field('company', 'field.company', f.company || '', 'text', { extra: 'placeholder="הראל / מגדל / אלטשולר..."' })}
      ${field('track', 'field.track', f.track || '', 'text', { extra: 'placeholder="מסלול מניות / כללי / לפי גיל"' })}
    </div>
    ${field('currentValue', 'field.currentValue', f.currentValue || 0, 'number', { suffix: '₪', hint: tr('צבירה נוכחית — מהדוח הרבעוני או מ"הר הכסף"', 'current balance from your statement') })}
    ${field('salary', 'field.salary', f.salary || 0, 'number', { suffix: '₪', hint: tr('השכר המבוטח (ברוטו)', 'insured gross salary') })}
    <div class="form-grid-2">
      ${field('employeeContrib', 'field.employeeContrib', f.employeeContrib ?? defaults.emp, 'number', { suffix: '%' })}
      ${field('employerContrib', 'field.employerContrib', f.employerContrib ?? defaults.empr, 'number', { suffix: '%', hint: defaults.isPension ? tr('תגמולי מעסיק (ללא פיצויים)', 'employer, excluding severance') : '' })}
    </div>
    ${defaults.isPension ? `
    <div class="form-grid-2">
      ${field('managementFee', 'field.accFee', f.managementFee ?? 0.22, 'number', { suffix: '%', hint: HINT_FEES() })}
      ${field('depFee', 'field.depFee', f.depFee ?? 1, 'number', { suffix: '%' })}
    </div>` : `
    <div class="form-grid-2">
      ${field('managementFee', 'field.managementFee', f.managementFee ?? 0.5, 'number', { suffix: '%', hint: HINT_FEES() })}
      ${field('liquidityDate', 'field.liquidityDate', f.liquidityDate || '', 'date')}
    </div>`}
    ${field('expectedReturn', 'field.expectedReturn', f.expectedReturn ?? (defaults.isPension ? 6 : 7), 'number', { suffix: '%', hint: tr('הנחה סבירה לטווח ארוך: 5%–7% (מסלול כללי), 7%–9% (מנייתי)', 'long-run: 5–7% general, 7–9% equity') })}`;
}

function formSimple(f, { defaultReturn = 7, defaultFee = 0, withFee = true, nameField = 'company', valueHint = '' } = {}) {
  return `
    ${field(nameField, 'field.company', f[nameField] || '', 'text')}
    ${field('currentValue', 'field.currentValue', f.currentValue || 0, 'number', { suffix: '₪', hint: valueHint })}
    ${field('monthlyContribution', 'field.monthlyContrib', f.monthlyContribution || 0, 'number', { suffix: '₪' })}
    <div class="form-grid-2">
      ${field('expectedReturn', 'field.expectedReturn', f.expectedReturn ?? defaultReturn, 'number', { suffix: '%' })}
      ${withFee ? field('managementFee', 'field.managementFee', f.managementFee ?? defaultFee, 'number', { suffix: '%' }) : ''}
    </div>`;
}

function formChecking(f) {
  return `
    ${field('bank', 'field.bank', f.bank || '', 'text')}
    ${field('balance', 'field.balance', f.balance || 0, 'number', { suffix: '₪' })}
    ${field('interestRate', 'field.interestRate', f.interestRate || 0, 'number', { suffix: '%' })}`;
}

function formDeposit(f) {
  return `
    ${field('bank', 'field.bank', f.bank || '', 'text')}
    <div class="form-grid-2">
      ${field('principal', 'field.principal', f.principal || 0, 'number', { suffix: '₪' })}
      ${field('interestRate', 'field.interestRate', f.interestRate || 0, 'number', { suffix: '%' })}
    </div>
    <div class="form-grid-2">
      ${select('interestType', 'field.interestType', [['simple', t('field.interestSimple')], ['compound', t('field.interestCompound')]], f.interestType || 'simple')}
      ${select('autoRenew', 'field.autoRenew', [['true', tr('כן', 'Yes')], ['false', tr('לא', 'No')]], String(f.autoRenew ?? 'false'))}
    </div>
    ${field('maturityDate', 'field.maturityDate', f.maturityDate || '', 'date')}`;
}

function formRealEstate(f) {
  return `
    ${field('address', tr('כתובת / תיאור', 'Address / description'), f.address || '', 'text')}
    ${field('currentValue', tr('שווי מוערך (₪)', 'Estimated value (₪)'), f.currentValue || 0, 'number', { suffix: '₪', hint: tr('המשכנתא נרשמת בנפרד כהתחייבות', 'Add the mortgage separately as a liability') })}
    <div class="form-grid-2">
      ${field('expectedReturn', tr('עליית ערך שנתית צפויה (%)', 'Expected appreciation (%)'), f.expectedReturn ?? 3, 'number', { suffix: '%' })}
      ${field('monthlyRent', tr('שכירות חודשית (₪)', 'Monthly rent (₪)'), f.monthlyRent || 0, 'number', { suffix: '₪' })}
    </div>`;
}

function formCustom(f) {
  return `
    ${field('currentValue', 'field.currentValue', f.currentValue || 0, 'number', { suffix: '₪' })}
    <div class="form-grid-2">
      ${field('expectedReturn', 'field.expectedReturn', f.expectedReturn ?? 5, 'number', { suffix: '%' })}
      ${field('monthlyContribution', 'field.monthlyContrib', f.monthlyContribution || 0, 'number', { suffix: '₪' })}
    </div>
    <div class="form-group">
      <label class="form-label" for="f-description">${t('field.description')}</label>
      <textarea class="form-input" id="f-description" name="description" rows="3">${esc(f.description)}</textarea>
    </div>`;
}

const FORM_RENDERERS = {
  portfolio:   formPortfolio,
  pension:     f => formPensionLike(f, { emp: 6, empr: 6.5, isPension: true }),
  hashtalamut: f => formPensionLike(f, { emp: 2.5, empr: 7.5, isPension: false }),
  gemel:       f => formSimple(f, { defaultReturn: 7, defaultFee: 0.6 }),
  kesafi:      f => formSimple(f, { defaultReturn: 4.2, defaultFee: 0.25, nameField: 'fundName' }),
  checking:    formChecking,
  deposit:     formDeposit,
  realestate:  formRealEstate,
  crypto:      f => formSimple(f, { defaultReturn: 0, withFee: false, nameField: 'exchange' }),
  custom:      formCustom,
};

// ─── Read views ─────────────────────────────────────────────────
function renderPortfolioSummary(asset) {
  const f = asset.fields || {};
  const holdings = f.holdings || [];
  const rows = holdingsBreakdown(asset);
  const total = getAssetCurrentValue(asset);
  const tax = portfolioTax(asset);
  const effRet = getPortfolioEffectiveReturn(asset);
  const updatedAt = holdings.map(h => h.priceUpdatedAt).filter(Boolean).sort().at(-1);

  // Colors follow the holding (its position in the user's list), not its rank.
  const colorOf = r => r.isCash ? '#8c8c8c' : sliceColor(holdings.findIndex(h => h.ticker === r.ticker));
  const slices = foldSlices(rows.map(r => ({ label: r.name, value: r.value, color: colorOf(r), sub: r.isCash ? '' : r.ticker })));

  const tableRows = rows.map(r => `
    <tr>
      <td><span class="legend-swatch" style="background:${colorOf(r)}" aria-hidden="true"></span></td>
      <th scope="row"><div class="cell-title">${esc(r.name)}</div>${r.isCash ? '' : `<div class="cell-sub ltr">${esc(r.ticker)}</div>`}</th>
      <td class="num col-price">${r.price != null ? `${r.price.toLocaleString('en-US', { maximumFractionDigits: 2 })} <span class="cell-sub">${esc(r.currency)}</span>` : '—'}
        ${r.change != null ? `<div class="chg ltr ${r.change >= 0 ? 'up' : 'down'}">${r.change >= 0 ? '▲' : '▼'} ${Math.abs(r.change).toFixed(2)}%</div>` : ''}</td>
      <td class="num strong">${formatCurrency(r.value)}</td>
      <td class="num">${r.pct.toFixed(1)}%</td>
      <td class="num">${r.gain != null ? `<span class="ltr ${r.gain >= 0 ? 'pos' : 'neg'}">${r.gain >= 0 ? '+' : '−'}${formatCurrency(Math.abs(r.gain))}<div class="cell-sub">${r.gainPct >= 0 ? '+' : ''}${r.gainPct.toFixed(1)}%</div></span>` : '—'}</td>
    </tr>`).join('');

  return `
    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">${tr('הרכב התיק', 'Portfolio composition')}</h2>
          <div class="card-sub">${holdings.length} ${tr('ניירות', 'holdings')} · ${tr('תשואה צפויה נטו', 'expected net return')} ${effRet.toFixed(2)}%</div>
        </div>
        <div class="btn-row tight">
          <button type="button" class="btn btn-ghost btn-sm" id="btn-refresh-prices" onclick="window.__refreshAssetPrices('${asset.id}')">↻ ${tr('עדכן מחירים', 'Refresh prices')}</button>
        </div>
      </div>
      <div id="prices-status" class="status-line" role="status" aria-live="polite">${updatedAt ? `${tr('מחירים עודכנו', 'Prices updated')} ${relativeDate(updatedAt)} · ${new Date(updatedAt).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}` : tr('המחירים טרם עודכנו', 'Prices not updated yet')}</div>
      ${donutBlock('chart-holdings', slices, { centerLabel: tr('שווי התיק', 'Portfolio value'), centerValue: formatCurrency(total), emptyText: tr('הוסף אחזקות בטופס למטה', 'Add holdings below') })}
    </section>

    ${rows.length ? `
    <section class="card">
      <div class="card-head"><h2 class="card-title">${tr('פירוט אחזקות', 'Holdings detail')}</h2></div>
      <div class="table-scroll">
        <table class="data-table">
          <thead><tr>
            <th aria-label="${tr('צבע', 'Color')}"></th><th scope="col">${tr('נייר', 'Holding')}</th><th scope="col" class="num col-price">${tr('מחיר', 'Price')}</th>
            <th scope="col" class="num">${tr('שווי', 'Value')}</th><th scope="col" class="num">${tr('משקל', 'Weight')}</th><th scope="col" class="num">${tr('רווח/הפסד', 'Gain/loss')}</th>
          </tr></thead>
          <tbody>${tableRows}</tbody>
          <tfoot><tr>
            <td></td><th scope="row">${tr('סה"כ', 'Total')}</th><td class="col-price"></td>
            <td class="num strong">${formatCurrency(total)}</td><td class="num">100%</td>
            <td class="num">${tax.covered ? `<span class="ltr ${tax.gain >= 0 ? 'pos' : 'neg'}">${tax.gain >= 0 ? '+' : '−'}${formatCurrency(Math.abs(tax.gain))}</span>` : '—'}</td>
          </tr></tfoot>
        </table>
      </div>
      ${tax.covered ? `
      <div class="tax-box">
        <div>${tr('מס רווחי הון משוער (25%)', 'Estimated capital-gains tax (25%)')}: <strong>${formatCurrency(tax.tax)}</strong></div>
        <div>${tr('שווי נטו אחרי מס', 'Value after tax')}: <strong>${formatCurrency(total - tax.tax)}</strong></div>
        ${tax.covered < tax.total ? `<div class="form-hint">${tr(`חושב על ${tax.covered} מתוך ${tax.total} ניירות שהוזנה להם עלות`, `Based on ${tax.covered} of ${tax.total} holdings with cost basis`)}</div>` : ''}
      </div>` : `<p class="form-hint">${tr('הזן "עלות כוללת" לכל נייר כדי לראות רווח/הפסד ומס משוער.', 'Enter cost basis per holding to see gain/loss and estimated tax.')}</p>`}
    </section>` : ''}`;
}

function renderGenericSummary(asset) {
  const f = asset.fields || {};
  const value = getAssetCurrentValue(asset);
  const ret = assetAnnualReturn(asset);
  const in20 = projectedTotal([asset], 240);
  const fees = (f.managementFee || f.depFee) ? feeImpact(asset, 240) : 0;
  const monthly = ['pension', 'hashtalamut'].includes(asset.type)
    ? (f.salary || 0) * ((f.employeeContrib || 0) + (f.employerContrib || 0)) / 100
    : (f.monthlyContribution || 0);
  const hist = (asset.valueHistory || []);

  return `
    <section class="kpi-grid">
      ${kpi(tr('שווי נוכחי', 'Current value'), formatCurrency(value), { sub: `${tr('עודכן', 'updated')} ${relativeDate(asset.updatedAt)}` })}
      ${kpi(tr('תשואה צפויה', 'Expected return'), `${ret.toFixed(1)}%`, { sub: f.managementFee ? `${tr('דמי ניהול', 'fee')} ${f.managementFee}%` : '' })}
      ${kpi(tr('הפקדה חודשית', 'Monthly deposit'), formatCurrency(monthly))}
      ${kpi(tr('בעוד 20 שנה', 'In 20 years'), formatCurrency(in20), { sub: fees ? `${tr('דמי ניהול יעלו', 'fees cost')} ${formatCurrency(fees)}` : '' })}
    </section>
    ${hist.length >= 2 ? `
    <section class="card">
      <div class="card-head"><h2 class="card-title">${tr('היסטוריית שווי', 'Value history')}</h2></div>
      <div class="chart-wrap"><canvas id="chart-asset-history" role="img" aria-label="${tr('היסטוריית שווי', 'Value history')}"></canvas></div>
    </section>` : ''}`;
}

// ─── Main export ────────────────────────────────────────────────
export function renderProduct(id, type) {
  const isNew = !id;
  const asset = isNew ? { type, name: '', icon: '', color: '', fields: {} } : getAsset(id);
  if (!asset) return `<div class="page">${pageHeader(tr('נכס לא נמצא', 'Asset not found'), { back: '#dashboard' })}</div>`;

  const formBody = (FORM_RENDERERS[asset.type] || formCustom)(asset.fields || {});
  const title = isNew ? `${tr('נכס חדש', 'New asset')}: ${t('type.' + asset.type)}` : `${esc(asset.icon)} ${esc(asset.name)}`;
  const actions = isNew ? '' : `
    <button type="button" class="btn btn-ghost btn-sm" onclick="window.__navigate('#simulator/${asset.id}')">${t('asset.simulate')}</button>`;

  const form = `
    <form id="asset-form" class="card form-card" onsubmit="window.__saveAsset(event, '${isNew ? 'new' : asset.id}', '${asset.type}')" novalidate>
      <div class="form-grid-name">
        ${field('name', 'field.name', asset.name || '', 'text', { extra: `required placeholder="${tr('למשל: פנסיה הראל', 'e.g. Harel pension')}"` })}
        ${field('icon', 'field.icon', asset.icon || '', 'text', { extra: 'maxlength="4"' })}
      </div>
      ${formBody}
      <div class="btn-row sticky-actions">
        <button type="submit" class="btn btn-primary">${t('asset.save')}</button>
        <button type="button" class="btn btn-ghost" onclick="window.__navigate('#dashboard')">${t('asset.cancel')}</button>
        ${!isNew ? `<button type="button" class="btn btn-danger btn-push" onclick="window.__deleteAsset('${asset.id}')">${t('asset.delete')}</button>` : ''}
      </div>
    </form>`;

  return `
    <div class="page">
      ${pageHeader(title, { back: '#dashboard', sub: isNew ? '' : t('type.' + asset.type), actions })}

      ${isNew ? form : `
        ${asset.type === 'portfolio' ? renderPortfolioSummary(asset) : renderGenericSummary(asset)}

        <section class="card">
          <div class="card-head">
            <h2 class="card-title">${tr('תחזית', 'Forecast')}</h2>
            ${horizonControls('window.__setProductHorizon', 240)}
          </div>
          <div class="chart-wrap chart-lg"><canvas id="chart-product" role="img" aria-label="${tr('תחזית', 'Forecast')}"></canvas></div>
        </section>

        <details class="edit-details" ${asset.type === 'portfolio' && !(asset.fields?.holdings || []).length ? 'open' : ''}>
          <summary class="edit-summary">✏️ ${tr('עריכת פרטים', 'Edit details')}</summary>
          ${form}
        </details>`}
    </div>`;
}
