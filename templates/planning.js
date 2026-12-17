import { t, tr, getLanguage } from '../js/i18n.js';
import { computeTargetForecast, computeRequiredMonthly, getAssetCurrentValue, fiAnalysis, pensionAnnuity, feeImpact, monthsToRetirement } from '../js/calculations.js';
import { liabilitySummary, extraPaymentImpact } from '../js/liabilities.js';
import { formatCurrency, escapeHtml } from '../js/utils.js';
import { insightCard, pageHeader, typeColor, helpTip } from './ui.js';

const esc = v => escapeHtml(v ?? '');

function numInput(id, value, { min = 0, max = '', step = 1, width = '', handler = 'window.__savePlanning()', suffix = '', label = '', help = '' } = {}) {
  return `
    <label class="inline-field">
      <span class="inline-label">${label}${help ? ' ' + helpTip(help, label) : ''}</span>
      <span class="input-wrap${suffix ? ' has-suffix' : ''}">
        <input type="number" inputmode="decimal" class="form-input compact" id="${id}" value="${value ?? ''}" min="${min}" ${max !== '' ? `max="${max}"` : ''} step="${step}" ${width ? `style="width:${width}"` : ''} oninput="${handler}">
        ${suffix ? `<span class="input-suffix">${suffix}</span>` : ''}
      </span>
    </label>`;
}

// ─── Financial independence ─────────────────────────────────────
export function renderFiResult(assets, settings) {
  const fi = fiAnalysis(assets, settings);
  if (!fi.fiNumber) {
    return `<p class="text-muted">${tr('הזן הוצאה חודשית צפויה כדי לחשב.', 'Enter expected monthly spending to calculate.')}</p>`;
  }
  const pct = Math.round(fi.progress * 100);
  const when = fi.yearsToFi === null
    ? tr('לא בטווח 50 השנים הקרובות בקצב הנוכחי', 'Not within 50 years at the current pace')
    : fi.yearsToFi === 0 ? tr('כבר עכשיו! 🎉', 'Already there! 🎉')
    : tr(`בעוד ${fi.yearsToFi} שנים${fi.ageAtFi ? ` · בגיל ${fi.ageAtFi}` : ''} · ${new Date().getFullYear() + fi.yearsToFi}`,
         `In ${fi.yearsToFi} years${fi.ageAtFi ? ` · age ${fi.ageAtFi}` : ''} · ${new Date().getFullYear() + fi.yearsToFi}`);
  return `
    <div class="fi-grid">
      <div>
        <div class="kpi-label">${tr('היעד שלך (בערכי היום)', 'Your FI number (today\'s money)')}</div>
        <div class="big-number">${formatCurrency(fi.fiNumber)}</div>
        <div class="form-hint">${tr(`= הוצאה שנתית ÷ ${settings.withdrawalRate || 4}%`, `= annual spend ÷ ${settings.withdrawalRate || 4}%`)}</div>
      </div>
      <div>
        <div class="kpi-label">${tr('מתי?', 'When?')}</div>
        <div class="big-number accent">${when}</div>
      </div>
    </div>
    <div class="progress" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${tr('התקדמות ליעד', 'Progress')}">
      <span style="width:${pct}%"></span>
    </div>
    <div class="progress-cap">
      <span>${tr('נכסים נזילים היום', 'Investable today')}: <strong>${formatCurrency(fi.currentInvestable)}</strong> (${pct}%)</span>
      <span>${tr('מאפשרים כבר היום', 'Already supports')}: <strong>${formatCurrency(fi.safeMonthlyIncomeToday)}</strong>${tr(' לחודש', '/mo')}</span>
    </div>
    <div class="chart-wrap chart-lg"><canvas id="chart-fi" role="img" aria-label="${tr('נכסים נזילים מול יעד', 'Investable vs FI number')}"></canvas></div>
    <p class="form-hint">${tr('החישוב כולל נכסים נזילים להשקעה (ללא קרן פנסיה ונדל"ן), בערכי היום (אחרי אינפלציה), ולפני מס.', 'Includes investable assets only (no pension or real estate), in today\'s money, before tax.')}</p>`;
}

