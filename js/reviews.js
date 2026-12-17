/**
 * Asset reviews — an "opinion" card for long-term savings products (pension, study fund, provident fund).
 * Each finding: { tone: 'good'|'warning'|'critical'|'info', title, text, why }.
 * `why` explains the rule and its assumptions (shown in the "?" tooltip).
 * Thresholds are typical Israeli market levels (2025–2026); they are guidance, not advice.
 */
import { tr } from './i18n.js';
import { formatCurrency } from './utils.js';
import { projectAsset, feeImpact, monthsToRetirement, projectStandard } from './calculations.js';

export const PENSION_TRACKS = [
  { key: 'age',     he: 'מסלול לפי גיל (ברירת מחדל)', en: 'Age-based (default)', rate: null },
  { key: 'general', he: 'מסלול כללי',                  en: 'General',             rate: 6 },
  { key: 'equity',  he: 'מסלול מניות',                 en: 'Equities',            rate: 7.5 },
  { key: 'sp500',   he: 'מסלול עוקב מדד S&P 500',      en: 'S&P 500 tracker',     rate: 7.5 },
  { key: 'halacha', he: 'מסלול הלכה',                  en: 'Halacha',             rate: 6 },
  { key: 'bonds',   he: 'מסלול אג"ח / סולידי',         en: 'Bonds / conservative', rate: 3.5 },
  { key: 'shekel',  he: 'מסלול שקלי טווח קצר',         en: 'Short-term shekel',   rate: 3.5 },
];

export const PROVIDERS = ['הראל', 'מגדל', 'כלל', 'הפניקס', 'מנורה מבטחים', 'אלטשולר שחם', 'מור', 'מיטב', 'אנליסט', 'ילין לפידות', 'הלמן-אלדובי', 'אינפיניטי', 'הכשרה', 'איילון', 'פסגות', 'אקסלנס'];

/** Expected return for an age-based track by age. */
export function ageTrackRate(age) {
  if (!age) return 6;
  if (age < 50) return 6.5;
  if (age < 60) return 5;
  return 4;
}

export function trackRate(trackKey, age) {
  const t = PENSION_TRACKS.find(x => x.key === trackKey);
  if (!t) return null;
  return t.rate ?? ageTrackRate(age);
}

