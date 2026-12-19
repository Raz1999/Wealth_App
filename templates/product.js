import { t, tr } from '../js/i18n.js';
import { getAsset, listAssets, defaultAssetName } from '../js/assets.js';
import { formatCurrency, escapeHtml } from '../js/utils.js';
import { getPortfolioEffectiveReturn, getAssetCurrentValue, assetAnnualReturn, projectedTotal, holdingsBreakdown, portfolioTax, feeImpact,
  ASSET_CLASSES, holdingClass, portfolioOutlook, holdingOutlook, salaryContribution } from '../js/calculations.js';
import { assetReview, PENSION_TRACKS, PROVIDERS, detectTrack } from '../js/reviews.js';
import { donutBlock, kpi, pageHeader, horizonControls, sliceColor, foldSlices, relativeDate, helpTip, reviewList, typeColor } from './ui.js';

const esc = v => escapeHtml(v ?? '');

// ─── Form helpers ───────────────────────────────────────────────
function field(id, label, value = '', type = 'number', { extra = '', hint = '', suffix = '', help = '' } = {}) {
  const num = type === 'number';
  const text = label.includes('.') && !label.includes(' ') ? t(label) : label;
  return `
    <div class="form-group">
      <label class="form-label" for="f-${id}">${text}${help ? helpTip(help, text) : ''}</label>
      <div class="input-wrap${suffix ? ' has-suffix' : ''}">
        <input class="form-input" id="f-${id}" name="${id}" type="${type}" value="${esc(value)}"
               ${num ? 'step="any" inputmode="decimal"' : ''} ${extra}>
        ${suffix ? `<span class="input-suffix">${suffix}</span>` : ''}
      </div>
      ${hint ? `<div class="form-hint">${hint}</div>` : ''}
    </div>`;
}

function select(id, label, options, value = '', { extra = '', help = '' } = {}) {
  const text = label.includes('.') && !label.includes(' ') ? t(label) : label;
  const opts = options.map(([v, l]) => `<option value="${v}" ${String(v) === String(value) ? 'selected' : ''}>${l}</option>`).join('');
  return `
    <div class="form-group">
      <label class="form-label" for="f-${id}">${text}${help ? helpTip(help, text) : ''}</label>
      <select class="form-input" id="f-${id}" name="${id}" ${extra}>${opts}</select>
    </div>`;
}

const providerList = () => `<datalist id="providers">${PROVIDERS.map(p => `<option value="${p}">`).join('')}</datalist>`;
const HINT_FEES = () => tr('מופיע בדוח השנתי או באזור האישי באתר החברה', 'Shown in your annual statement');

// ─── Holdings editor (portfolio) ────────────────────────────────
const classOptions = (selected) => Object.entries(ASSET_CLASSES)
  .map(([k, v]) => `<option value="${k}" ${k === selected ? 'selected' : ''}>${tr(v.he, v.en)}${v.rate != null ? ` (~${v.rate}%)` : ''}</option>`).join('');