function renderFiCard(assets, settings) {
  return `
    <section class="card" id="fi-card">
      <div class="card-head">
        <div>
          <h2 class="card-title">🏁 ${tr('עצמאות כלכלית', 'Financial independence')}</h2>
          <div class="card-sub">${tr('מתי הנכסים יממנו את ההוצאות שלך לתמיד', 'When your assets can fund your spending for good')}</div>
        </div>
      </div>
      <div class="inline-fields">
        ${numInput('pl-ret-exp', settings.retirementExpenses || settings.monthlyExpenses || '', { label: tr('הוצאה חודשית בפרישה', 'Monthly spend in retirement'), step: 500, suffix: '₪', width: '130px' })}
        ${numInput('pl-wr', settings.withdrawalRate || 4, { label: tr('שיעור משיכה', 'Withdrawal rate'), help: tr('כמה אחוז מהתיק אפשר למשוך כל שנה בפרישה בלי שייגמר. ״כלל ה-4%״ מבוסס על מחקרים היסטוריים; 3.5% שמרני יותר לפרישה מוקדמת.', 'Share of the portfolio you can withdraw yearly without running out. The 4% rule comes from historical studies; 3.5% is safer for early retirement.'), step: 0.25, max: 10, suffix: '%', width: '90px' })}
        ${numInput('pl-age', settings.currentAge || '', { label: t('target.currentAge'), min: 1, max: 99, width: '80px' })}
      </div>
      <div id="fi-result">${renderFiResult(assets, settings)}</div>
    </section>`;
}

// ─── Pension annuity ────────────────────────────────────────────
export function renderPensionResult(assets, settings) {
  const p = pensionAnnuity(assets, settings);
  if (!assets.some(a => a.type === 'pension')) return `<p class="text-muted">${tr('הוסף קרן פנסיה כדי לראות הערכת קצבה.', 'Add a pension fund to estimate your annuity.')}</p>`;
  if (!p.hasAge) return `<p class="text-muted">${tr('הזן גיל נוכחי כדי לחשב.', 'Enter your current age.')}</p>`;
  const income = settings.monthlyIncome || 0;
  const repl = income ? p.real / income * 100 : null;
  return `
    <div class="fi-grid">
      <div>
        <div class="kpi-label">${tr('קצבה חודשית משוערת (בערכי היום)', 'Estimated monthly pension (today\'s money)')}</div>
        <div class="big-number accent">${formatCurrency(p.real)}</div>
        <div class="form-hint">${tr('נומינלי', 'Nominal')}: ${formatCurrency(p.nominal)} · ${tr('צבירה בפרישה', 'balance at retirement')}: ${formatCurrency(p.balanceAtRetirement)}</div>
      </div>
      ${repl != null ? `
      <div>
        <div class="kpi-label">${tr('שיעור תחלופה', 'Replacement rate')}</div>
        <div class="big-number">${repl.toFixed(0)}%</div>
        <div class="form-hint">${tr('מההכנסה נטו היום · יעד מקובל: 60%–70%', 'of today\'s net income · common target: 60–70%')}</div>
      </div>` : ''}
    </div>`;
}

function renderPensionCard(assets, settings) {
  return `
    <section class="card" id="pension-card">
      <div class="card-head">
        <div>
          <h2 class="card-title">🏛️ ${tr('קצבת פנסיה צפויה', 'Expected pension')}</h2>
          <div class="card-sub">${tr('צבירה צפויה בגיל פרישה ÷ מקדם המרה', 'Projected balance at retirement ÷ conversion factor')}</div>
        </div>
      </div>
      <div class="inline-fields">
        ${numInput('pl-ret-age', settings.retirementAge || 67, { label: tr('גיל פרישה', 'Retirement age'), min: 40, max: 80, width: '80px' })}
        ${numInput('pl-factor', settings.annuityFactor || 200, { label: tr('מקדם המרה', 'Conversion factor'), help: tr('המספר שבו מחלקים את הצבירה כדי לקבל את הקצבה החודשית. מקדם 200 פירושו ש-1,000,000 ₪ = 5,000 ₪ לחודש. המקדם שלך מופיע בדוח השנתי של הקרן (בדרך כלל 190–210).', 'The balance is divided by this to get the monthly pension. 200 means 1,000,000 = 5,000 a month. Yours is in the annual statement (usually 190–210).'), min: 100, max: 300, step: 1, width: '90px' })}
      </div>
      <div id="pension-result">${renderPensionResult(assets, settings)}</div>
    </section>`;
}

