import { t, tr } from '../js/i18n.js';
import { totalMonthlyContribution, projectedTotal, getAssetCurrentValue, avgAnnualReturn, assetAnnualReturn } from '../js/calculations.js';
import { totalLiabilities, liabilitySummary } from '../js/liabilities.js';
import { formatCurrency, escapeHtml } from '../js/utils.js';
import { donutBlock, kpi, insightCard, typeColor, horizonControls, relativeDate, foldSlices, helpTip } from './ui.js';

export function buildAllocationSlices(assets, mode = 'type') {
  if (mode === 'asset') {
    const slices = assets
      .map(a => ({ label: a.name, value: getAssetCurrentValue(a), color: a.color, hash: `#product/${a.id}`, sub: t('type.' + a.type) }))
      .filter(s => s.value > 0)
      .sort((a, b) => b.value - a.value);
    return foldSlices(slices);
  }
  const map = {};
  assets.forEach(a => {
    const v = getAssetCurrentValue(a);
    if (v > 0) map[a.type] = (map[a.type] || 0) + v;
  });
  return Object.entries(map)
    .map(([type, value]) => ({ label: t('type.' + type), value, color: typeColor(type), type }))
    .sort((a, b) => b.value - a.value);
}

function monthDelta(history, currentNet) {
  const thisMonth = new Date().toISOString().slice(0, 7);
  const prev = [...history].filter(h => h.month < thisMonth).sort((a, b) => a.month.localeCompare(b.month)).at(-1);
  if (!prev) return null;
  return { delta: currentNet - prev.value, since: prev.month };
}

function renderAssetRow(asset, total) {
  const value = getAssetCurrentValue(asset);
  const ret   = assetAnnualReturn(asset);
  const pct   = total ? value / total * 100 : 0;
  return `
    <button type="button" class="row-card" onclick="window.__navigate('#product/${asset.id}')">
      <span class="row-icon" style="--c:${asset.color}" aria-hidden="true">${escapeHtml(asset.icon)}</span>
      <span class="row-main">
        <span class="row-title">${escapeHtml(asset.name)}</span>
        <span class="row-sub">${t('type.' + asset.type)} · ${tr('עודכן', 'updated')} ${relativeDate(asset.updatedAt)}</span>
      </span>
      <span class="row-end">
        <span class="row-value">${formatCurrency(value)}</span>
        <span class="row-sub">${pct.toFixed(0)}% · ${ret > 0 ? '+' : ''}${ret.toFixed(1)}%${tr(' לשנה', '/yr')}</span>
      </span>
      <span class="row-bar" style="--w:${Math.min(100, pct)}%;--c:${asset.color}" aria-hidden="true"></span>
    </button>`;
}

function renderLiabilityRow(l, inflation) {
  const s = liabilitySummary(l, inflation);
  const payoff = s.payoffMonth != null
    ? new Date(new Date().getFullYear(), new Date().getMonth() + s.payoffMonth).toLocaleDateString('he-IL', { month: 'short', year: 'numeric' })
    : '—';
  return `
    <button type="button" class="row-card row-liability" onclick="window.__navigate('#liability/${l.id}')">
      <span class="row-icon" style="--c:var(--critical)" aria-hidden="true">${escapeHtml(l.icon)}</span>
      <span class="row-main">
        <span class="row-title">${escapeHtml(l.name)}</span>
        <span class="row-sub">${t('ltype.' + l.type)} · ${l.fields?.interestRate || 0}% · ${tr('סיום', 'ends')} ${payoff}</span>
      </span>
      <span class="row-end">
        <span class="row-value neg ltr-num">−${formatCurrency(l.fields?.balance || 0)}</span>
        <span class="row-sub">${formatCurrency(s.payment)}${tr(' לחודש', '/mo')}</span>
      </span>
    </button>`;
}

function renderEmpty() {
  return `
    <section class="card onboarding">
      <div class="onboarding-emoji" aria-hidden="true">🌱</div>
      <h2>${tr('ברוך הבא ל-MyWealth', 'Welcome to MyWealth')}</h2>
      <p class="text-muted">${tr('תמונה אחת של כל הכסף שלך — נכסים, התחייבויות ותחזית. הכל נשמר רק בדפדפן שלך.', 'One picture of all your money — assets, debts and forecast. Everything stays in your browser.')}</p>
      <ol class="steps">
        <li><strong>${tr('פרופיל', 'Profile')}</strong> — ${tr('גיל, הכנסה והוצאות (דקה אחת)', 'age, income and expenses (1 minute)')}</li>
        <li><strong>${tr('נכסים', 'Assets')}</strong> — ${tr('עו"ש, פנסיה, השתלמות, תיק השקעות', 'checking, pension, study fund, portfolio')}</li>
        <li><strong>${tr('התחייבויות', 'Debts')}</strong> — ${tr('משכנתא, הלוואות', 'mortgage, loans')}</li>
      </ol>
      <div class="btn-row center">
        <button type="button" class="btn btn-primary" onclick="window.__navigate('#settings')">${tr('התחל בפרופיל', 'Start with profile')}</button>
        <button type="button" class="btn btn-ghost" onclick="window.__navigate('#product/new')">${tr('הוסף נכס', 'Add asset')}</button>
        <button type="button" class="btn btn-ghost" onclick="window.__loadDemo()">${tr('טען נתוני דוגמה', 'Load demo data')}</button>
      </div>
    </section>`;
}