export function holdingEditRow(h = {}) {
  const cls = holdingClass(h);
  const resolved = h.name
    ? `<span class="he-res-name">${esc(h.name)}</span>${h.priceSource && h.priceSource !== 'manual' ? `<span class="pill pill-good">${tr('מחיר אוטומטי', 'Auto price')}</span>` : h.ticker ? `<span class="pill">${tr('שווי ידני', 'Manual value')}</span>` : ''}`
    : '';
  return `
    <div class="holding-edit" data-holding>
      <input type="hidden" data-f="name" value="${esc(h.name)}">
      <input type="hidden" data-f="cg" value="${esc(h.cg)}">
      <div class="he-cell he-search">
        <label class="he-label">${tr('נייר — שם, סימבול או מספר נייר', 'Security — name, symbol or ID')}</label>
        <div class="ac-wrap">
          <input class="form-input" dir="auto" data-f="ticker" value="${esc(h.ticker)}" placeholder="${tr('למשל: S&P, VOO, טבע, ביטקוין', 'e.g. S&P, VOO, Teva, Bitcoin')}"
                 autocomplete="off" autocapitalize="characters" spellcheck="false" role="combobox" aria-autocomplete="list" aria-expanded="false"
                 oninput="window.__acInput(this)" onkeydown="window.__acKey(event,this)" onfocus="window.__acInput(this)" onblur="setTimeout(()=>window.__acClose(this),150)">
          <ul class="ac-list" role="listbox" hidden></ul>
        </div>
        <div class="he-resolved">${resolved}</div>
      </div>
      <div class="he-cell">
        <label class="he-label">${tr('כמות נוכחית', 'Quantity')}</label>
        <input class="form-input" data-f="quantity" type="number" step="any" inputmode="decimal" value="${h.quantity ?? ''}" oninput="window.__holdingQty(this)">
      </div>
      <div class="he-cell">
        <label class="he-label">${tr('שווי נוכחי ₪', 'Current value ₪')}</label>
        <input class="form-input" data-f="totalValue" type="number" step="any" inputmode="decimal" value="${h.totalValue ?? ''}" placeholder="${tr('מחושב אוטומטית', 'auto')}">
      </div>
      <div class="he-cell">
        <label class="he-label">${tr('שינוי מעלות ₪', 'Change from cost ₪')} ${helpTip(tr('הרווח או ההפסד מאז הקנייה, כפי שמופיע באפליקציית ההשקעות (למשל ‎+1,250 או ‎-300). לא חובה — משמש לחישוב רווח ומס משוער.', 'Gain/loss since purchase, as your broker app shows it (e.g. +1,250 or -300). Optional — used for gain and estimated tax.'))}</label>
        <input class="form-input" data-f="gainILS" type="number" step="any" inputmode="decimal" value="${h.gainILS ?? (h.costBasis && h.totalValue ? Math.round(h.totalValue - h.costBasis) : '')}" placeholder="${tr('לא חובה', 'optional')}">
      </div>
      <div class="he-cell he-class">
        <label class="he-label">${tr('סוג השקעה', 'Type')} ${helpTip(tr('קובע את הנחת התשואה והסיכון לתחזית. נבחר אוטומטית לניירות מהרשימה; אפשר לשנות.', 'Sets the return and risk assumption. Auto-selected for known securities; you can change it.'))}</label>
        <select class="form-input" data-f="assetClass" onchange="this.closest('[data-holding]').querySelector('.he-manual').hidden=this.value!=='manual'">${classOptions(cls)}</select>
      </div>
      <div class="he-cell he-manual" ${cls === 'manual' ? '' : 'hidden'}>
        <label class="he-label">${tr('תשואה שנתית %', 'Annual return %')}</label>
        <input class="form-input" data-f="manualReturn" type="number" step="any" inputmode="decimal" value="${h.manualReturn ?? ''}" placeholder="6">
      </div>
      <button type="button" class="icon-btn he-remove" onclick="this.closest('[data-holding]').remove()" aria-label="${tr('הסר נייר', 'Remove holding')}">✕</button>
    </div>`;
}

// ─── Per-type form bodies ───────────────────────────────────────
function formPortfolio(f) {
  return `
    <div class="form-grid-2">
      ${field('broker', tr('בית השקעות / ברוקר', 'Broker'), f.broker || '', 'text', { extra: 'placeholder="IBKR / מיטב / אקסלנס / בנק"' })}
      ${field('managementFee', 'field.managementFee', f.managementFee ?? 0, 'number', { suffix: '%', help: tr('דמי ניהול/משמרת שנתיים שהבנק או הברוקר גובים מהתיק. אצל ברוקרים זולים — 0%.', 'Annual custody/management fee. Often 0% at discount brokers.') })}
    </div>
    <div class="form-grid-2">
      ${field('monthlyContribution', 'field.monthlyContrib', f.monthlyContribution || 0, 'number', { suffix: '₪', help: tr('כמה אתה מוסיף לתיק בחודש בממוצע. משמש לתחזית.', 'How much you add per month on average.') })}
      ${field('cash', tr('יתרת מזומן בתיק', 'Cash balance'), f.cash || 0, 'number', { suffix: '₪' })}
    </div>
    <div class="subhead">${tr('האחזקות שלך', 'Your holdings')}</div>
    <div class="callout small">
      💡 ${tr('העתק מאפליקציית ההשקעות רק שלושה נתונים: <strong>שם הנייר</strong>, <strong>כמות</strong> ו<strong>שווי נוכחי</strong>. לניירות מהרשימה המחיר מתעדכן לבד. לקרנות נאמנות ישראליות (מספר נייר) — הזן שווי ועדכן אותו בעדכון החודשי.',
              'Copy just three things from your broker app: <strong>name</strong>, <strong>quantity</strong> and <strong>current value</strong>. Known securities update automatically; for Israeli funds by ID, enter the value and update it monthly.')}
    </div>
    <div id="holdings-body" class="holdings-edit-list">
      ${(f.holdings || []).map(holdingEditRow).join('') || holdingEditRow({})}
    </div>
    <div class="btn-row">
      <button type="button" class="btn btn-ghost btn-sm" onclick="window.__addHoldingRow()">${t('asset.addHolding')}</button>
    </div>`;
}

