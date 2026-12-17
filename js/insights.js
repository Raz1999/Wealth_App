/**
 * Recommendations engine — turns the user's own data into concrete, prioritized suggestions.
 * Pure function: no DOM, no storage. Every rule states the fact it is based on.
 *
 * Fee benchmarks are typical Israeli market levels (2025–2026) and are deliberately conservative.
 */
import { tr } from './i18n.js';
import { formatCurrency } from './utils.js';
import { getAssetCurrentValue, feeImpact, monthsToRetirement, totalMonthlyContribution, fiAnalysis, holdingsBreakdown } from './calculations.js';
import { liabilityPayment, extraPaymentImpact } from './liabilities.js';

const FEE_BENCHMARKS = {
  pension:     { acc: 0.25, dep: 1.5 },
  hashtalamut: { acc: 0.6 },
  gemel:       { acc: 0.6 },
  portfolio:   { acc: 0.5 },
  kesafi:      { acc: 0.35 },
};

const SEVERITY_ORDER = { high: 0, medium: 1, low: 2, good: 3 };

function daysBetween(a, b) { return Math.round((b - a) / 86400000); }

function sumBy(list, fn) { return list.reduce((s, x) => s + fn(x), 0); }

export function generateInsights({ assets = [], liabilities = [], settings = {}, now = new Date() }) {
  const out = [];
  const add = (i) => out.push(i);

  const income   = settings.monthlyIncome || 0;
  const expenses = settings.monthlyExpenses || 0;
  const infl     = settings.inflationRate || 0;
  const byType   = (t) => assets.filter(a => a.type === t);
  const totalAssets = sumBy(assets, getAssetCurrentValue);

  // ── 0. Getting started ───────────────────────────────────────
  if (!assets.length) {
    add({ id: 'start', severity: 'low', icon: '👋',
      title: tr('בוא נתחיל', "Let's get started"),
      body: tr('הוסף את הנכס הראשון שלך — חשבון עו"ש, פנסיה או תיק השקעות. הכי מהיר: את כל נתוני הפנסיה וההשתלמות אפשר למצוא באתר "הר הכסף" או בדוח השנתי.',
               'Add your first asset — a checking account, pension or portfolio. Pension data is in your annual statement.'),
      action: { label: tr('הוסף נכס', 'Add asset'), hash: '#product/new' } });
    return out;
  }
  if (!income || !expenses) {
    add({ id: 'profile', severity: 'low', icon: '🧭',
      title: tr('השלם פרופיל אישי', 'Complete your profile'),
      body: tr('הזן הכנסה נטו והוצאות חודשיות כדי לקבל המלצות על כרית ביטחון, שיעור חיסכון ועצמאות כלכלית.',
               'Enter net income and monthly expenses to unlock emergency-fund, savings-rate and FI recommendations.'),
      action: { label: tr('לפרופיל', 'Open profile'), hash: '#settings' } });
  }

  // ── 1. High-interest debt ────────────────────────────────────
  const expensiveDebt = liabilities
    .filter(l => (l.fields?.balance || 0) > 0 && (l.fields?.interestRate || 0) >= 7)
    .sort((a, b) => (b.fields.interestRate || 0) - (a.fields.interestRate || 0));
  if (expensiveDebt.length) {
    const top = expensiveDebt[0];
    const impact = extraPaymentImpact(top, 500, infl);
    add({ id: 'debt-high', severity: 'high', icon: '🔥',
      title: tr(`חוב יקר: ${top.name} (${top.fields.interestRate}%)`, `Expensive debt: ${top.name} (${top.fields.interestRate}%)`),
      body: tr(`ריבית של ${top.fields.interestRate}% גבוהה מהתשואה הצפויה של רוב ההשקעות. החזר מוקדם הוא "תשואה בטוחה" — תוספת של ₪500 בחודש חוסכת כ-${formatCurrency(impact.interestSaved)} ריבית${impact.monthsSaved ? ` ומקצרת ${impact.monthsSaved} חודשים` : ''}. סדר עדיפויות: מהריבית הגבוהה לנמוכה.`,
               `At ${top.fields.interestRate}% this costs more than most investments return. An extra ₪500/month saves about ${formatCurrency(impact.interestSaved)} in interest${impact.monthsSaved ? ` and ${impact.monthsSaved} months` : ''}. Pay highest rate first.`),
      action: { label: tr('לתכנון החזר', 'Plan payoff'), hash: '#planning' } });
  }

  // ── 2. Emergency fund ────────────────────────────────────────
  const liquid = sumBy([...byType('checking'), ...byType('kesafi')], getAssetCurrentValue);
  if (expenses > 0) {
    const months = liquid / expenses;
    if (months < 3) {
      const gap = 3 * expenses - liquid;
      add({ id: 'emergency-low', severity: 'high', icon: '🛟',
        title: tr(`כרית ביטחון: ${months.toFixed(1)} חודשים בלבד`, `Emergency fund: only ${months.toFixed(1)} months`),
        body: tr(`יש לך ${formatCurrency(liquid)} נזילים (עו"ש + קרן כספית). המלצה מקובלת: 3–6 חודשי הוצאות. חסרים ${formatCurrency(gap)} — כדאי לבנות אותם בקרן כספית לפני השקעות בסיכון.`,
                 `You have ${formatCurrency(liquid)} liquid. Aim for 3–6 months of expenses: ${formatCurrency(gap)} short. Build it in a money-market fund before riskier investing.`) });
    } else if (months <= 12) {
      add({ id: 'emergency-ok', severity: 'good', icon: '✅',
        title: tr(`כרית ביטחון של ${months.toFixed(1)} חודשים`, `${months.toFixed(1)} months of emergency fund`),
        body: tr('כרית הביטחון שלך בטווח המומלץ.', 'Your emergency fund is in the recommended range.') });
    }
  }

  // ── 3. Idle cash in checking ─────────────────────────────────
  const checking = byType('checking');
  const checkingBal = sumBy(checking, getAssetCurrentValue);
  const idleThreshold = expenses > 0 ? expenses * 2 : 30000;
  const lowRate = checking.every(a => (a.fields?.interestRate || 0) < 1.5);
  if (checkingBal > idleThreshold && lowRate) {
    const excess = checkingBal - idleThreshold;
    const lost = excess * 0.04;
    add({ id: 'idle-cash', severity: 'medium', icon: '💤',
      title: tr(`${formatCurrency(excess)} "ישנים" בעו"ש`, `${formatCurrency(excess)} idle in checking`),
      body: tr(`עו"ש כמעט לא נושא ריבית. העברת העודף לקרן כספית (נזילה תוך יום, כ-4% בשנה) תניב בערך ${formatCurrency(lost)} בשנה.`,
               `Checking pays almost nothing. Moving the excess to a money-market fund (~4%, next-day liquidity) earns about ${formatCurrency(lost)} a year.`) });
  }

  // ── 4. Savings rate & unallocated surplus ────────────────────
  if (income > 0 && expenses > 0) {
    const debtPay = sumBy(liabilities, liabilityPayment);
    const surplus = income - expenses;
    const rate = surplus / income * 100;
    const voluntary = sumBy(assets.filter(a => ['gemel', 'kesafi', 'portfolio', 'custom', 'crypto'].includes(a.type)),
      a => a.fields?.monthlyContribution || 0);
    if (rate < 10) {
      add({ id: 'savings-low', severity: 'high', icon: '📉',
        title: tr(`שיעור חיסכון ${rate.toFixed(0)}%`, `Savings rate ${rate.toFixed(0)}%`),
        body: tr(`מתוך הכנסה של ${formatCurrency(income)} נשארים ${formatCurrency(surplus)}. יעד מומלץ: לפחות 15–20%. כדאי לעבור על 3 קטגוריות ההוצאה הגדולות ולבדוק מנויים והתחייבויות קבועות${debtPay ? ` (החזרי חובות: ${formatCurrency(debtPay)} בחודש)` : ''}.`,
                 `Of ${formatCurrency(income)} income, ${formatCurrency(surplus)} is left. Aim for 15–20%+. Review your 3 largest spending categories and fixed subscriptions.`) });
    } else if (rate >= 20) {
      add({ id: 'savings-good', severity: 'good', icon: '💪',
        title: tr(`שיעור חיסכון מצוין: ${rate.toFixed(0)}%`, `Great savings rate: ${rate.toFixed(0)}%`),
        body: tr('אתה חוסך יותר מ-20% מההכנסה — זה המנוע החזק ביותר לבניית הון.', 'Saving over 20% is the strongest wealth-building engine.') });
    }
    const unallocated = surplus - voluntary;
    if (surplus > 0 && unallocated > Math.max(1000, income * 0.1)) {
      add({ id: 'unallocated', severity: 'medium', icon: '🎯',
        title: tr(`${formatCurrency(unallocated)} בחודש בלי ייעוד`, `${formatCurrency(unallocated)}/month unassigned`),
        body: tr(`העודף החודשי שלך גדול מההפקדות הקבועות להשקעה (${formatCurrency(voluntary)}). הוראת קבע לקופת גמל להשקעה / תיק מחקה מדד הופכת חיסכון לאוטומטי.`,
                 `Your monthly surplus exceeds your standing investment contributions (${formatCurrency(voluntary)}). A standing order into an index fund automates it.`),
        action: { label: tr('נסה בסימולטור', 'Try in simulator'), hash: '#simulator' } });
    }
  }

  // ── 5. Fees above benchmark ──────────────────────────────────
  const horizon = monthsToRetirement(settings) || 240;
  assets.forEach(a => {
    const b = FEE_BENCHMARKS[a.type];
    if (!b) return;
    const f = a.fields || {};
    const accHigh = (f.managementFee || 0) > b.acc;
    const depHigh = b.dep != null && (f.depFee || 0) > b.dep;
    if (!accHigh && !depHigh) return;
    if (getAssetCurrentValue(a) < 5000 && !(f.salary > 0)) return;
    const benchFields = { ...f, managementFee: Math.min(f.managementFee || 0, b.acc), depFee: b.dep != null ? Math.min(f.depFee || 0, b.dep) : f.depFee };
    const cost = feeImpact(a, horizon) - feeImpact({ ...a, fields: benchFields }, horizon);
    if (cost < 5000) return;
    add({ id: `fee-${a.id}`, severity: cost > 100000 ? 'high' : 'medium', icon: '🏷️',
      title: tr(`דמי ניהול גבוהים: ${a.name}`, `High fees: ${a.name}`),
      body: tr(`דמי ניהול ${f.managementFee || 0}%${b.dep != null ? ` מצבירה ו-${f.depFee || 0}% מהפקדה` : ''}. רמה מקובלת היום: עד ${b.acc}%${b.dep != null ? ` / ${b.dep}%` : ''}. הפער עולה לך כ-${formatCurrency(cost)} עד ${horizon === 240 ? '20 שנה' : 'הפרישה'}. שיחת טלפון אחת לחברה (או מעבר לקרן ברירת מחדל) יכולה לחסוך את זה.`,
               `Fee ${f.managementFee || 0}%${b.dep != null ? ` + ${f.depFee || 0}% on deposits` : ''}; typical today: ≤${b.acc}%${b.dep != null ? ` / ${b.dep}%` : ''}. The gap costs about ${formatCurrency(cost)} by ${horizon === 240 ? '20 years' : 'retirement'}. One phone call can fix it.`),
      action: { label: tr('לפרטי הנכס', 'Open asset'), hash: `#product/${a.id}` } });
  });

  // ── 6. Pension contributions ─────────────────────────────────
  byType('pension').forEach(a => {
    const f = a.fields || {};
    if (!f.salary) return;
    if ((f.employeeContrib || 0) < 6 || (f.employerContrib || 0) < 6.5) {
      add({ id: `pension-min-${a.id}`, severity: 'medium', icon: '🏛️',
        title: tr(`הפרשות פנסיה נמוכות מהמינימום: ${a.name}`, `Pension below legal minimum: ${a.name}`),
        body: tr(`לפי חוק: לפחות 6% עובד ו-6.5% מעסיק (תגמולים), ועוד 6% פיצויים. אצלך: ${f.employeeContrib || 0}% / ${f.employerContrib || 0}%. כדאי לבדוק בתלוש.`,
                 `Legal minimum: 6% employee and 6.5% employer (+6% severance). Yours: ${f.employeeContrib || 0}% / ${f.employerContrib || 0}%. Check your payslip.`) });
    }
  });

  // ── 7. Study fund (hashtalamut) ──────────────────────────────
  const hasSalary = assets.some(a => a.fields?.salary > 0);
  if (hasSalary && !byType('hashtalamut').length) {
    add({ id: 'no-hishtalmut', severity: 'low', icon: '🎓',
      title: tr('אין קרן השתלמות', 'No study fund'),
      body: tr('קרן השתלמות היא ההטבה המשתלמת ביותר לשכירים בישראל: המעסיק מפריש עד 7.5% והרווחים פטורים ממס אחרי 6 שנים. שווה לבקש מהמעסיק.',
               'A study fund is the best tax-advantaged benefit for Israeli employees: up to 7.5% employer deposit and tax-free gains after 6 years.') });
  }
  byType('hashtalamut').forEach(a => {
    const d = a.fields?.liquidityDate ? new Date(a.fields.liquidityDate) : null;
    if (d && d <= now) {
      add({ id: `hish-liquid-${a.id}`, severity: 'low', icon: '🔓',
        title: tr(`${a.name} נזילה`, `${a.name} is liquid`),
        body: tr('הקרן נזילה — אבל משיכה אינה חובה. השארת הכסף ממשיכה לצבור תשואה פטורה ממס, וזה כנראה החיסכון היעיל ביותר שלך מבחינת מס.',
                 'It is liquid, but there is no need to withdraw: leaving it keeps growing tax-free.') });
    }
  });

  // ── 8. Concentration risk ────────────────────────────────────
  byType('portfolio').forEach(a => {
    const rows = holdingsBreakdown(a).filter(r => !r.isCash);
    const top = rows[0];
    const topHolding = (a.fields?.holdings || []).find(h => h.ticker === top?.ticker);
    const isBroadIndex = ['market', 'msci', 'ta125'].includes(topHolding?.projectionMode)
      || ['us_index', 'global_index', 'il_index', 'em_index'].includes(topHolding?.assetClass);
    if (rows.length >= 2 && top && top.pct > 30 && !isBroadIndex && getAssetCurrentValue(a) > 10000) {
      add({ id: `conc-${a.id}`, severity: 'medium', icon: '⚖️',
        title: tr(`ריכוזיות: ${top.name} = ${top.pct.toFixed(0)}% מהתיק`, `Concentration: ${top.name} = ${top.pct.toFixed(0)}%`),
        body: tr('נייר בודד מעל 30% מגדיל סיכון. אם זו לא קרן מחקה מדד רחב, שקול פיזור.',
                 'A single holding above 30% raises risk. Unless it is a broad index fund, consider diversifying.'),
        action: { label: tr('לתיק', 'Open portfolio'), hash: `#product/${a.id}` } });
    }
  });

  // ── 9. Deposits maturing ─────────────────────────────────────
  byType('deposit').forEach(a => {
    if (!a.fields?.maturityDate) return;
    const days = daysBetween(now, new Date(a.fields.maturityDate));
    if (days >= 0 && days <= 45) {
      add({ id: `mature-${a.id}`, severity: 'medium', icon: '⏰',
        title: tr(`${a.name} מגיע לפירעון בעוד ${days} ימים`, `${a.name} matures in ${days} days`),
        body: tr('החלט מראש מה לעשות בכסף — אחרת הוא עלול להתחדש אוטומטית בריבית נמוכה או לחזור לעו"ש.',
                 'Decide ahead of time, or it may auto-renew at a low rate or drop back to checking.') });
    }
  });

  // ── 10. Allocation drift ─────────────────────────────────────
  const target = settings.targetAllocation || {};
  if (totalAssets > 0 && Object.values(target).some(v => Number(v) > 0)) {
    const drifts = Object.entries(target).map(([type, pct]) => {
      const cur = sumBy(byType(type), getAssetCurrentValue) / totalAssets * 100;
      return { type, drift: cur - Number(pct) };
    }).filter(d => Math.abs(d.drift) >= 5);
    if (drifts.length) {
      add({ id: 'drift', severity: 'medium', icon: '🔄',
        title: tr('התיק סטה מהיעד', 'Allocation drifted'),
        body: tr(`${drifts.length} סוגי נכסים חורגים ב-5% ומעלה מהיעד שהגדרת. איזון מחדש (או הכוונת הפקדות חדשות) מחזיר את רמת הסיכון שבחרת.`,
                 `${drifts.length} asset types are 5%+ off target. Rebalance or redirect new contributions.`),
        action: { label: tr('לאיזון', 'Rebalance'), hash: '#planning' } });
    }
  }

  // ── 11. Financial independence ───────────────────────────────
  if (expenses > 0 && settings.currentAge > 0) {
    const fi = fiAnalysis(assets, settings);
    const retAge = settings.retirementAge || 67;
    if (fi.ageAtFi && fi.ageAtFi <= retAge) {
      add({ id: 'fi-on-track', severity: 'good', icon: '🏁',
        title: tr(`עצמאות כלכלית צפויה בגיל ${fi.ageAtFi}`, `Financial independence expected at ${fi.ageAtFi}`),
        body: tr(`לפי ההפקדות והתשואות הנוכחיות, הנכסים הנזילים יגיעו ל-${formatCurrency(fi.fiNumber)} (בערכי היום).`,
                 `At current contributions and returns your investable assets reach ${formatCurrency(fi.fiNumber)} (today's money).`),
        action: { label: tr('לתכנון', 'Planning'), hash: '#planning' } });
    } else {
      add({ id: 'fi-late', severity: 'medium', icon: '🏁',
        title: tr('עצמאות כלכלית: לא לפני גיל הפרישה', 'FI: not before retirement age'),
        body: tr(`יעד העצמאות הכלכלית שלך הוא ${formatCurrency(fi.fiNumber)} בערכי היום. בדוק בסימולטור כמה הגדלת הפקדה או הורדת דמי ניהול מקרבות אותך.`,
                 `Your FI number is ${formatCurrency(fi.fiNumber)} in today's money. Use the simulator to see what higher contributions or lower fees do.`),
        action: { label: tr('לתכנון', 'Planning'), hash: '#planning' } });
    }
  }

  // ── 12. Stale data ───────────────────────────────────────────
  const stale = [...assets, ...liabilities].filter(x => x.updatedAt && daysBetween(new Date(x.updatedAt), now) > 45);
  if (stale.length) {
    add({ id: 'stale', severity: 'low', icon: '🕰️',
      title: tr(`${stale.length} פריטים לא עודכנו מעל 45 יום`, `${stale.length} items not updated in 45+ days`),
      body: tr('עדכון חודשי של יתרות לוקח שתי דקות ושומר על התחזיות וההמלצות מדויקות.', 'A 2-minute monthly update keeps forecasts accurate.'),
      action: { label: tr('עדכון מהיר', 'Quick update'), hash: '#update' } });
  }

  // ── 13. Monthly contributions sanity ─────────────────────────
  if (totalMonthlyContribution(assets) === 0 && assets.length >= 2) {
    add({ id: 'no-contrib', severity: 'low', icon: '➕',
      title: tr('אין הפקדות חודשיות מוגדרות', 'No monthly contributions'),
      body: tr('התחזית מניחה שלא תפקיד יותר. הוסף את ההפקדות החודשיות בכל נכס לתחזית מדויקת.', 'Forecasts assume no new deposits. Add monthly contributions per asset.') });
  }

  out.forEach(i => { if (!i.why) i.why = explainInsight(i.id); });
  const dismissed = new Set(settings.dismissedInsights || []);
  return out
    .filter(i => !dismissed.has(i.id))
    .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
}

