import { t, tr } from '../js/i18n.js';
import { totalMonthlyContribution, projectedTotal, getAssetCurrentValue, avgAnnualReturn, assetAnnualReturn, fiAnalysis } from '../js/calculations.js';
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

/** Change since the end of last year (or the first month recorded this year). */
function ytdDelta(history, currentNet) {
  const year = String(new Date().getFullYear());
  const sorted = [...history].sort((a, b) => a.month.localeCompare(b.month));
  const base = sorted.filter(h => h.month < year).at(-1) || sorted.find(h => h.month.startsWith(year));
  if (!base || base.month === new Date().toISOString().slice(0, 7)) return null;
  return { delta: currentNet - base.value, pct: base.value ? (currentNet - base.value) / Math.abs(base.value) * 100 : null };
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

const DAY = 86400000;
const fmtDate = d => new Date(d).toLocaleDateString('he-IL', { day: 'numeric', month: 'short', year: 'numeric' });
const signed = v => `${v >= 0 ? '+' : '−'}${formatCurrency(Math.abs(v))}`;

/** Change in an asset's value over the last ~30 days, from its own value history. */
export function monthChange(asset) {
  const hist = asset.valueHistory || [];
  if (hist.length < 2) return null;
  const now = getAssetCurrentValue(asset);
  const cutoff = new Date(Date.now() - 30 * DAY).toISOString().slice(0, 10);
  const older = hist.filter(p => p.date <= cutoff).at(-1)
    || (hist[0].date <= new Date(Date.now() - 7 * DAY).toISOString().slice(0, 10) ? hist[0] : null);
  if (!older || !older.value) return null;
  return { delta: now - older.value, pct: (now - older.value) / older.value * 100 };
}

/** Today's move of every market-priced holding across all portfolios. */
export function marketToday(assets) {
  const rows = [];
  assets.filter(a => a.type === 'portfolio').forEach(a => (a.fields?.holdings || []).forEach(h => {
    if (h.dayChangePct == null || h.priceSource === 'manual' || !h.totalValue) return;
    const delta = h.totalValue * h.dayChangePct / (100 + h.dayChangePct);
    rows.push({ name: h.name || h.ticker, ticker: h.ticker, pct: h.dayChangePct, delta, value: h.totalValue, at: h.priceUpdatedAt, assetId: a.id });
  }));
  if (!rows.length) return null;
  const delta = rows.reduce((s, r) => s + r.delta, 0);
  const base = rows.reduce((s, r) => s + r.value - r.delta, 0);
  const movers = [...rows].sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct)).slice(0, 3);
  const at = rows.map(r => r.at).filter(Boolean).sort().at(-1);
  return { delta, pct: base ? delta / base * 100 : 0, movers, at };
}

/** Dated things coming up in the next 12 months, plus housekeeping reminders. */
export function upcomingEvents(assets, liabilities, settings) {
  const now = Date.now(), horizon = now + 365 * DAY;
  const ev = [];
  const add = (date, icon, text, hash) => { const t = new Date(date).getTime(); if (t >= now - DAY && t <= horizon) ev.push({ t, icon, text, hash }); };
  assets.forEach(a => {
    const f = a.fields || {};
    if (a.type === 'deposit' && f.maturityDate) add(f.maturityDate, '🏧', tr(`${a.name} — פירעון הפיקדון`, `${a.name} — deposit matures`), `#product/${a.id}`);
    if (f.liquidityDate) add(f.liquidityDate, '🎓', tr(`${a.name} — הופך לנזיל`, `${a.name} — becomes liquid`), `#product/${a.id}`);
  });
  liabilities.forEach(l => { if (l.fields?.endDate) add(l.fields.endDate, '🎉', tr(`${l.name} — התשלום האחרון`, `${l.name} — final payment`), `#liability/${l.id}`); });
  ev.sort((a, b) => a.t - b.t);
  return ev;
}