function trackSelect(f, isPension) {
  const key = f.trackKey || detectTrack(f.track);
  const opts = [['', tr('— בחר מסלול —', '— choose —')], ...PENSION_TRACKS.map(x => [x.key, tr(x.he, x.en)])];
  return select('trackKey', tr('מסלול השקעה', 'Investment track'), opts, key, {
    extra: 'onchange="window.__trackChanged(this)"',
    help: tr('המסלול קובע במה הכסף מושקע ומכאן את התשואה הצפויה והסיכון. מופיע בדוח השנתי. בחירה כאן מעדכנת אוטומטית את התשואה הצפויה.', 'The track decides how the money is invested — and so expected return and risk. Picking one updates the expected return.'),
  });
}

function formPensionLike(f, defaults) {
  return `
    ${providerList()}
    <div class="form-grid-2">
      ${field('company', 'field.company', f.company || '', 'text', { extra: 'list="providers" placeholder="הראל / מגדל / אלטשולר..."' })}
      ${trackSelect(f, defaults.isPension)}
    </div>
    ${field('currentValue', tr('צבירה נוכחית', 'Current balance'), f.currentValue || '', 'number', { suffix: '₪', hint: tr('מהדוח הרבעוני, מהאפליקציה של החברה או מאתר "הר הכסף"', 'from your statement or provider app') })}
    ${field('salary', 'field.salary', f.salary || '', 'number', { suffix: '₪', help: tr('השכר שממנו מחושבות ההפרשות (ברוטו). מופיע בתלוש תחת "שכר לפנסיה" או "שכר מבוטח".', 'Gross salary the contributions are based on.') })}
    <div class="form-grid-${defaults.isPension ? '3' : '2'}">
      ${field('employeeContrib', tr('הפרשת עובד', 'Employee'), f.employeeContrib ?? defaults.emp, 'number', { suffix: '%' })}
      ${field('employerContrib', tr('הפרשת מעסיק', 'Employer'), f.employerContrib ?? defaults.empr, 'number', { suffix: '%', help: defaults.isPension ? tr('תגמולי מעסיק בלבד, בלי פיצויים (בדרך כלל 6.5%).', 'Employer contribution excluding severance (usually 6.5%).') : '' })}
      ${defaults.isPension ? field('severanceContrib', tr('פיצויים', 'Severance'), f.severanceContrib ?? 6, 'number', { suffix: '%', help: tr('הפרשת המעסיק לפיצויים: 6% או 8.33%. נכנסת לצבירה ולקצבה.', 'Employer severance: 6% or 8.33%.') }) : ''}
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
    ${field('expectedReturn', 'field.expectedReturn', f.expectedReturn ?? (defaults.isPension ? 6 : 7), 'number', { suffix: '%', help: tr('הנחה לטווח ארוך. מתעדכנת לפי המסלול שבחרת; אפשר לשנות ידנית.', 'Long-run assumption; set from the track, editable.') })}`;
}