/** Why each recommendation exists — the rule, the numbers behind it, and the assumptions. */
function explainInsight(id) {
  const key = id.replace(/-[a-z0-9]{6,}$/i, '').replace(/^(fee|pension-min|hish-liquid|conc|mature)-.*/, '$1');
  const W = {
    'start':          tr('כדי לחשב שווי נקי, תחזית והמלצות צריך לפחות נכס אחד.', 'At least one asset is needed for net worth, forecasts and advice.'),
    'profile':        tr('הכנסה והוצאות הן הבסיס לכרית ביטחון (כמה חודשי הוצאות יש לך בנזיל), לשיעור החיסכון ולחישוב עצמאות כלכלית. הנתונים נשמרים רק במכשיר.', 'Income and expenses drive emergency-fund, savings-rate and FI math. Stored on this device only.'),
    'debt-high':      tr('כל שקל שמחזיר חוב בריבית X% "מרוויח" X% בוודאות — יותר ממה שרוב ההשקעות מניבות בממוצע (6%–8%) ובלי סיכון. סף ההתראה: ריבית 7% ומעלה. שיטת "מפולת" (קודם הריבית הגבוהה) היא הזולה ביותר מתמטית.', 'Repaying X% debt is a guaranteed X% return — more than most investments, risk-free. Threshold: 7%+. Highest-rate-first is mathematically cheapest.'),
    'emergency-low':  tr('כרית ביטחון = עו"ש + קרן כספית, חלקי ההוצאה החודשית. ההמלצה המקובלת היא 3–6 חודשים, כדי שאירוע לא צפוי (פיטורים, תיקון) לא יאלץ אותך למכור השקעות בהפסד או לקחת הלוואה יקרה.', 'Emergency fund = checking + money-market ÷ monthly spending. 3–6 months avoids forced selling or expensive loans.'),
    'emergency-ok':   tr('כרית ביטחון = עו"ש + קרן כספית, חלקי ההוצאה החודשית. 3–12 חודשים נחשב טווח טוב.', '3–12 months is a healthy range.'),
    'idle-cash':      tr('בעו"ש הריבית כמעט אפסית, ובאינפלציה של ~3% הכסף מאבד ערך. קרן כספית משקיעה בפיקדונות ואג"ח קצרות, נזילה תוך יום עסקים ומניבה בערך את ריבית בנק ישראל פחות דמי ניהול. משאירים בעו"ש כחודשיים של הוצאות.', 'Checking pays ~0% while inflation erodes it. A money-market fund is next-day liquid and earns about the policy rate minus fees. Keep ~2 months of spending in checking.'),
    'savings-low':    tr('שיעור חיסכון = (הכנסה − הוצאות) ÷ הכנסה. מתחת ל-10% קשה לבנות ביטחון כלכלי; 15%–20% ומעלה הוא יעד מקובל.', 'Savings rate = (income − spending) ÷ income. Below 10% is fragile; 15–20%+ is a common target.'),
    'savings-good':   tr('שיעור החיסכון הוא המשתנה שהכי משפיע על קצב בניית ההון — יותר מבחירת ההשקעה.', 'Your savings rate matters more than investment choice.'),
    'unallocated':    tr('העודף החודשי (הכנסה − הוצאות) גדול מסך ההפקדות החודשיות הקבועות שהגדרת לנכסים. כסף שלא מוקצה מראש נוטה "להתפזר". הוראת קבע הופכת את זה לאוטומטי.', 'Your monthly surplus exceeds your standing contributions; unassigned money tends to get spent. Automate it.'),
    'fee':            tr('החישוב: התחזית עם דמי הניהול שלך, לעומת התחזית עם דמי ניהול ברמה מקובלת היום (פנסיה 0.25%/1.5%, גמל והשתלמות 0.6%, תיק 0.5%, כספית 0.35%) — עד הפרישה או 20 שנה. ההפרש מצטבר בריבית דריבית.', 'Forecast with your fees vs. typical fees today, to retirement or 20 years. The gap compounds.'),
    'pension-min':    tr('צו ההרחבה לפנסיה חובה: עובד 6%, מעסיק 6.5% תגמולים + 6% פיצויים (18.5% סה"כ).', 'Mandatory pension: 6% employee, 6.5% employer + 6% severance.'),
    'no-hishtalmut':  tr('קרן השתלמות אינה חובה, אבל מעסיקים רבים מציעים אותה: עד 7.5% מהמעסיק ו-2.5% מהעובד, והרווחים פטורים ממס רווחי הון עד תקרה.', 'Not mandatory, but common: up to 7.5% employer + 2.5% employee, with tax-free gains up to a cap.'),
    'hish-liquid':    tr('אחרי 6 שנים הקרן נזילה, אבל הפטור ממס נשאר גם אם לא מושכים — לכן אין סיבה למשוך בלי צורך.', 'After 6 years it is liquid, but the tax exemption remains if you leave it.'),
    'conc':           tr('נייר בודד שמהווה מעל 30% מהתיק חושף אותך לסיכון של חברה אחת. קרנות מחקות מדד רחב (S&P 500, עולמי) כבר מפוזרות — ולכן לא מסומנות.', 'A single non-index holding over 30% concentrates company risk. Broad index funds are already diversified and are not flagged.'),
    'mature':         tr('פיקדון שמגיע לפירעון בתוך 45 יום. בלי החלטה מראש הכסף עלול להתחדש בריבית נמוכה או לשבת בעו"ש.', 'A deposit maturing within 45 days. Decide ahead of time.'),
    'drift':          tr('השוואה בין האחוז של כל סוג נכס היום ליעד שהגדרת בעמוד התכנון. סטייה של 5% ומעלה משנה את רמת הסיכון שבחרת.', 'Compares today\'s mix with your targets; 5%+ drift changes your chosen risk level.'),
    'fi-on-track':    tr('עצמאות כלכלית = הנכסים הנזילים (ללא פנסיה ונדל"ן), בערכי היום, מגיעים להוצאה שנתית ÷ שיעור משיכה בטוח (4% כברירת מחדל).', 'FI = investable assets (excl. pension and real estate), in today\'s money, reach annual spending ÷ safe withdrawal rate (4%).'),
    'fi-late':        tr('עצמאות כלכלית = הנכסים הנזילים (ללא פנסיה ונדל"ן), בערכי היום, מגיעים להוצאה שנתית ÷ שיעור משיכה בטוח (4% כברירת מחדל). הפנסיה תשלים הכנסה מגיל הפרישה.', 'FI = investable assets reach annual spending ÷ withdrawal rate. Pension adds income from retirement age.'),
    'stale':          tr('תחזיות והמלצות מדויקות רק כמו הנתונים. עדכון חודשי של יתרות שומר גם על גרף ההיסטוריה.', 'Forecasts are only as good as the data; monthly updates also keep your history chart.'),
    'no-contrib':     tr('בלי הפקדות חודשיות, התחזית מניחה שהנכסים רק יצברו תשואה.', 'Without monthly deposits, forecasts assume growth only.'),
  };
  return W[key] || W[id] || '';
}

export { FEE_BENCHMARKS };