// ─── Target forecast (kept from v1) ─────────────────────────────
export function renderTargetResult(forecast, requiredMonthly = 0, targetAmount = 0) {
  const isHe = getLanguage() === 'he';
  return `
    <div class="fi-grid">
      <div>
        <div class="kpi-label">${isHe ? `בשנת ${forecast.yearAt}` : `Year ${forecast.yearAt}`}${forecast.ageAt ? (isHe ? ` · גיל ${forecast.ageAt}` : ` · age ${forecast.ageAt}`) : ''}</div>
        <div class="big-number">${formatCurrency(forecast.total)}</div>
        ${forecast.realValue != null ? `<div class="form-hint">${formatCurrency(Math.round(forecast.realValue))} ${tr('בערכי היום', "in today's money")}</div>` : ''}
      </div>
      <div>
        ${targetAmount > 0
          ? requiredMonthly > 0
            ? `<div class="kpi-label">${tr(`תוספת חודשית נדרשת ליעד ${formatCurrency(targetAmount)}`, `Extra monthly needed for ${formatCurrency(targetAmount)}`)}</div>
               <div class="big-number accent">+${formatCurrency(requiredMonthly)}</div>`
            : `<div class="status-pill status-good">✓ ${tr('במסלול — התחזית עולה על היעד', 'On track — forecast exceeds target')}</div>`
          : `<div class="form-hint">${tr('הזן יעד סכום כדי לחשב כמה צריך להוסיף בחודש.', 'Enter a target amount to see the monthly gap.')}</div>`}
      </div>
    </div>`;
}

function renderTargetCard(assets, settings) {
  const { targetMode = 'years', targetValue = 20, currentAge = 0, inflationRate = 3, targetAmount = 0 } = settings;
  const forecast = computeTargetForecast(assets, { targetMode, targetValue, currentAge, inflationRate });
  const req = targetAmount ? computeRequiredMonthly(assets, { targetMode, targetValue, currentAge, targetAmount }) : 0;
  return `
    <section class="card">
      <div class="card-head"><h2 class="card-title">🎯 ${t('target.title')}</h2></div>
      <div class="inline-fields">
        <label class="inline-field">
          <span class="inline-label">${tr('מתי', 'When')}</span>
          <span class="input-wrap" style="display:flex;gap:6px">
            <select class="form-input compact" id="target-mode" onchange="window.__saveTarget()">
              <option value="years" ${targetMode === 'years' ? 'selected' : ''}>${t('target.modeYears')} (${t('target.years')})</option>
              <option value="age" ${targetMode === 'age' ? 'selected' : ''}>${t('target.modeAge')}</option>
              <option value="year" ${targetMode === 'year' ? 'selected' : ''}>${t('target.modeYear')}</option>
            </select>
            <input type="number" inputmode="numeric" class="form-input compact" id="target-value" value="${targetValue}" min="1" step="1" style="width:80px" oninput="window.__saveTarget()">
          </span>
        </label>
        ${numInput('target-amount', targetAmount || '', { label: tr('יעד סכום', 'Target amount'), step: 10000, suffix: '₪', width: '130px', handler: 'window.__saveTarget()' })}
        ${numInput('target-inflation', inflationRate, { label: tr('אינפלציה', 'Inflation'), step: 0.5, max: 20, suffix: '%', width: '80px', handler: 'window.__saveTarget()' })}
      </div>
      <div id="target-result">${renderTargetResult(forecast, req, targetAmount)}</div>
    </section>`;
}