function formSimple(f, { defaultReturn = 7, defaultFee = 0, withFee = true, nameField = 'company', withTrack = false } = {}) {
  return `
    ${providerList()}
    <div class="form-grid-2">
      ${field(nameField, 'field.company', f[nameField] || '', 'text', { extra: nameField === 'company' ? 'list="providers"' : '' })}
      ${withTrack ? trackSelect(f, false) : ''}
    </div>
    ${field('currentValue', 'field.currentValue', f.currentValue || '', 'number', { suffix: '₪' })}
    ${field('monthlyContribution', 'field.monthlyContrib', f.monthlyContribution || 0, 'number', { suffix: '₪' })}
    <div class="form-grid-2">
      ${field('expectedReturn', 'field.expectedReturn', f.expectedReturn ?? defaultReturn, 'number', { suffix: '%' })}
      ${withFee ? field('managementFee', 'field.managementFee', f.managementFee ?? defaultFee, 'number', { suffix: '%' }) : ''}
    </div>`;
}

function formChecking(f) {
  return `
    ${field('bank', 'field.bank', f.bank || '', 'text')}
    ${field('balance', 'field.balance', f.balance ?? '', 'number', { suffix: '₪' })}
    ${field('interestRate', 'field.interestRate', f.interestRate || 0, 'number', { suffix: '%' })}`;
}

function formDeposit(f) {
  return `
    ${field('bank', 'field.bank', f.bank || '', 'text')}
    <div class="form-grid-2">
      ${field('principal', 'field.principal', f.principal || '', 'number', { suffix: '₪' })}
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
    ${field('currentValue', tr('שווי מוערך', 'Estimated value'), f.currentValue || '', 'number', { suffix: '₪', hint: tr('המשכנתא נרשמת בנפרד כהתחייבות', 'Add the mortgage separately as a liability') })}
    <div class="form-grid-2">
      ${field('expectedReturn', tr('עליית ערך שנתית צפויה', 'Expected appreciation'), f.expectedReturn ?? 3, 'number', { suffix: '%' })}
      ${field('monthlyRent', tr('שכירות חודשית', 'Monthly rent'), f.monthlyRent || 0, 'number', { suffix: '₪' })}
    </div>`;
}

function formCustom(f) {
  return `
    ${field('currentValue', 'field.currentValue', f.currentValue || '', 'number', { suffix: '₪' })}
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
  gemel:       f => formSimple(f, { defaultReturn: 7, defaultFee: 0.6, withTrack: true }),
  kesafi:      f => formSimple(f, { defaultReturn: 4.2, defaultFee: 0.25, nameField: 'fundName' }),
  checking:    formChecking,
  deposit:     formDeposit,
  realestate:  formRealEstate,
  crypto:      f => formSimple(f, { defaultReturn: 0, withFee: false, nameField: 'exchange' }),
  custom:      formCustom,
};

// ─── Portfolio read view ────────────────────────────────────────
export function portfolioSlices(asset, mode) {
  const holdings = asset.fields?.holdings || [];
  const rows = holdingsBreakdown(asset);
  if (mode === 'class') {
    const o = portfolioOutlook(asset, 1);
    const order = Object.keys(ASSET_CLASSES);
    return o.byClass.map(c => ({ label: tr(ASSET_CLASSES[c.cls].he, ASSET_CLASSES[c.cls].en), value: c.value, color: c.cls === 'cash' ? '#8c8c8c' : sliceColor(order.indexOf(c.cls) % 7) }));
  }
  // Colors follow the holding (its position in the user's list), not its rank.
  const colorOf = r => r.isCash ? '#8c8c8c' : sliceColor(holdings.findIndex(h => h.ticker === r.ticker));
  return foldSlices(rows.map(r => ({ label: r.name, value: r.value, color: colorOf(r), sub: r.isCash ? '' : r.ticker })));
}

export function renderOutlook(asset, years) {
  const o = portfolioOutlook(asset, years);
  const risk = o.vol < 6 ? tr('נמוך', 'low') : o.vol < 13 ? tr('בינוני', 'medium') : o.vol < 20 ? tr('גבוה', 'high') : tr('גבוה מאוד', 'very high');
  return `
    <div class="outlook-grid">
      <div>
        <div class="kpi-label">${tr(`צפוי בעוד ${years} שנים`, `Expected in ${years} years`)}</div>
        <div class="big-number accent">${formatCurrency(o.expected)}</div>
        <div class="form-hint">${tr('טווח סביר', 'Likely range')}: ${formatCurrency(o.low)} – ${formatCurrency(o.high)}</div>
      </div>
      <div>
        <div class="kpi-label">${tr('תשואה שנתית צפויה', 'Expected annual return')}</div>
        <div class="big-number">${o.rate.toFixed(1)}%</div>
        <div class="form-hint">${tr('אחרי דמי ניהול, לפני מס', 'after fees, before tax')}</div>
      </div>
      <div>
        <div class="kpi-label">${tr('רמת סיכון', 'Risk level')}</div>
        <div class="big-number">${risk}</div>
        <div class="form-hint">${tr('תנודתיות שנתית', 'annual volatility')} ~${o.vol.toFixed(0)}%</div>
      </div>
    </div>`;
}

/** Where the site's repository is, so we can link to its watchlist file (GitHub Pages only). */
function repoUrl() {
  const { hostname, pathname } = window.location;
  if (!hostname.endsWith('.github.io')) return 'https://github.com/Raz1999/Wealth_App';
  return `https://github.com/${hostname.split('.')[0]}/${pathname.split('/')[1]}`;
}