export function renderDashboard({ assets, liabilities, settings, history, insights, allocMode = 'type', horizon = 240 }) {
  if (!assets.length && !liabilities.length) return `<div class="page">${renderEmpty()}</div>`;

  const totalA   = assets.reduce((s, a) => s + getAssetCurrentValue(a), 0);
  const totalL   = totalLiabilities(liabilities);
  const net      = totalA - totalL;
  const monthly  = totalMonthlyContribution(assets);
  const avgRet   = avgAnnualReturn(assets);
  const forecast = projectedTotal(assets, 240);
  const delta    = monthDelta(history, net);
  const expenses = settings.monthlyExpenses || 0;
  const income   = settings.monthlyIncome || 0;
  const liquid   = assets.filter(a => ['checking', 'kesafi'].includes(a.type)).reduce((s, a) => s + getAssetCurrentValue(a), 0);
  const emergencyMonths = expenses ? liquid / expenses : null;
  const savingsRate = income && expenses ? (income - expenses) / income * 100 : null;

  const topInsights = insights.filter(i => i.severity !== 'good').slice(0, 3);
  const slices = buildAllocationSlices(assets, allocMode);

  return `
    <div class="page">
      <section class="hero" aria-label="${t('dashboard.total')}">
        <div class="hero-top">
          <div>
            <div class="hero-label">${t('dashboard.total')}</div>
            <div class="hero-amount ltr-num">${net < 0 ? '−' : ''}${formatCurrency(Math.abs(net))}</div>
            ${delta ? `<div class="hero-delta ${delta.delta >= 0 ? 'up' : 'down'}">
              <span aria-hidden="true">${delta.delta >= 0 ? '▲' : '▼'}</span>
              ${formatCurrency(Math.abs(delta.delta))} ${tr('מאז', 'since')} ${delta.since}
            </div>` : ''}
          </div>
          <div class="hero-split">
            <div><span class="hero-mini-label">${tr('נכסים', 'Assets')}</span><span class="hero-mini">${formatCurrency(totalA)}</span></div>
            <div><span class="hero-mini-label">${tr('התחייבויות', 'Liabilities')}</span><span class="hero-mini ltr-num">${totalL ? '−' : ''}${formatCurrency(totalL)}</span></div>
          </div>
        </div>
        ${totalA > 0 && totalL > 0 ? `<div class="hero-bar" aria-hidden="true"><span style="width:${Math.min(100, totalL / totalA * 100)}%"></span></div>
        <div class="hero-bar-cap">${tr('יחס חוב לנכסים', 'Debt-to-assets')}: ${(totalL / totalA * 100).toFixed(0)}% ${helpTip(tr('סך ההתחייבויות ÷ סך הנכסים. משכנתא על דירה מגדילה את היחס באופן טבעי; חובות צרכניים (אשראי, מינוס) כדאי לסגור ראשונים.', 'Total liabilities ÷ total assets. A mortgage raises it naturally; clear consumer debt first.'))}</div>` : ''}
      </section>

      <section class="kpi-grid" aria-label="${tr('מדדים', 'Key metrics')}">
        ${kpi(t('dashboard.monthlyPmt'), formatCurrency(monthly), { icon: '➕', help: tr('סך ההפקדות החודשיות לכל הנכסים: הפקדות לתיק ולקופות + הפרשות מהשכר לפנסיה ולהשתלמות (עובד + מעסיק + פיצויים).', 'All monthly deposits: portfolio/fund deposits + salary contributions to pension and study fund (employee + employer + severance).') })}
        ${kpi(t('dashboard.avgReturn'), `${avgRet.toFixed(1)}%`, { icon: '📈', sub: tr('לפני אינפלציה', 'nominal'), help: tr('ממוצע משוקלל של התשואה השנתית הצפויה של כל הנכסים, לפי גודל כל נכס, אחרי דמי ניהול. זו הנחת תכנון ארוכת טווח — לא תשואה שהושגה.', 'Value-weighted average expected annual return of all assets, after fees. A long-run planning assumption, not past performance.') })}
        ${kpi(tr('כרית ביטחון', 'Emergency fund'), emergencyMonths != null ? `${emergencyMonths.toFixed(1)} ${tr('חודשים', 'mo')}` : '—',
          { icon: '🛟', tone: emergencyMonths == null ? '' : emergencyMonths < 3 ? 'critical' : emergencyMonths <= 12 ? 'good' : '', sub: emergencyMonths == null ? tr('הזן הוצאות בפרופיל', 'add expenses in profile') : tr('יעד: 3–6', 'target: 3–6'), help: tr('כמה חודשים תוכל לחיות מכסף נזיל (עו״ש + קרן כספית) בלי הכנסה: יתרה נזילה ÷ הוצאה חודשית. מומלץ 3–6 חודשים.', 'How many months liquid cash (checking + money-market) covers your spending. 3–6 is recommended.') })}
        ${kpi(tr('שיעור חיסכון', 'Savings rate'), savingsRate != null ? `${savingsRate.toFixed(0)}%` : '—',
          { icon: '💰', tone: savingsRate == null ? '' : savingsRate < 10 ? 'critical' : savingsRate >= 20 ? 'good' : '', sub: savingsRate == null ? tr('הזן הכנסה בפרופיל', 'add income in profile') : tr('יעד: 20%+', 'target: 20%+'), help: tr('(הכנסה נטו − הוצאות) ÷ הכנסה נטו. מעל 20% נחשב טוב; ככל שגבוה יותר — עצמאות כלכלית מגיעה מוקדם יותר.', '(net income − spending) ÷ net income. 20%+ is good; higher means earlier financial independence.') })}
      </section>

      ${topInsights.length ? `
      <section class="card">
        <div class="card-head">
          <h2 class="card-title">${tr('המלצות בשבילך', 'Recommendations for you')}</h2>
          <button type="button" class="link-btn" onclick="window.__navigate('#planning')">${tr(`כל ההמלצות (${insights.length})`, `All (${insights.length})`)} ›</button>
        </div>
        <div class="insight-list">${topInsights.map(i => insightCard(i, { compact: true })).join('')}</div>
      </section>` : ''}

      ${assets.length ? `
      <section class="card">
        <div class="card-head">
          <h2 class="card-title">${tr('פיזור הנכסים', 'Allocation')}</h2>
          <div class="seg" role="group" aria-label="${tr('תצוגה', 'View')}">
            <button type="button" class="seg-btn${allocMode === 'type' ? ' active' : ''}" aria-pressed="${allocMode === 'type'}" onclick="window.__setAllocMode('type')">${tr('לפי סוג', 'By type')}</button>
            <button type="button" class="seg-btn${allocMode === 'asset' ? ' active' : ''}" aria-pressed="${allocMode === 'asset'}" onclick="window.__setAllocMode('asset')">${tr('לפי נכס', 'By asset')}</button>
          </div>
        </div>
        ${donutBlock('chart-allocation', slices, { centerLabel: tr('סה"כ נכסים', 'Total assets'), centerValue: formatCurrency(totalA) })}
      </section>` : ''}

      <section class="card">
        <div class="card-head">
          <div>
            <h2 class="card-title">${tr('תחזית שווי נקי', 'Net worth forecast')}</h2>
            <div class="card-sub">${tr('בעוד 20 שנה (נכסים)', 'In 20 years (assets)')}: <strong>${formatCurrency(forecast)}</strong></div>
          </div>
          ${horizonControls('window.__setHorizon', horizon)}
        </div>
        <div class="chart-wrap chart-lg"><canvas id="chart-global" role="img" aria-label="${tr('תחזית שווי נקי', 'Net worth forecast')}"></canvas></div>
      </section>

      ${history.length >= 2 ? `
      <section class="card">
        <div class="card-head"><h2 class="card-title">${tr('היסטוריית שווי נקי', 'Net worth history')}</h2></div>
        <div class="chart-wrap"><canvas id="chart-history" role="img" aria-label="${tr('היסטוריית שווי נקי', 'Net worth history')}"></canvas></div>
      </section>` : ''}

      <section>
        <div class="section-head">
          <h2 class="section-title">${t('dashboard.title')} <span class="count">${assets.length}</span></h2>
          <button type="button" class="link-btn" onclick="window.__navigate('#update')">${tr('עדכון מהיר', 'Quick update')} ›</button>
        </div>
        <div class="row-list">${assets.map(a => renderAssetRow(a, totalA)).join('') || `<div class="empty-mini">${tr('אין נכסים', 'No assets')}</div>`}</div>
      </section>

      <section>
        <div class="section-head">
          <h2 class="section-title">${tr('התחייבויות', 'Liabilities')} <span class="count">${liabilities.length}</span></h2>
          <button type="button" class="link-btn" onclick="window.__navigate('#liability/new')">+ ${tr('הוסף התחייבות', 'Add liability')}</button>
        </div>
        <div class="row-list">${liabilities.map(l => renderLiabilityRow(l, settings.inflationRate || 0)).join('') || `<div class="empty-mini">${tr('אין התחייבויות — מצוין, או שעוד לא הוספת משכנתא/הלוואה', 'No liabilities yet')}</div>`}</div>
      </section>

      <section class="sim-banner">
        <div>
          <div class="sim-banner-title">${t('dashboard.openSim')}</div>
          <div class="text-muted small">${t('dashboard.simSub')}</div>
        </div>
        <button type="button" class="btn btn-primary btn-sm" onclick="window.__navigate('#simulator')">${t('dashboard.openSim')}</button>
      </section>
    </div>`;
}