function todoList(assets, settings) {
  const todo = [];
  const stale = assets.filter(a => a.type !== 'portfolio' && Date.now() - new Date(a.updatedAt || 0).getTime() > 35 * DAY);
  if (stale.length) todo.push({ icon: '🔄', text: tr(`${stale.length} נכסים לא עודכנו מעל חודש`, `${stale.length} assets not updated for a month`), action: `window.__navigate('#update')`, btn: tr('עדכון מהיר', 'Quick update') });
  const lastBackup = settings.lastBackup ? new Date(settings.lastBackup).getTime() : 0;
  if (Date.now() - lastBackup > 30 * DAY) todo.push({ icon: '💾', text: lastBackup ? tr(`גיבוי אחרון לפני ${Math.floor((Date.now() - lastBackup) / DAY)} ימים`, 'Last backup over a month ago') : tr('עוד לא גיבית את הנתונים', 'No backup yet'), action: 'window.__exportData()', btn: tr('גבה עכשיו', 'Back up') });
  return todo;
}

function renderToday(assets, settings, events) {
  const m = marketToday(assets);
  const todo = todoList(assets, settings);
  const soon = events.filter(e => e.t - Date.now() < 45 * DAY).slice(0, 2);
  const time = m?.at ? new Date(m.at).toLocaleString('he-IL', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  return `
    <section class="card today-card" style="--o:2" aria-label="${tr('היום', 'Today')}">
      <div class="card-head">
        <h2 class="card-title">${tr('היום', 'Today')}</h2>
        <span class="card-sub">${new Date().toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
      </div>
      ${m ? `
      <div class="today-market">
        <div class="kpi-label">${tr('תיקי ההשקעות היום', 'Portfolios today')} ${helpTip(tr('השינוי היומי של כל הניירות עם מחיר אוטומטי, לפי מחיר הסגירה הקודם. המחירים מתעדכנים כל 3 שעות בימי מסחר.', 'Daily move of all auto-priced holdings vs the previous close. Prices update every 3 hours on trading days.'))}</div>
        <div class="today-delta ${m.delta >= 0 ? 'pos' : 'neg'}"><span class="ltr-num">${signed(m.delta)}</span> <span class="today-pct ltr">${m.pct >= 0 ? '▲' : '▼'} ${Math.abs(m.pct).toFixed(2)}%</span></div>
        ${time ? `<div class="form-hint">${tr('מחירים נכון ל', 'Prices as of')}${time}</div>` : ''}
        <ul class="movers">${m.movers.map(x => `
          <li><button type="button" class="mover" onclick="window.__navigate('#product/${x.assetId}')">
            <span class="mover-name">${escapeHtml(x.name)}</span>
            <span class="chg ltr ${x.pct >= 0 ? 'up' : 'down'}">${x.pct >= 0 ? '▲' : '▼'} ${Math.abs(x.pct).toFixed(2)}%</span></button></li>`).join('')}</ul>
      </div>` : `<p class="text-muted small">${tr('הוסף תיק השקעות כדי לראות כאן את התנועה היומית.', 'Add a portfolio to see daily moves here.')}</p>`}
      ${todo.length || soon.length ? `<ul class="todo">
        ${todo.map(x => `<li><span aria-hidden="true">${x.icon}</span><span>${x.text}</span><button type="button" class="link-btn" onclick="${x.action}">${x.btn} ›</button></li>`).join('')}
        ${soon.map(e => `<li><span aria-hidden="true">${e.icon}</span><span>${escapeHtml(e.text)} · ${fmtDate(e.t)}</span><button type="button" class="link-btn" onclick="window.__navigate('${e.hash}')">${tr('פתח', 'Open')} ›</button></li>`).join('')}
      </ul>` : `<div class="todo-done">✓ ${tr('הכל מעודכן', 'All up to date')}</div>`}
    </section>`;
}

function renderAssetTable(assets, total) {
  const rows = [...assets].sort((a, b) => getAssetCurrentValue(b) - getAssetCurrentValue(a)).map(a => {
    const v = getAssetCurrentValue(a), pct = total ? v / total * 100 : 0, mc = monthChange(a), ret = assetAnnualReturn(a);
    return `
      <tr class="click-row" onclick="window.__navigate('#product/${a.id}')">
        <th scope="row"><a class="asset-cell" href="#product/${a.id}" onclick="event.stopPropagation()">
          <span class="row-icon sm" style="--c:${a.color}" aria-hidden="true">${escapeHtml(a.icon)}</span>
          <span><span class="cell-title">${escapeHtml(a.name)}</span><span class="cell-sub">${t('type.' + a.type)}</span></span></a></th>
        <td class="num strong">${formatCurrency(v)}</td>
        <td class="share-cell"><span class="share-bar" aria-hidden="true"><span style="width:${Math.min(100, pct)}%;background:${a.color}"></span></span><span class="num">${pct.toFixed(1)}%</span></td>
        <td class="num">${mc ? `<div class="${mc.delta >= 0 ? 'pos' : 'neg'}"><span class="ltr">${signed(mc.delta)}</span></div><div class="cell-sub"><span class="ltr">${mc.pct >= 0 ? '+' : ''}${mc.pct.toFixed(1)}%</span></div>` : '<span class="text-muted">—</span>'}</td>
        <td class="num">${ret.toFixed(1)}%</td>
        <td class="num text-muted">${relativeDate(a.updatedAt)}</td>
      </tr>`;
  }).join('');
  return `
    <div class="table-scroll only-desktop">
      <table class="data-table asset-table">
        <thead><tr>
          <th scope="col">${tr('נכס', 'Asset')}</th><th scope="col" class="num">${tr('שווי', 'Value')}</th>
          <th scope="col">${tr('חלק מהנכסים', 'Share')}</th>
          <th scope="col" class="num">${tr('שינוי בחודש', '30-day change')} ${helpTip(tr('ההפרש בין השווי היום לשווי שנרשם לפני כחודש (מכל עדכון שעשית). כולל הפקדות — לא רק תשואה.', 'Value today minus value about a month ago, from your own updates. Includes deposits, not only returns.'))}</th>
          <th scope="col" class="num">${tr('תשואה צפויה', 'Exp. return')}</th><th scope="col" class="num">${tr('עודכן', 'Updated')}</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

function renderLiabilityTable(liabilities, inflation) {
  const rows = liabilities.map(l => {
    const s = liabilitySummary(l, inflation);
    const payoff = s.payoffMonth != null ? new Date(new Date().getFullYear(), new Date().getMonth() + s.payoffMonth).toLocaleDateString('he-IL', { month: 'short', year: 'numeric' }) : '—';
    return `
      <tr class="click-row" onclick="window.__navigate('#liability/${l.id}')">
        <th scope="row"><a class="asset-cell" href="#liability/${l.id}" onclick="event.stopPropagation()">
          <span class="row-icon sm" style="--c:var(--critical)" aria-hidden="true">${escapeHtml(l.icon)}</span>
          <span><span class="cell-title">${escapeHtml(l.name)}</span><span class="cell-sub">${t('ltype.' + l.type)}</span></span></a></th>
        <td class="num strong neg ltr-num">−${formatCurrency(l.fields?.balance || 0)}</td>
        <td class="num">${l.fields?.interestRate || 0}%</td>
        <td class="num">${formatCurrency(s.payment)}</td>
        <td class="num">${payoff}</td>
      </tr>`;
  }).join('');
  return `
    <div class="table-scroll only-desktop">
      <table class="data-table asset-table">
        <thead><tr><th scope="col">${tr('התחייבות', 'Liability')}</th><th scope="col" class="num">${tr('יתרה', 'Balance')}</th><th scope="col" class="num">${tr('ריבית', 'Rate')}</th>
          <th scope="col" class="num">${tr('החזר חודשי', 'Monthly')}</th><th scope="col" class="num">${tr('סיום', 'Ends')}</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

export function renderDashboard({ assets, liabilities, settings, history, insights, allocMode = 'type', horizon = 240, chartMode = 'forecast' }) {
  if (!assets.length && !liabilities.length) return `<div class="page">${renderEmpty()}</div>`;

  const totalA   = assets.reduce((s, a) => s + getAssetCurrentValue(a), 0);
  const totalL   = totalLiabilities(liabilities);
  const net      = totalA - totalL;
  const monthly  = totalMonthlyContribution(assets);
  const avgRet   = avgAnnualReturn(assets);
  const forecast = projectedTotal(assets, horizon);
  const delta    = monthDelta(history, net);
  const ytd      = ytdDelta(history, net);
  const expenses = settings.monthlyExpenses || 0;
  const income   = settings.monthlyIncome || 0;
  const liquid   = assets.filter(a => ['checking', 'kesafi'].includes(a.type)).reduce((s, a) => s + getAssetCurrentValue(a), 0);
  const emergencyMonths = expenses ? liquid / expenses : null;
  const savingsRate = income && expenses ? (income - expenses) / income * 100 : null;
  const fi = fiAnalysis(assets, settings);
  const events = upcomingEvents(assets, liabilities, settings);
  const hasHistory = history.length >= 2;
  const mode = hasHistory ? chartMode : 'forecast';

  const topInsights = insights.filter(i => i.severity !== 'good').slice(0, 3);
  const slices = buildAllocationSlices(assets, allocMode);

  return `
    <div class="page page-wide dash">
      <div class="dash-top">
      <section class="hero" style="--o:1" aria-label="${t('dashboard.total')}">
        <div class="hero-top">
          <div>
            <div class="hero-label">${t('dashboard.total')}</div>
            <div class="hero-amount ltr-num">${net < 0 ? '−' : ''}${formatCurrency(Math.abs(net))}</div>
            ${delta ? `<div class="hero-delta ${delta.delta >= 0 ? 'up' : 'down'}">
              <span aria-hidden="true">${delta.delta >= 0 ? '▲' : '▼'}</span>
              ${formatCurrency(Math.abs(delta.delta))} ${tr('מאז', 'since')} ${delta.since}
            </div>` : ''}
            ${ytd ? `<div class="hero-delta ${ytd.delta >= 0 ? 'up' : 'down'}">
              <span aria-hidden="true">${ytd.delta >= 0 ? '▲' : '▼'}</span>
              ${formatCurrency(Math.abs(ytd.delta))}${ytd.pct != null ? ` (${Math.abs(ytd.pct).toFixed(1)}%)` : ''} ${tr('מתחילת השנה', 'this year')}
            </div>` : ''}
          </div>
          <div class="hero-split">
            <div><span class="hero-mini-label">${tr('נכסים', 'Assets')}</span><span class="hero-mini">${formatCurrency(totalA)}</span></div>
            <div><span class="hero-mini-label">${tr('התחייבויות', 'Liabilities')}</span><span class="hero-mini ltr-num">${totalL ? '−' : ''}${formatCurrency(totalL)}</span></div>
            <div><span class="hero-mini-label">${tr('נזיל', 'Liquid')}</span><span class="hero-mini">${formatCurrency(liquid)}</span></div>
          </div>
        </div>
        ${totalA > 0 && totalL > 0 ? `<div class="hero-bar" aria-hidden="true"><span style="width:${Math.min(100, totalL / totalA * 100)}%"></span></div>
        <div class="hero-bar-cap">${tr('יחס חוב לנכסים', 'Debt-to-assets')}: ${(totalL / totalA * 100).toFixed(0)}% ${helpTip(tr('סך ההתחייבויות ÷ סך הנכסים. משכנתא על דירה מגדילה את היחס באופן טבעי; חובות צרכניים (אשראי, מינוס) כדאי לסגור ראשונים.', 'Total liabilities ÷ total assets. A mortgage raises it naturally; clear consumer debt first.'))}</div>` : ''}
      </section>
      ${renderToday(assets, settings, events)}
      </div>

      <section class="kpi-grid kpi-5" style="--o:3" aria-label="${tr('מדדים', 'Key metrics')}">
        ${kpi(t('dashboard.monthlyPmt'), formatCurrency(monthly), { icon: '➕', help: tr('סך ההפקדות החודשיות לכל הנכסים: הפקדות לתיק ולקופות + הפרשות מהשכר לפנסיה ולהשתלמות (עובד + מעסיק + פיצויים).', 'All monthly deposits: portfolio/fund deposits + salary contributions to pension and study fund (employee + employer + severance).') })}
        ${kpi(t('dashboard.avgReturn'), `${avgRet.toFixed(1)}%`, { icon: '📈', sub: tr('לפני אינפלציה', 'nominal'), help: tr('ממוצע משוקלל של התשואה השנתית הצפויה של כל הנכסים, לפי גודל כל נכס, אחרי דמי ניהול. זו הנחת תכנון ארוכת טווח — לא תשואה שהושגה.', 'Value-weighted average expected annual return of all assets, after fees. A long-run planning assumption, not past performance.') })}
        ${kpi(tr('כרית ביטחון', 'Emergency fund'), emergencyMonths != null ? `${emergencyMonths.toFixed(1)} ${tr('חודשים', 'mo')}` : '—',
          { icon: '🛟', tone: emergencyMonths == null ? '' : emergencyMonths < 3 ? 'critical' : emergencyMonths <= 12 ? 'good' : '', sub: emergencyMonths == null ? tr('הזן הוצאות בפרופיל', 'add expenses in profile') : tr('יעד: 3–6', 'target: 3–6'), help: tr('כמה חודשים תוכל לחיות מכסף נזיל (עו״ש + קרן כספית) בלי הכנסה: יתרה נזילה ÷ הוצאה חודשית. מומלץ 3–6 חודשים.', 'How many months liquid cash (checking + money-market) covers your spending. 3–6 is recommended.') })}
        ${kpi(tr('שיעור חיסכון', 'Savings rate'), savingsRate != null ? `${savingsRate.toFixed(0)}%` : '—',
          { icon: '💰', tone: savingsRate == null ? '' : savingsRate < 10 ? 'critical' : savingsRate >= 20 ? 'good' : '', sub: savingsRate == null ? tr('הזן הכנסה בפרופיל', 'add income in profile') : tr('יעד: 20%+', 'target: 20%+'), help: tr('(הכנסה נטו − הוצאות) ÷ הכנסה נטו. מעל 20% נחשב טוב; ככל שגבוה יותר — עצמאות כלכלית מגיעה מוקדם יותר.', '(net income − spending) ÷ net income. 20%+ is good; higher means earlier financial independence.') })}
        ${kpi(tr('עצמאות כלכלית', 'Financial independence'), fi.fiNumber ? `${Math.round(fi.progress * 100)}%` : '—',
          { icon: '🏁', sub: fi.fiNumber ? (fi.yearsToFi != null ? tr(`עוד ${fi.yearsToFi} שנים${fi.ageAtFi ? ` · גיל ${fi.ageAtFi}` : ''}`, `${fi.yearsToFi} years to go`) : tr('לא בטווח 50 שנה', 'beyond 50 years')) : tr('הזן הוצאות בפרופיל', 'add expenses in profile'),
            help: tr(`כמה מהיעד כבר צברת: נכסים נזילים להשקעה (בלי פנסיה ונדל"ן) ÷ ההון שמאפשר לחיות מ-${settings.withdrawalRate || 4}% בשנה${fi.fiNumber ? ` (${formatCurrency(fi.fiNumber)})` : ''}. פירוט בעמוד התכנון.`, `Investable assets (excl. pension & real estate) ÷ the capital that covers your spending at a ${settings.withdrawalRate || 4}% withdrawal rate. Details in Planning.`) })}
      </section>

      <div class="dash-cols">
        <div class="dash-main">
          <section class="card" style="--o:6">
            <div class="card-head">
              <div>
                <h2 class="card-title">${tr('שווי נקי', 'Net worth')}</h2>
                <div class="card-sub">${mode === 'forecast'
                  ? `${tr(`בעוד ${Math.round(horizon / 12)} שנה (נכסים)`, `In ${Math.round(horizon / 12)} years (assets)`)}: <strong>${formatCurrency(forecast)}</strong>`
                  : tr(`${history.length} חודשים מתועדים`, `${history.length} months recorded`)}</div>
              </div>
              <div class="btn-row tight">
                ${hasHistory ? `<div class="seg" role="group" aria-label="${tr('תצוגה', 'View')}">
                  <button type="button" class="seg-btn${mode === 'history' ? ' active' : ''}" aria-pressed="${mode === 'history'}" onclick="window.__setDashChart('history')">${tr('עבר', 'History')}</button>
                  <button type="button" class="seg-btn${mode === 'forecast' ? ' active' : ''}" aria-pressed="${mode === 'forecast'}" onclick="window.__setDashChart('forecast')">${tr('תחזית', 'Forecast')}</button>
                </div>` : ''}
                ${mode === 'forecast' ? horizonControls('window.__setHorizon', horizon) : ''}
              </div>
            </div>
            <div class="chart-wrap chart-lg">${mode === 'forecast'
              ? `<canvas id="chart-global" role="img" aria-label="${tr('תחזית שווי נקי', 'Net worth forecast')}"></canvas>`
              : `<canvas id="chart-history" role="img" aria-label="${tr('היסטוריית שווי נקי', 'Net worth history')}"></canvas>`}</div>
          </section>

          <section style="--o:7">
            <div class="section-head">
              <h2 class="section-title">${t('dashboard.title')} <span class="count">${assets.length}</span></h2>
              <div class="btn-row tight">
                <button type="button" class="link-btn" onclick="window.__navigate('#update')">${tr('עדכון מהיר', 'Quick update')} ›</button>
                <button type="button" class="link-btn" onclick="window.__navigate('#product/new')">+ ${tr('הוסף נכס', 'Add asset')}</button>
              </div>
            </div>
            ${assets.length ? `<div class="card table-card only-desktop">${renderAssetTable(assets, totalA)}</div>` : ''}
            <div class="row-list only-mobile">${assets.map(a => renderAssetRow(a, totalA)).join('') || `<div class="empty-mini">${tr('אין נכסים', 'No assets')}</div>`}</div>
          </section>

          <section style="--o:8">
            <div class="section-head">
              <h2 class="section-title">${tr('התחייבויות', 'Liabilities')} <span class="count">${liabilities.length}</span></h2>
              <button type="button" class="link-btn" onclick="window.__navigate('#liability/new')">+ ${tr('הוסף התחייבות', 'Add liability')}</button>
            </div>
            ${liabilities.length ? `<div class="card table-card only-desktop">${renderLiabilityTable(liabilities, settings.inflationRate || 0)}</div>` : ''}
            <div class="row-list ${liabilities.length ? 'only-mobile' : ''}">${liabilities.map(l => renderLiabilityRow(l, settings.inflationRate || 0)).join('') || `<div class="empty-mini">${tr('אין התחייבויות — מצוין, או שעוד לא הוספת משכנתא/הלוואה', 'No liabilities yet')}</div>`}</div>
          </section>
        </div>

        <aside class="dash-side">
          ${topInsights.length ? `
          <section class="card" style="--o:4">
            <div class="card-head">
              <h2 class="card-title">${tr('המלצות בשבילך', 'Recommendations for you')}</h2>
              <button type="button" class="link-btn" onclick="window.__navigate('#planning')">${tr(`הכל (${insights.length})`, `All (${insights.length})`)} ›</button>
            </div>
            <div class="insight-list">${topInsights.map(i => insightCard(i, { compact: true })).join('')}</div>
          </section>` : ''}

          ${assets.length ? `
          <section class="card side-donut" style="--o:5">
            <div class="card-head">
              <h2 class="card-title">${tr('פיזור הנכסים', 'Allocation')}</h2>
              <div class="seg" role="group" aria-label="${tr('תצוגה', 'View')}">
                <button type="button" class="seg-btn${allocMode === 'type' ? ' active' : ''}" aria-pressed="${allocMode === 'type'}" onclick="window.__setAllocMode('type')">${tr('לפי סוג', 'By type')}</button>
                <button type="button" class="seg-btn${allocMode === 'asset' ? ' active' : ''}" aria-pressed="${allocMode === 'asset'}" onclick="window.__setAllocMode('asset')">${tr('לפי נכס', 'By asset')}</button>
              </div>
            </div>
            ${donutBlock('chart-allocation', slices, { centerLabel: tr('סה"כ נכסים', 'Total assets'), centerValue: formatCurrency(totalA) })}
          </section>` : ''}

          ${events.length ? `
          <section class="card" style="--o:9">
            <div class="card-head"><h2 class="card-title">${tr('בשנה הקרובה', 'Coming up')}</h2></div>
            <ul class="timeline">${events.map(e => `
              <li><button type="button" class="tl-item" onclick="window.__navigate('${e.hash}')">
                <span class="tl-date">${new Date(e.t).toLocaleDateString('he-IL', { day: 'numeric', month: 'short' })}<span class="tl-year">${new Date(e.t).getFullYear()}</span></span>
                <span class="tl-text"><span aria-hidden="true">${e.icon}</span> ${escapeHtml(e.text)}</span></button></li>`).join('')}</ul>
          </section>` : ''}

          <section class="sim-banner" style="--o:10">
            <div>
              <div class="sim-banner-title">${t('dashboard.openSim')}</div>
              <div class="text-muted small">${t('dashboard.simSub')}</div>
            </div>
            <button type="button" class="btn btn-primary btn-sm" onclick="window.__navigate('#simulator')">${t('dashboard.openSim')}</button>
          </section>
        </aside>
      </div>
    </div>`;
}