// ─── Fees ───────────────────────────────────────────────────────
function renderFeesCard(assets, settings) {
  const months = monthsToRetirement(settings) || 240;
  const rows = assets
    .filter(a => (a.fields?.managementFee || 0) > 0 || (a.fields?.depFee || 0) > 0)
    .map(a => ({ a, cost: feeImpact(a, months) }))
    .filter(r => r.cost > 0)
    .sort((x, y) => y.cost - x.cost);
  if (!rows.length) return '';
  const total = rows.reduce((s, r) => s + r.cost, 0);
  return `
    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">🏷️ ${tr('כמה עולים לך דמי הניהול', 'What fees will cost you')}</h2>
          <div class="card-sub">${tr(`עד ${months === 240 ? '20 שנה' : `גיל ${settings.retirementAge || 67}`} — סה"כ`, `Until ${months === 240 ? '20 years' : `age ${settings.retirementAge || 67}`} — total`) } <strong>${formatCurrency(total)}</strong></div>
        </div>
      </div>
      <div class="chart-wrap" style="height:${Math.max(120, rows.length * 44)}px"><canvas id="chart-fees" role="img" aria-label="${tr('עלות דמי ניהול לפי נכס', 'Fee cost per asset')}"></canvas></div>
      <table class="data-table compact-table">
        <thead><tr><th scope="col">${tr('נכס', 'Asset')}</th><th scope="col" class="num">${tr('דמי ניהול', 'Fee')}</th><th scope="col" class="num">${tr('עלות מצטברת', 'Total cost')}</th></tr></thead>
        <tbody>${rows.map(r => `<tr><th scope="row">${esc(r.a.icon)} ${esc(r.a.name)}</th><td class="num">${r.a.fields.managementFee || 0}%${r.a.fields.depFee ? ` + ${r.a.fields.depFee}%` : ''}</td><td class="num strong">${formatCurrency(r.cost)}</td></tr>`).join('')}</tbody>
      </table>
    </section>`;
}

export function feeBars(assets, settings) {
  const months = monthsToRetirement(settings) || 240;
  return assets
    .filter(a => (a.fields?.managementFee || 0) > 0 || (a.fields?.depFee || 0) > 0)
    .map(a => ({ label: a.name, value: Math.round(feeImpact(a, months)), color: typeColor(a.type) }))
    .filter(b => b.value > 0)
    .sort((x, y) => y.value - x.value);
}

// ─── Debt payoff ────────────────────────────────────────────────
export function renderDebtResult(liabilities, extra, inflation) {
  const sorted = [...liabilities].filter(l => (l.fields?.balance || 0) > 0)
    .sort((a, b) => (b.fields.interestRate || 0) - (a.fields.interestRate || 0));
  if (!sorted.length) return '';
  const target = sorted[0];
  const impact = extra > 0 ? extraPaymentImpact(target, extra, inflation) : null;
  return `
    <ol class="debt-list">
      ${sorted.map((l, i) => {
        const s = liabilitySummary(l, inflation);
        return `<li class="debt-item${i === 0 ? ' first' : ''}">
          <span class="debt-rank">${i + 1}</span>
          <span class="row-main"><span class="row-title">${esc(l.name)}</span><span class="row-sub">${l.fields.interestRate || 0}% · ${formatCurrency(l.fields.balance)} · ${formatCurrency(s.payment)}${tr(' לחודש', '/mo')}</span></span>
          <span class="row-end"><span class="row-sub">${tr('ריבית שנותרה', 'interest left')}</span><span class="row-value">${formatCurrency(s.totalInterest)}</span></span>
        </li>`;
      }).join('')}
    </ol>
    ${impact ? `<div class="callout">
      ${tr(`הפניית ${formatCurrency(extra)} נוספים בחודש ל"${esc(target.name)}" (הריבית הגבוהה ביותר) תחסוך כ-<strong>${formatCurrency(impact.interestSaved)}</strong> ריבית${impact.monthsSaved ? ` ותקצר <strong>${impact.monthsSaved}</strong> חודשים` : ''}.`,
           `Putting an extra ${formatCurrency(extra)}/month into "${esc(target.name)}" (highest rate) saves about <strong>${formatCurrency(impact.interestSaved)}</strong>${impact.monthsSaved ? ` and <strong>${impact.monthsSaved}</strong> months` : ''}.`)}
    </div>` : ''}`;
}

function renderDebtCard(liabilities, settings) {
  if (!liabilities.some(l => (l.fields?.balance || 0) > 0)) return '';
  return `
    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">🧯 ${tr('תוכנית החזר חובות', 'Debt payoff plan')}</h2>
          <div class="card-sub">${tr('שיטת "מפולת": קודם הריבית הגבוהה — הכי זול בסך הכל', 'Avalanche: highest rate first — cheapest overall')}</div>
        </div>
      </div>
      <div class="inline-fields">
        ${numInput('pl-extra', 500, { label: tr('תוספת חודשית להחזר', 'Extra monthly payment'), step: 100, suffix: '₪', width: '120px', handler: 'window.__debtExtra(this.value)' })}
      </div>
      <div id="debt-result">${renderDebtResult(liabilities, 500, settings.inflationRate || 0)}</div>
    </section>`;
}

// ─── Rebalancing (kept from v1, restyled) ───────────────────────
function renderRebalancingCard(assets, targetAllocation) {
  const total = assets.reduce((s, a) => s + getAssetCurrentValue(a), 0);
  if (!total) return '';
  const typeMap = {};
  assets.forEach(a => { const v = getAssetCurrentValue(a); if (v > 0) typeMap[a.type] = (typeMap[a.type] || 0) + v; });
  const rows = Object.entries(typeMap).sort((a, b) => b[1] - a[1]).map(([type, value]) => {
    const cur = value / total * 100;
    const tgt = Number(targetAllocation[type]) || 0;
    const drift = cur - tgt;
    const tone = Math.abs(drift) < 2 ? 'good' : drift > 0 ? 'warning' : 'critical';
    const diffValue = tgt ? (tgt / 100 * total) - value : 0;
    return `
      <div class="rebal-row">
        <div class="rebal-top">
          <span class="rebal-name"><span class="legend-swatch" style="background:${typeColor(type)}" aria-hidden="true"></span>${t('type.' + type)}</span>
          <span class="rebal-nums">
            <span class="text-muted">${cur.toFixed(1)}%</span>
            <input type="number" inputmode="decimal" class="form-input compact" style="width:72px" value="${tgt || ''}" placeholder="${tr('יעד', 'target')}%"
                   min="0" max="100" step="1" aria-label="${tr('יעד', 'Target')} ${t('type.' + type)}" oninput="window.__saveRebalance('${type}', this.value)">
            <span id="rebalance-drift-${type}" class="drift drift-${tone}" ${tgt ? '' : 'hidden'}>${drift >= 0 ? '+' : ''}${drift.toFixed(1)}%${diffValue ? ` · ${diffValue > 0 ? tr('להוסיף', 'add') : tr('להפחית', 'reduce')} ${formatCurrency(Math.abs(diffValue))}` : ''}</span>
          </span>
        </div>
        <div class="meter" aria-hidden="true">
          <span class="meter-fill" style="width:${Math.min(100, cur)}%;background:${typeColor(type)}"></span>
          ${tgt ? `<span class="meter-target" style="inset-inline-start:${Math.min(100, tgt)}%"></span>` : ''}
        </div>
      </div>`;
  }).join('');
  const sum = Object.values(targetAllocation).reduce((s, v) => s + (Number(v) || 0), 0);
  const warn = sum > 0 && Math.abs(sum - 100) > 1;
  return `
    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">⚖️ ${tr('איזון תיק', 'Rebalancing')}</h2>
          <div class="card-sub">${tr('הגדר יעד באחוזים לכל סוג נכס; הקו האנכי מסמן את היעד', 'Set a target % per asset type; the tick marks the target')}</div>
        </div>
      </div>
      ${rows}
      <div id="rebalance-warning" class="form-hint warn" ${warn ? '' : 'hidden'}>${warn ? tr(`סה"כ יעד: ${sum}% (צריך להיות 100%)`, `Target total: ${sum}% (should be 100%)`) : ''}</div>
    </section>`;
}

// ─── Main ───────────────────────────────────────────────────────
export function renderPlanning({ assets, liabilities, settings, insights }) {
  const groups = { high: [], medium: [], low: [], good: [] };
  insights.forEach(i => groups[i.severity]?.push(i));
  const ordered = [...groups.high, ...groups.medium, ...groups.low, ...groups.good];

  return `
    <div class="page">
      ${pageHeader(tr('תכנון והמלצות', 'Planning & advice'), { sub: tr('מבוסס על הנתונים שלך — לא ייעוץ השקעות מוסמך', 'Based on your data — not licensed investment advice') })}

      <section>
        <div class="section-head"><h2 class="section-title">${tr('המלצות', 'Recommendations')} <span class="count">${insights.length}</span></h2>
          ${(settings.dismissedInsights || []).length ? `<button type="button" class="link-btn" onclick="window.__resetInsights()">${tr('הצג הסתרות', 'Show dismissed')}</button>` : ''}
        </div>
        <div class="insight-list">${ordered.map(i => insightCard(i)).join('') || `<div class="empty-mini">${tr('אין המלצות כרגע 🎉', 'Nothing to suggest right now 🎉')}</div>`}</div>
      </section>

      ${renderFiCard(assets, settings)}
      ${renderPensionCard(assets, settings)}
      ${renderTargetCard(assets, settings)}
      ${renderDebtCard(liabilities, settings)}
      ${renderFeesCard(assets, settings)}
      ${renderRebalancingCard(assets, settings.targetAllocation || {})}
    </div>`;
}