/** Explain holdings without an automatic price, and how to get one. */
function manualHint(holdings) {
  const manual = holdings.filter(h => h.ticker && h.priceSource === 'manual');
  if (!manual.length) return '';
  const byNumber = manual.filter(h => /^\d{5,9}(\.TA)?$/i.test(h.ticker));
  const bySymbol = manual.filter(h => !/^\d{5,9}(\.TA)?$/i.test(h.ticker));
  return `
    <details class="manual-hint">
      <summary>ℹ️ ${tr(`${manual.length} ניירות בשווי ידני — איך מקבלים מחיר אוטומטי?`, `${manual.length} holdings use a manual value — how to get automatic prices?`)}</summary>
      ${byNumber.length ? `<p><strong>${byNumber.map(h => esc(h.name || h.ticker)).join(', ')}</strong> — ${tr(
        'אם זו קרן סל, חפש אותה לפי שם המנהל והמדד (למשל "קסם 125" או "תכלית S&P") — כמעט כל קרנות הסל ברשימה, ואפשר להשוות את המחיר ליחידה שמוצג לך באפליקציה. קרנות נאמנות (לא סל) אין להן מקור מחירים חופשי — עדכן את השווי בעדכון החודשי.',
        'If it is an Israeli ETF, search by manager and index (e.g. "KSM 125") and compare the unit price. Israeli mutual funds have no free price source — update their value monthly.')}</p>` : ''}
      ${bySymbol.length ? `<p><strong class="ltr">${bySymbol.map(h => esc(h.ticker)).join(', ')}</strong> — ${tr(
        'אם לנייר יש סימבול ב-Yahoo Finance, הוסף אותו לרשימת המעקב והמחיר יתעדכן אוטומטית מהעדכון הבא (עד 3 שעות). שים לב: הרשימה ציבורית במאגר (רק שם הנייר, בלי כמויות).',
        'If it has a Yahoo Finance symbol, add it to the watchlist and it will be priced from the next update (within 3 hours). Note: the list is public in the repository (symbol only, no amounts).')}</p>
      <div class="btn-row tight">
        <a class="btn btn-ghost btn-sm" href="${repoUrl()}/edit/main/data/watchlist.json" target="_blank" rel="noopener"
           onclick="navigator.clipboard?.writeText(${esc(JSON.stringify(bySymbol.map(h => h.ticker).join(', ')))})">${tr('פתח את רשימת המעקב ב-GitHub', 'Open the watchlist on GitHub')} ↗</a>
        <span class="form-hint">${tr('הסימבולים הועתקו — הדבק אותם בתוך "symbols"', 'Symbols are copied — paste them into "symbols"')}</span>
      </div>` : ''}
    </details>`;
}

