import { tr, getLanguage } from '../js/i18n.js';
import { pageHeader } from './ui.js';

function num(id, label, value, { suffix = '', hint = '', step = 1, min = 0, max = '' } = {}) {
  return `
    <div class="form-group">
      <label class="form-label" for="${id}">${label}</label>
      <div class="input-wrap${suffix ? ' has-suffix' : ''}">
        <input class="form-input" id="${id}" name="${id}" type="number" inputmode="decimal" step="${step}" min="${min}" ${max !== '' ? `max="${max}"` : ''} value="${value || ''}">
        ${suffix ? `<span class="input-suffix">${suffix}</span>` : ''}
      </div>
      ${hint ? `<div class="form-hint">${hint}</div>` : ''}
    </div>`;
}

export function renderSettings(settings) {
  const dark = !!settings.darkMode;
  const he = getLanguage() === 'he';
  return `
    <div class="page">
      ${pageHeader(tr('הגדרות ופרופיל', 'Settings & profile'))}

      <form class="card form-card" onsubmit="window.__saveProfile(event)">
        <h2 class="card-title">👤 ${tr('פרופיל אישי', 'Personal profile')}</h2>
        <p class="form-hint">${tr('הנתונים האלה מאפשרים המלצות מותאמות: כרית ביטחון, שיעור חיסכון, פנסיה ועצמאות כלכלית.', 'These power personalized advice: emergency fund, savings rate, pension and FI.')}</p>
        <div class="form-grid-2">
          ${num('currentAge', tr('גיל', 'Age'), settings.currentAge, { min: 1, max: 99 })}
          ${num('retirementAge', tr('גיל פרישה מתוכנן', 'Planned retirement age'), settings.retirementAge || 67, { min: 30, max: 80 })}
        </div>
        <div class="form-grid-2">
          ${num('monthlyIncome', tr('הכנסה נטו חודשית (משק בית)', 'Net monthly income (household)'), settings.monthlyIncome, { suffix: '₪', step: 100, hint: tr('מה שנכנס לחשבון בפועל', 'what actually lands in the account') })}
          ${num('monthlyExpenses', tr('הוצאות חודשיות ממוצעות', 'Average monthly expenses'), settings.monthlyExpenses, { suffix: '₪', step: 100, hint: tr('כולל החזרי הלוואות ומשכנתא', 'including loan and mortgage payments') })}
        </div>
        <div class="form-grid-2">
          ${num('inflationRate', tr('אינפלציה צפויה', 'Expected inflation'), settings.inflationRate ?? 3, { suffix: '%', step: 0.1, max: 20 })}
          ${num('withdrawalRate', tr('שיעור משיכה בטוח', 'Safe withdrawal rate'), settings.withdrawalRate || 4, { suffix: '%', step: 0.25, max: 10, hint: tr('כלל ה-4% — לפרישה מוקדמת שמרנית: 3.5%', 'the 4% rule — conservative early retirement: 3.5%') })}
        </div>
        <div class="btn-row">
          <button type="submit" class="btn btn-primary">${tr('שמור פרופיל', 'Save profile')}</button>
          <span id="profile-status" class="status-line" role="status" aria-live="polite"></span>
        </div>
      </form>

      <section class="card">
        <h2 class="card-title">🎨 ${tr('תצוגה', 'Display')}</h2>
        <div class="setting-row">
          <span>${tr('ערכת צבעים', 'Theme')}</span>
          <div class="seg" role="group" aria-label="${tr('ערכת צבעים', 'Theme')}">
            <button type="button" class="seg-btn${!dark ? ' active' : ''}" aria-pressed="${!dark}" onclick="window.__setDark(false)">☀️ ${tr('בהיר', 'Light')}</button>
            <button type="button" class="seg-btn${dark ? ' active' : ''}" aria-pressed="${dark}" onclick="window.__setDark(true)">🌙 ${tr('כהה', 'Dark')}</button>
          </div>
        </div>
        <div class="setting-row">
          <span>${tr('שפה', 'Language')}</span>
          <div class="seg" role="group" aria-label="${tr('שפה', 'Language')}">
            <button type="button" class="seg-btn${he ? ' active' : ''}" aria-pressed="${he}" onclick="window.__setLang('he')">עברית</button>
            <button type="button" class="seg-btn${!he ? ' active' : ''}" aria-pressed="${!he}" onclick="window.__setLang('en')">English</button>
          </div>
        </div>
      </section>

      <section class="card">
        <h2 class="card-title">💾 ${tr('הנתונים שלך', 'Your data')}</h2>
        <p class="form-hint">🔒 ${tr('כל הנתונים נשמרים רק בדפדפן במכשיר הזה. שום מידע לא נשלח לשרת (מלבד בקשות מחיר לטיקרים). מומלץ לגבות פעם בחודש — ובמעבר מכשיר, לשחזר מהקובץ.', 'All data stays in this browser on this device. Nothing is sent to a server (except ticker price requests). Back up monthly; restore from the file on a new device.')}</p>
        ${settings.lastBackup ? `<p class="form-hint">${tr('גיבוי אחרון', 'Last backup')}: ${new Date(settings.lastBackup).toLocaleDateString('he-IL')}</p>` : ''}
        <div class="btn-row">
          <button type="button" class="btn btn-ghost" onclick="window.__exportData()">⬇ ${tr('גיבוי לקובץ', 'Back up to file')}</button>
          <label class="btn btn-ghost">
            ⬆ ${tr('שחזור מקובץ', 'Restore from file')}
            <input type="file" accept=".json,application/json" class="visually-hidden" onchange="window.__importData(this)">
          </label>
          <button type="button" class="btn btn-ghost" onclick="window.__loadDemo()">🧪 ${tr('נתוני דוגמה', 'Demo data')}</button>
          <button type="button" class="btn btn-danger" onclick="window.__clearAll()">🗑 ${tr('מחק הכל', 'Delete everything')}</button>
        </div>
      </section>

      <section class="card" id="install-card">
        <h2 class="card-title">📱 ${tr('התקנה כאפליקציה', 'Install as an app')}</h2>
        <p class="form-hint">${tr('באייפון: Safari ← שיתוף ← "הוסף למסך הבית". באנדרואיד/מחשב: תפריט הדפדפן ← "התקן אפליקציה". האפליקציה עובדת גם בלי אינטרנט.', 'iPhone: Safari → Share → "Add to Home Screen". Android/desktop: browser menu → "Install app". Works offline.')}</p>
        <button type="button" class="btn btn-primary" id="install-btn" hidden onclick="window.__installApp()">${tr('התקן עכשיו', 'Install now')}</button>
      </section>
    </div>`;
}