/** Guess a track key from free text the user typed in older versions. */
export function detectTrack(text = '') {
  const s = String(text);
  if (!s) return '';
  if (/גיל|ברירת/.test(s)) return 'age';
  if (/S&P|500|אס אנד/i.test(s)) return 'sp500';
  if (/מני/.test(s)) return 'equity';
  if (/הלכ/.test(s)) return 'halacha';
  if (/אג"?ח|סולידי/.test(s)) return 'bonds';
  if (/שקל/.test(s)) return 'shekel';
  if (/כלל/.test(s)) return 'general';
  return '';
}

/** Balance a typical saver would have by now: 18.5% of today's salary since age 25, 4% real return. */
export function benchmarkBalance(age, salary) {
  const years = Math.max(0, (age || 0) - 25);
  if (!years || !salary) return 0;
  const annual = salary * 0.185 * 12;
  return annual * ((Math.pow(1.04, years) - 1) / 0.04);
}

function pensionReview(a, settings) {
  const f = a.fields || {};
  const out = [];
  const age = settings.currentAge || 0;
  const track = f.trackKey || detectTrack(f.track);
  const months = monthsToRetirement(settings) || 240;

  // 1. Balance relative to age and salary
  const bench = benchmarkBalance(age, f.salary);
  const bal = f.currentValue || 0;
  if (bench > 0) {
    const ratio = bal / bench;
    const why = tr(`השוואה לחוסך "טיפוסי": הפרשה של 18.5% מהשכר הנוכחי (${formatCurrency(f.salary)}) מגיל 25 ועד היום, בתשואה ריאלית של 4%. סכום ההשוואה: ${formatCurrency(bench)}. זו אמת מידה גסה — שכר נמוך יותר בעבר, לימודים או צבא מסבירים חלק מהפער.`,
                   `Compared with a "typical" saver: 18.5% of today's salary since age 25 at 4% real. Benchmark: ${formatCurrency(bench)}. A rough yardstick only.`);
    if (ratio < 0.5) out.push({ tone: 'critical', title: tr('הצבירה נמוכה משמעותית ביחס לגיל ולשכר', 'Balance well below what is typical for your age and salary'),
      text: tr(`יש לך ${formatCurrency(bal)} — כ-${Math.round(ratio * 100)}% מהצבירה הטיפוסית. כדאי לבדוק: כספים "אבודים" בקופות ישנות (אתר "הר הכסף"), איחוד חשבונות לא פעילים, שההפרשות הן על מלוא השכר, והפקדה עצמאית (זיכוי מס של 35% עד התקרה).`,
               `You have ${formatCurrency(bal)} — about ${Math.round(ratio * 100)}% of typical. Check for old/forgotten accounts, merge inactive ones, ensure contributions are on your full salary, and consider voluntary deposits (35% tax credit).`), why });
    else if (ratio < 0.8) out.push({ tone: 'warning', title: tr('הצבירה מעט נמוכה ביחס לגיל', 'Balance a bit low for your age'),
      text: tr(`כ-${Math.round(ratio * 100)}% מהצבירה הטיפוסית. הפקדה עצמאית קטנה או מעבר למסלול מתאים יותר לגילך יכולים לסגור את הפער.`, `About ${Math.round(ratio * 100)}% of typical. A small voluntary deposit or a better-suited track can close the gap.`), why });
    else out.push({ tone: 'good', title: tr('הצבירה תקינה ביחס לגיל ולשכר', 'Balance is on track for your age and salary'),
      text: tr(`כ-${Math.round(ratio * 100)}% מהצבירה הטיפוסית — מצוין.`, `About ${Math.round(ratio * 100)}% of typical — well done.`), why });
  } else if (!age) {
    out.push({ tone: 'info', title: tr('הזן גיל בפרופיל לחוות דעת מלאה', 'Add your age for a full review'), text: tr('הגיל נדרש להשוואת הצבירה ולהתאמת המסלול.', 'Age is needed to benchmark the balance and the track.'), why: '' });
  }

  // 2. Fees vs default-fund levels
  const acc = f.managementFee || 0, dep = f.depFee || 0;
  const benchFields = { ...f, managementFee: Math.min(acc, 0.22), depFee: Math.min(dep, 1) };
  const cost = feeImpact(a, months) - feeImpact({ ...a, fields: benchFields }, months);
  const feeWhy = tr('בקרנות ברירת המחדל (שנבחרו במכרז של משרד האוצר) דמי הניהול הם בערך 0.22% מהצבירה ו-1% מההפקדה. כל אחד יכול לבקש את התנאים האלה מהחברה שלו — או לעבור לקרן ברירת מחדל.', 'Default pension funds (chosen by Treasury tender) charge about 0.22% of balance and 1% of deposits. You can ask your provider to match, or switch.');
  if (acc > 0.5 || dep > 2) out.push({ tone: 'critical', title: tr('דמי ניהול גבוהים', 'High fees'),
    text: tr(`${acc}% מצבירה ו-${dep}% מהפקדה. הפער מדמי ניהול של קרן ברירת מחדל יעלה לך כ-${formatCurrency(cost)} עד הפרישה. שיחה עם החברה או מעבר לקרן ברירת מחדל — לרוב תוך שבוע.`,
             `${acc}% of balance and ${dep}% of deposits. The gap vs. default-fund fees costs about ${formatCurrency(cost)} by retirement.`), why: feeWhy });
  else if (acc > 0.25 || dep > 1.2) out.push({ tone: 'warning', title: tr('אפשר להוזיל דמי ניהול', 'Fees could be lower'),
    text: tr(`דמי הניהול שלך: ${acc}% מהצבירה ו-${dep}% מההפקדה. התמקחות עד רמת ברירת המחדל (0.22% מהצבירה, 1% מההפקדה) שווה כ-${formatCurrency(cost)} עד הפרישה.`, `${acc}% / ${dep}%. Negotiating to default levels is worth about ${formatCurrency(cost)}.`), why: feeWhy });
  else out.push({ tone: 'good', title: tr('דמי ניהול טובים', 'Good fees'), text: tr(`${acc}% מהצבירה ו-${dep}% מההפקדה — ברמת קרנות ברירת המחדל או נמוך יותר.`, `${acc}% / ${dep}% — at or below default-fund levels.`), why: feeWhy });

  // 3. Track vs age
  const trackWhy = tr('ככל שהפרישה רחוקה, יש יותר זמן להתאושש מירידות — ולכן מסלול מנייתי מתאים לצעירים. קרוב לפרישה, ירידה חדה פוגעת ישירות בקצבה, ולכן מקובל להפחית סיכון. מסלול "לפי גיל" עושה זאת אוטומטית.', 'The further retirement is, the more time to recover from drops, so equities suit younger savers; near retirement, risk is usually reduced. Age-based tracks do this automatically.');
  if (!track) out.push({ tone: 'info', title: tr('בחר מסלול השקעה', 'Choose the investment track'), text: tr('בחר את המסלול מהרשימה בעריכת הפרטים כדי לקבל חוות דעת על התאמתו לגילך.', 'Pick your track in the edit form to get a fit-for-age review.'), why: trackWhy });
  else if (age && age < 45 && (track === 'bonds' || track === 'shekel')) {
    const yrs = Math.max(1, (settings.retirementAge || 67) - age);
    const v1 = projectStandard({ pv: f.currentValue || 0, annualRate: 0.035, months: yrs * 12 });
    const v2 = projectStandard({ pv: f.currentValue || 0, annualRate: ageTrackRate(age) / 100, months: yrs * 12 });
    out.push({ tone: 'warning', title: tr('מסלול סולידי מדי לגילך', 'Track may be too conservative for your age'),
      text: tr(`בגיל ${age}, מסלול סולידי עלול להשאיר הרבה כסף על השולחן: על הצבירה הקיימת בלבד מדובר בהפרש של כ-${formatCurrency(v2 - v1)} עד הפרישה לעומת מסלול לפי גיל.`, `At ${age}, a conservative track may leave a lot on the table: about ${formatCurrency(v2 - v1)} on the current balance alone vs. age-based.`), why: trackWhy });
  } else if (age >= 57 && (track === 'equity' || track === 'sp500')) {
    out.push({ tone: 'warning', title: tr('סיכון גבוה קרוב לפרישה', 'High risk close to retirement'),
      text: tr('מסלול מנייתי מלא בגיל הזה חושף את הקצבה לירידות חדות בדיוק לפני הפרישה. שקול מסלול לפי גיל או מעבר הדרגתי.', 'A full-equity track at this age exposes your pension to a crash right before retirement. Consider an age-based track.'), why: trackWhy });
  } else out.push({ tone: 'good', title: tr('המסלול מתאים לגילך', 'Track fits your age'), text: tr(PENSION_TRACKS.find(t => t.key === track)?.he || '', PENSION_TRACKS.find(t => t.key === track)?.en || ''), why: trackWhy });

  // 4. Contributions
  const sev = f.severanceContrib ?? 6;
  const total = (f.employeeContrib || 0) + (f.employerContrib || 0) + sev;
  const contribWhy = tr('לפי צו ההרחבה לפנסיה חובה: עובד 6%, מעסיק 6.5% תגמולים + 6% פיצויים = 18.5% מהשכר. מעסיקים רבים מפרישים 8.33% פיצויים (סה"כ 20.83%).', 'Mandatory pension: employee 6%, employer 6.5% + 6% severance = 18.5%. Many employers pay 8.33% severance (20.83% total).');
  if (f.salary > 0 && total < 18.5) out.push({ tone: 'critical', title: tr(`הפרשות ${total.toFixed(1)}% — מתחת למינימום`, `Contributions ${total.toFixed(1)}% — below minimum`),
    text: tr('המינימום בחוק הוא 18.5% (כולל פיצויים). בדוק בתלוש ופנה למעסיק.', 'The legal minimum is 18.5% including severance. Check your payslip.'), why: contribWhy });
  else if (f.salary > 0) out.push({ tone: 'good', title: tr(`הפרשות ${total.toFixed(1)}% מהשכר`, `Contributions ${total.toFixed(1)}% of salary`),
    text: tr(`כ-${formatCurrency(f.salary * total / 100)} בחודש נכנסים לקרן.`, `About ${formatCurrency(f.salary * total / 100)}/month goes in.`), why: contribWhy });

  // 5. Expected pension and replacement rate
  if (age) {
    const balAtRet = projectAsset(a, months).at(-1)?.value ?? 0;
    const factor = settings.annuityFactor || 200;
    const infl = (settings.inflationRate || 0) / 100;
    const real = balAtRet / factor / Math.pow(1 + infl, months / 12);
    const income = settings.monthlyIncome || 0;
    const annWhy = tr(`קצבה = צבירה צפויה בפרישה ÷ מקדם המרה (${factor}). מוצג בערכי היום (אחרי אינפלציה של ${settings.inflationRate || 0}%). שיעור תחלופה = קצבה ÷ ההכנסה נטו היום; יעד מקובל 60%–70%.`, `Pension = projected balance ÷ conversion factor (${factor}), in today's money. Replacement = pension ÷ today's net income; 60–70% is a common target.`);
    if (income) {
      const repl = real / income * 100;
      if (repl < 60) {
        const need = (0.6 * income - real) * factor * Math.pow(1 + infl, months / 12);
        const r = ((f.expectedReturn || 6) - (f.managementFee || 0)) / 100 / 12;
        const extra = r > 0 ? need * r / (Math.pow(1 + r, months) - 1) : need / months;
        out.push({ tone: 'warning', title: tr(`קצבה צפויה ${formatCurrency(real)} — ${repl.toFixed(0)}% מההכנסה`, `Expected pension ${formatCurrency(real)} — ${repl.toFixed(0)}% of income`),
          text: tr(`כדי להגיע ל-60% מההכנסה הנוכחית תצטרך עוד כ-${formatCurrency(extra)} בחודש (הפקדה עצמאית, קופת גמל להשקעה או תיק השקעות).`, `To reach 60% you'd need about ${formatCurrency(extra)}/month more (voluntary deposit, investment fund or portfolio).`), why: annWhy });
      } else out.push({ tone: 'good', title: tr(`קצבה צפויה ${formatCurrency(real)} — ${repl.toFixed(0)}% מההכנסה`, `Expected pension ${formatCurrency(real)} — ${repl.toFixed(0)}% of income`),
        text: tr('שיעור התחלופה בטווח המומלץ.', 'Replacement rate within the recommended range.'), why: annWhy });
    } else out.push({ tone: 'info', title: tr(`קצבה צפויה: כ-${formatCurrency(real)} בחודש (בערכי היום)`, `Expected pension: about ${formatCurrency(real)}/month`), text: tr('הזן הכנסה בפרופיל כדי לראות שיעור תחלופה.', 'Add income in your profile to see the replacement rate.'), why: annWhy });
  }

  out.push({ tone: 'info', title: tr('ביטוח נכות ושארים', 'Disability & survivors cover'),
    text: tr('הקרן כוללת ביטוח נכות ושארים, והוא עולה כסף מהצבירה. אם יש לך ביטוח חיים אחר או שאין לך תלויים — שווה לבדוק התאמה עם החברה.', 'The fund includes disability and survivors insurance, paid from your balance. Check it fits your situation.'),
    why: tr('לא נכלל בחישובים כאן — מופיע בדוח השנתי תחת "כיסויים ביטוחיים".', 'Not included in these calculations — see "insurance coverage" in your annual statement.') });
  return out;
}

function savingsFundReview(a, settings) {
  const f = a.fields || {};
  const out = [];
  const isHish = a.type === 'hashtalamut';
  const months = monthsToRetirement(settings) || 240;
  const acc = f.managementFee || 0;
  const cost = feeImpact(a, months) - feeImpact({ ...a, fields: { ...f, managementFee: Math.min(acc, 0.5) } }, months);
  const feeWhy = tr('בקופות גמל ובקרנות השתלמות, דמי ניהול של עד כ-0.5% מהצבירה נחשבים טובים היום; ממוצע השוק גבוה יותר. אפשר לבקש הוזלה או לעבור בית השקעות בלי לשלם מס.', 'For provident and study funds, ≤0.5% is considered good today. You can negotiate or switch providers tax-free.');
  if (acc > 0.7) out.push({ tone: 'critical', title: tr(`דמי ניהול ${acc}% — גבוהים`, `Fee ${acc}% — high`), text: tr(`הוזלה ל-0.5% שווה כ-${formatCurrency(cost)} לאורך הזמן.`, `Cutting to 0.5% is worth about ${formatCurrency(cost)}.`), why: feeWhy });
  else if (acc > 0.5) out.push({ tone: 'warning', title: tr(`דמי ניהול ${acc}%`, `Fee ${acc}%`), text: tr(`אפשר לבקש הוזלה. שווה כ-${formatCurrency(cost)}.`, `Worth negotiating: about ${formatCurrency(cost)}.`), why: feeWhy });
  else out.push({ tone: 'good', title: tr(`דמי ניהול ${acc}% — טובים`, `Fee ${acc}% — good`), text: '', why: feeWhy });

  if (isHish) {
    const liq = f.liquidityDate ? new Date(f.liquidityDate) : null;
    const hishWhy = tr('קרן השתלמות נזילה אחרי 6 שנים מההפקדה הראשונה (3 שנים לעוזבי עבודה מעל גיל 60 / לצורך השתלמות). הרווחים פטורים ממס רווחי הון עד תקרת ההפקדה המוטבת (שכר של כ-15,700 ₪ בחודש).', 'Liquid after 6 years. Gains are tax-free up to the capped salary (≈₪15,700/month).');
    if (liq && liq <= new Date()) out.push({ tone: 'good', title: tr('הקרן נזילה — ואפשר להמשיך לחסוך בה', 'Liquid — and worth keeping'), text: tr('אין חובה למשוך. השארת הכסף ממשיכה לצבור תשואה פטורה ממס — זה כנראה המקום הכי יעיל מבחינת מס לחיסכון שלך.', 'No need to withdraw: it keeps growing tax-free.'), why: hishWhy });
    else if (liq) out.push({ tone: 'info', title: tr(`נזילה ב-${liq.toLocaleDateString('he-IL')}`, `Liquid on ${liq.toLocaleDateString('en-GB')}`), text: tr('עד אז משיכה כרוכה במס.', 'Withdrawing before then is taxed.'), why: hishWhy });
    if ((f.salary || 0) > 15712) out.push({ tone: 'info', title: tr('השכר מעל תקרת ההפקדה המוטבת', 'Salary above the tax-advantaged cap'), text: tr('הפקדות על החלק שמעל כ-15,712 ₪ חייבות במס. מעסיקים רבים מפרישים רק עד התקרה — זה תקין.', 'Contributions above ≈₪15,712 are taxable; many employers cap there.'), why: hishWhy });
  } else if (a.type === 'gemel') {
    out.push({ tone: 'info', title: tr('יתרון מס בגיל 60', 'Tax edge at 60'), text: tr('בקופת גמל להשקעה, משיכה כקצבה מגיל 60 פטורה ממס רווחי הון; משיכה הונית ממוסה כמו תיק השקעות (25% על הרווח הריאלי).', 'Taking it as an annuity from 60 is exempt from capital-gains tax; lump-sum withdrawals are taxed like a portfolio.'),
      why: tr('ניתן להפקיד עד תקרה שנתית (כ-80 אלף ₪). מעבר בין קופות לא מחייב מס.', 'Annual deposit cap ≈₪80k. Switching funds is tax-free.') });
  }

  const track = f.trackKey || detectTrack(f.track);
  if (track === 'bonds' || track === 'shekel') {
    const yrs = isHish ? 6 : 10;
    out.push({ tone: 'warning', title: tr('מסלול סולידי', 'Conservative track'), text: tr(`אם הכסף לא נדרש ב-${yrs} השנים הקרובות, מסלול מנייתי או עוקב מדד צפוי להניב יותר לאורך זמן.`, `If you won't need the money for ${yrs}+ years, an equity or index track is expected to return more.`),
      why: tr('הנחות תכנון: אג"ח/שקלי כ-3.5% בשנה, מניות כ-7.5% — עם תנודתיות גבוהה יותר.', 'Planning assumptions: bonds ≈3.5%/yr, equities ≈7.5% with more volatility.') });
  }
  return out;
}

export function assetReview(asset, settings = {}) {
  if (asset.type === 'pension') return pensionReview(asset, settings);
  if (asset.type === 'hashtalamut' || asset.type === 'gemel') return savingsFundReview(asset, settings);
  return [];
}