function renderPortfolioSummary(asset, mode = 'holding') {
  const f = asset.fields || {};
  const holdings = f.holdings || [];
  const rows = holdingsBreakdown(asset);
  const total = getAssetCurrentValue(asset);
  const tax = portfolioTax(asset);
  const updatedAt = holdings.map(h => h.priceUpdatedAt).filter(Boolean).sort().at(-1);
  const slices = portfolioSlices(asset, mode);
  const colorOf = r => r.isCash ? '#8c8c8c' : sliceColor(holdings.findIndex(h => h.ticker === r.ticker));

  const tableRows = rows.map(r => {
    const h = holdings.find(x => x.ticker === r.ticker);
    const cls = r.isCash ? 'cash' : holdingClass(h || {});
    const in10 = r.isCash ? r.value : holdingOutlook(h || {}, 10);
    return `
    <tr>
      <td><span class="legend-swatch" style="background:${colorOf(r)}" aria-hidden="true"></span></td>
      <th scope="row"><div class="cell-title">${esc(r.name)}</div>
        <div class="cell-sub">${r.isCash ? '' : `<span class="ltr">${esc(r.ticker)}</span> · `}${tr(ASSET_CLASSES[cls].he, ASSET_CLASSES[cls].en)}</div></th>
      <td class="num col-qty">${h?.quantity ? h.quantity.toLocaleString('he-IL') : '—'}
        ${r.change != null ? `<div class="chg ltr ${r.change >= 0 ? 'up' : 'down'}">${r.change >= 0 ? '▲' : '▼'} ${Math.abs(r.change).toFixed(2)}%</div>` : ''}</td>
      <td class="num strong">${formatCurrency(r.value)}</td>
      <td class="num">${r.pct.toFixed(1)}%</td>
      <td class="num">${r.gain != null ? `<span class="ltr ${r.gain >= 0 ? 'pos' : 'neg'}">${r.gain >= 0 ? '+' : '−'}${formatCurrency(Math.abs(r.gain))}<div class="cell-sub">${r.gainPct >= 0 ? '+' : ''}${r.gainPct.toFixed(1)}%</div></span>` : '—'}</td>
      <td class="num col-price">${formatCurrency(in10)}</td>
    </tr>`;
  }).join('');

  return `
    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">${tr('הרכב התיק', 'Portfolio composition')}</h2>
          <div class="card-sub">${holdings.length} ${tr('ניירות', 'holdings')} · ${updatedAt ? `${tr('מחירים עודכנו', 'prices updated')} ${relativeDate(updatedAt)}` : tr('שווי לפי הזנה ידנית', 'values as entered')}</div>
        </div>
        <div class="btn-row tight">
          <div class="seg" role="group" aria-label="${tr('תצוגה', 'View')}">
            <button type="button" class="seg-btn${mode === 'holding' ? ' active' : ''}" aria-pressed="${mode === 'holding'}" onclick="window.__setHoldingsMode('holding')">${tr('לפי נייר', 'By holding')}</button>
            <button type="button" class="seg-btn${mode === 'class' ? ' active' : ''}" aria-pressed="${mode === 'class'}" onclick="window.__setHoldingsMode('class')">${tr('לפי סוג', 'By type')}</button>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-refresh-prices" onclick="window.__refreshAssetPrices('${asset.id}')">↻ ${tr('עדכן מחירים', 'Refresh prices')}</button>
        </div>
      </div>
      <div id="prices-status" class="status-line" role="status" aria-live="polite"></div>
      ${manualHint(holdings)}
      ${donutBlock('chart-holdings', slices, { centerLabel: tr('שווי התיק', 'Portfolio value'), centerValue: formatCurrency(total), emptyText: tr('הוסף אחזקות בעריכת הפרטים למטה', 'Add holdings in the edit form below') })}
    </section>

    ${total ? `
    <section class="card" id="outlook-card">
      <div class="card-head">
        <div>
          <h2 class="card-title">🔭 ${tr('מה צפוי בהמשך', 'What lies ahead')} ${helpTip(tr('התחזית מניחה לכל סוג השקעה תשואה ותנודתיות ארוכות טווח (למשל מדד אמריקאי ~9% בשנה, תנודתיות ~16%), כולל ההפקדה החודשית ודמי הניהול. "טווח סביר" = 80% מהתרחישים במודל סטטיסטי (לוג-נורמלי). זו הערכה לתכנון — לא הבטחה.', 'Each type gets a long-run return and volatility (e.g. US index ~9%/yr, ~16% vol), incl. monthly deposits and fees. "Likely range" = 80% of modelled scenarios. A planning estimate, not a promise.'))}</h2>
          <div class="card-sub">${tr('לפי מה שאתה מחזיק היום', 'Based on what you hold today')}</div>
        </div>
        <div class="seg" role="group" aria-label="${tr('אופק', 'Horizon')}">
          ${[5, 10, 20].map(y => `<button type="button" class="seg-btn${y === 10 ? ' active' : ''}" aria-pressed="${y === 10}" onclick="window.__setOutlook(${y},this)">${y}${tr(' ש׳', 'Y')}</button>`).join('')}
        </div>
      </div>
      <div id="outlook-result">${renderOutlook(asset, 10)}</div>
      <div class="chart-wrap chart-lg"><canvas id="chart-outlook" role="img" aria-label="${tr('טווח תחזית', 'Forecast range')}"></canvas></div>
    </section>` : ''}

    ${rows.length ? `
    <section class="card">
      <div class="card-head"><h2 class="card-title">${tr('פירוט אחזקות', 'Holdings detail')}</h2></div>
      <div class="table-scroll">
        <table class="data-table">
          <thead><tr>
            <th aria-label="${tr('צבע', 'Color')}"></th><th scope="col">${tr('נייר', 'Holding')}</th><th scope="col" class="num col-qty">${tr('כמות', 'Qty')}</th>
            <th scope="col" class="num">${tr('שווי', 'Value')}</th><th scope="col" class="num">${tr('% מהתיק', '% of total')}</th><th scope="col" class="num">${tr('שינוי מעלות', 'Change from cost')}</th>
            <th scope="col" class="num col-price">${tr('צפי ל-10 שנים', 'In 10 years')}</th>
          </tr></thead>
          <tbody>${tableRows}</tbody>
          <tfoot><tr>
            <td></td><th scope="row">${tr('סה"כ', 'Total')}</th><td class="col-qty"></td>
            <td class="num strong">${formatCurrency(total)}</td><td class="num">100%</td>
            <td class="num">${tax.covered ? `<span class="ltr ${tax.gain >= 0 ? 'pos' : 'neg'}">${tax.gain >= 0 ? '+' : '−'}${formatCurrency(Math.abs(tax.gain))}</span>` : '—'}</td>
            <td class="col-price"></td>
          </tr></tfoot>
        </table>
      </div>
      ${tax.covered && tax.gain > 0 ? `
      <div class="tax-box">
        <div>${tr('מס רווחי הון משוער (25%)', 'Estimated capital-gains tax (25%)')}: <strong>${formatCurrency(tax.tax)}</strong> ${helpTip(tr('25% מהרווח הנומינלי אם תמכור היום. בפועל המס הוא על הרווח הריאלי (אחרי אינפלציה) ובקיזוז הפסדים — לכן זו הערכה עליונה. "צפי ל-10 שנים" לא כולל מס.', '25% of nominal gain if sold today; actual tax is on real gain with loss offsets — an upper estimate.'))}</div>
        <div>${tr('שווי נטו אחרי מס', 'Value after tax')}: <strong>${formatCurrency(total - tax.tax)}</strong></div>
      </div>` : ''}
    </section>` : ''}`;
}

