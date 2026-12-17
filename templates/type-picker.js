import { t, tr } from '../js/i18n.js';
import { pageHeader } from './ui.js';

const ASSET_TYPES = [
  { key: 'checking',    icon: '💳', he: 'יתרת עו"ש',                 en: 'Bank balance' },
  { key: 'pension',     icon: '🏛️', he: 'קצבה לפרישה',               en: 'Retirement annuity' },
  { key: 'hashtalamut', icon: '🎓', he: 'פטור ממס אחרי 6 שנים',      en: 'Tax-free after 6 years' },
  { key: 'portfolio',   icon: '📈', he: 'מניות, ETF — מחירים חיים',   en: 'Stocks & ETFs — live prices' },
  { key: 'gemel',       icon: '💰', he: 'חיסכון גמיש עם הטבת מס',     en: 'Flexible tax-advantaged savings' },
  { key: 'kesafi',      icon: '🏦', he: 'נזיל, סיכון נמוך',           en: 'Liquid, low risk' },
  { key: 'deposit',     icon: '🏧', he: 'פיקדון בנקאי לתקופה',        en: 'Fixed-term deposit' },
  { key: 'realestate',  icon: '🏠', he: 'דירה / נכס מניב',            en: 'Home / rental property' },
  { key: 'crypto',      icon: '🪙', he: 'ביטקוין ומטבעות',            en: 'Bitcoin & coins' },
  { key: 'custom',      icon: '⭐', he: 'כל דבר אחר',                 en: 'Anything else' },
];

const LIABILITY_TYPES = [
  { key: 'mortgage',   icon: '🏠', he: 'כל מסלול בנפרד',     en: 'One per track' },
  { key: 'loan',       icon: '🧾', he: 'בנק / חוץ בנקאי',    en: 'Bank / other' },
  { key: 'car',        icon: '🚗', he: 'כולל בלון',          en: 'Incl. balloon' },
  { key: 'creditCard', icon: '💳', he: 'קרדיט / עסקאות',     en: 'Revolving credit' },
  { key: 'overdraft',  icon: '🏦', he: 'יתרה שלילית בעו"ש',  en: 'Negative balance' },
  { key: 'other',      icon: '📌', he: 'חוב אחר',            en: 'Other debt' },
];

function card(base, labelPrefix, { key, icon, he, en }) {
  return `
    <button type="button" class="type-card" onclick="window.__navigate('${base}?type=${key}')">
      <span class="type-card-icon" aria-hidden="true">${icon}</span>
      <span class="type-card-name">${t(labelPrefix + key)}</span>
      <span class="type-card-desc">${tr(he, en)}</span>
    </button>`;
}

export function renderTypePicker() {
  return `
    <div class="page">
      ${pageHeader(tr('מה להוסיף?', 'What would you like to add?'), { back: '#dashboard' })}
      <h2 class="section-title">${tr('נכס', 'Asset')}</h2>
      <div class="type-grid">${ASSET_TYPES.map(x => card('#product/new', 'type.', x)).join('')}</div>
      <h2 class="section-title">${tr('התחייבות', 'Liability')}</h2>
      <div class="type-grid">${LIABILITY_TYPES.map(x => card('#liability/new', 'ltype.', x)).join('')}</div>
    </div>`;
}