// ─── Other assets read view ─────────────────────────────────────
function renderGenericSummary(asset, settings) {
  const f = asset.fields || {};
  const value = getAssetCurrentValue(asset);
  const ret = assetAnnualReturn(asset);
  const in20 = projectedTotal([asset], 240);
  const fees = (f.managementFee || f.depFee) ? feeImpact(asset, 240) : 0;
  const monthly = ['pension', 'hashtalamut'].includes(asset.type) ? salaryContribution(asset) : (f.monthlyContribution || 0);
  const hist = (asset.valueHistory || []);
  const review = assetReview(asset, settings);

  return `
    <section class="kpi-grid">
      ${kpi(tr('שווי נוכחי', 'Current value'), formatCurrency(value), { sub: `${tr('עודכן', 'updated')} ${relativeDate(asset.updatedAt)}` })}
      ${kpi(tr('תשואה צפויה', 'Expected return'), `${ret.toFixed(1)}%`, { sub: f.managementFee ? `${tr('דמי ניהול', 'fee')} ${f.managementFee}%` : '', help: tr('הנחת התשואה השנתית לטווח ארוך, לפני דמי ניהול. אפשר לשנות בעריכת הפרטים.', 'Long-run annual return assumption before fees.') })}
      ${kpi(tr('הפקדה חודשית', 'Monthly deposit'), formatCurrency(monthly), { help: ['pension', 'hashtalamut'].includes(asset.type) ? tr('שכר × (עובד + מעסיק' + (asset.type === 'pension' ? ' + פיצויים' : '') + ')', 'salary × (employee + employer' + (asset.type === 'pension' ? ' + severance' : '') + ')') : '' })}
      ${kpi(tr('בעוד 20 שנה', 'In 20 years'), formatCurrency(in20), { sub: fees ? `${tr('דמי ניהול יעלו', 'fees cost')} ${formatCurrency(fees)}` : '' })}
    </section>
    ${review.length ? `
    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">🩺 ${tr('חוות דעת', 'Review')}</h2>
          <div class="card-sub">${tr('בדיקה אוטומטית לפי הנתונים שהזנת — העבר עכבר על ? להסבר', 'Automatic check of your data — hover ? for details')}</div>
        </div>
      </div>
      ${reviewList(review)}
    </section>` : ''}
    ${hist.length >= 2 ? `
    <section class="card">
      <div class="card-head"><h2 class="card-title">${tr('היסטוריית שווי', 'Value history')}</h2></div>
      <div class="chart-wrap"><canvas id="chart-asset-history" role="img" aria-label="${tr('היסטוריית שווי', 'Value history')}"></canvas></div>
    </section>` : ''}`;
}

// ─── Main export ────────────────────────────────────────────────
export function renderProduct(id, type, { settings = {}, holdingsMode = 'holding' } = {}) {
  const isNew = !id;
  const asset = isNew ? { type, name: defaultAssetName(t('type.' + type), listAssets().filter(a => a.type === type).map(a => a.name)), icon: '', color: '', fields: {} } : getAsset(id);
  if (!asset) return `<div class="page">${pageHeader(tr('נכס לא נמצא', 'Asset not found'), { back: '#dashboard' })}</div>`;

  const formBody = (FORM_RENDERERS[asset.type] || formCustom)(asset.fields || {});
  const title = isNew ? `${tr('נכס חדש', 'New asset')}: ${t('type.' + asset.type)}` : `${esc(asset.icon)} ${esc(asset.name)}`;
  const actions = isNew ? '' : `
    <button type="button" class="btn btn-ghost btn-sm" onclick="window.__navigate('#simulator/${asset.id}')">${t('asset.simulate')}</button>`;

  const form = `
    <form id="asset-form" class="card form-card" onsubmit="window.__saveAsset(event, '${isNew ? 'new' : asset.id}', '${asset.type}')" novalidate>
      <div class="form-grid-name">
        ${field('name', 'field.name', asset.name || '', 'text', { hint: isNew ? tr('נקבע אוטומטית — אפשר לשנות', 'Set automatically — you can change it') : '' })}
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
        ${asset.type === 'portfolio' ? renderPortfolioSummary(asset, holdingsMode) : renderGenericSummary(asset, settings)}

        ${asset.type !== 'portfolio' ? `
        <section class="card">
          <div class="card-head">
            <h2 class="card-title">${tr('תחזית', 'Forecast')}</h2>
            ${horizonControls('window.__setProductHorizon', 240)}
          </div>
          <div class="chart-wrap chart-lg"><canvas id="chart-product" role="img" aria-label="${tr('תחזית', 'Forecast')}"></canvas></div>
        </section>` : ''}

        <details class="edit-details" ${asset.type === 'portfolio' && !(asset.fields?.holdings || []).length ? 'open' : ''}>
          <summary class="edit-summary">✏️ ${asset.type === 'portfolio' ? tr('עריכת אחזקות ופרטים', 'Edit holdings & details') : tr('עריכת פרטים', 'Edit details')}</summary>
          ${form}
        </details>`}
    </div>`;
}

export { typeColor };
