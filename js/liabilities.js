import { loadData, saveData, generateId } from './storage.js';

const LIABILITY_ICONS = {
  mortgage:   '🏠',
  loan:       '🧾',
  car:        '🚗',
  creditCard: '💳',
  overdraft:  '🏦',
  other:      '📌',
};

const LIABILITY_COLOR = '#dc3c3d';

/* ─── Math (pure) ─────────────────────────────────────────────── */

/** Monthly payment for a fully amortizing loan (Spitzer / שפיצר). */
function annuityPayment(balance, annualRate, months) {
  if (!balance || !months || months <= 0) return 0;
  const r = annualRate / 12;
  if (Math.abs(r) < 1e-10) return balance / months;
  return balance * r / (1 - Math.pow(1 + r, -months));
}

function monthsUntil(dateStr, from = new Date()) {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (isNaN(d)) return null;
  return Math.max(0, (d.getFullYear() - from.getFullYear()) * 12 + (d.getMonth() - from.getMonth()));
}

/**
 * Effective monthly payment for a liability.
 * Uses the user's payment if given; otherwise derives it from the end date.
 */
function liabilityPayment(l) {
  const f = l.fields || {};
  if (f.monthlyPayment > 0) return f.monthlyPayment;
  const n = monthsUntil(f.endDate);
  if (n) return annuityPayment(f.balance || 0, (f.interestRate || 0) / 100, n);
  return 0;
}

/**
 * Month-by-month balance schedule.
 * cpiLinked adds the inflation rate to the balance growth (צמוד מדד).
 * Returns { points: [{month, value}], payoffMonth, totalInterest }.
 * payoffMonth is null if the payment never clears the balance within maxMonths.
 */
function amortize({ balance, annualRate, payment, cpiRate = 0, extra = 0, maxMonths = 600 }) {
  const r = (annualRate + cpiRate) / 12;
  let b = balance;
  let totalInterest = 0;
  let payoffMonth = b <= 0 ? 0 : null;
  const points = [{ month: 0, value: Math.max(0, Math.round(b)) }];
  for (let m = 1; m <= maxMonths && b > 0; m++) {
    const interest = b * r;
    totalInterest += interest;
    b = b + interest - payment - extra;
    if (b <= 0) { b = 0; payoffMonth = m; }
    points.push({ month: m, value: Math.round(b) });
  }
  return { points, payoffMonth, totalInterest: Math.round(totalInterest) };
}

/** Balance series sampled for charting, same shape as projectAsset(): [{month, value}]. */
function projectLiability(l, totalMonths = 240, inflationRate = 0) {
  const f = l.fields || {};
  const cpiRate = (f.cpiLinked === true || f.cpiLinked === 'true') ? inflationRate / 100 : 0;
  const { points } = amortize({
    balance: f.balance || 0,
    annualRate: (f.interestRate || 0) / 100,
    payment: liabilityPayment(l),
    cpiRate,
    maxMonths: totalMonths,
  });
  const step = Math.max(1, Math.floor(totalMonths / 120));
  const out = [];
  for (let m = 0; m <= totalMonths; m += step) {
    out.push({ month: m, value: points[Math.min(m, points.length - 1)]?.value ?? 0 });
  }
  return out;
}

function liabilitySummary(l, inflationRate = 0) {
  const f = l.fields || {};
  const cpiRate = (f.cpiLinked === true || f.cpiLinked === 'true') ? inflationRate / 100 : 0;
  const payment = liabilityPayment(l);
  const res = amortize({ balance: f.balance || 0, annualRate: (f.interestRate || 0) / 100, payment, cpiRate });
  return { payment, payoffMonth: res.payoffMonth, totalInterest: res.totalInterest };
}

/** What an extra monthly payment saves: months and interest. */
function extraPaymentImpact(l, extra, inflationRate = 0) {
  const f = l.fields || {};
  const cpiRate = (f.cpiLinked === true || f.cpiLinked === 'true') ? inflationRate / 100 : 0;
  const payment = liabilityPayment(l);
  const base = amortize({ balance: f.balance || 0, annualRate: (f.interestRate || 0) / 100, payment, cpiRate });
  const fast = amortize({ balance: f.balance || 0, annualRate: (f.interestRate || 0) / 100, payment, cpiRate, extra });
  return {
    monthsSaved:   (base.payoffMonth != null && fast.payoffMonth != null) ? base.payoffMonth - fast.payoffMonth : null,
    interestSaved: base.totalInterest - fast.totalInterest,
    newPayoffMonth: fast.payoffMonth,
  };
}

/* ─── CRUD ────────────────────────────────────────────────────── */

function listLiabilities() { return loadData().liabilities; }

function getLiability(id) { return loadData().liabilities.find(l => l.id === id) ?? null; }

function createLiability(type, name, fields = {}, icon = '') {
  const data = loadData();
  const now  = new Date().toISOString();
  const l = { id: generateId(), type, name, icon: icon || LIABILITY_ICONS[type] || '📌', color: LIABILITY_COLOR, createdAt: now, updatedAt: now, fields };
  data.liabilities.push(l);
  saveData(data);
  return l;
}

function updateLiability(id, updates) {
  const data = loadData();
  const idx = data.liabilities.findIndex(l => l.id === id);
  if (idx === -1) throw new Error(`Liability ${id} not found`);
  data.liabilities[idx] = {
    ...data.liabilities[idx],
    ...updates,
    fields: { ...data.liabilities[idx].fields, ...(updates.fields ?? {}) },
    updatedAt: new Date().toISOString(),
  };
  saveData(data);
  return data.liabilities[idx];
}

function deleteLiability(id) {
  const data = loadData();
  data.liabilities = data.liabilities.filter(l => l.id !== id);
  saveData(data);
}

function totalLiabilities(liabilities) {
  return liabilities.reduce((s, l) => s + (l.fields?.balance || 0), 0);
}

function totalDebtPayments(liabilities) {
  return liabilities.reduce((s, l) => s + liabilityPayment(l), 0);
}

const _exports = {
  annuityPayment, monthsUntil, liabilityPayment, amortize, projectLiability, liabilitySummary, extraPaymentImpact,
  listLiabilities, getLiability, createLiability, updateLiability, deleteLiability,
  totalLiabilities, totalDebtPayments, LIABILITY_ICONS,
};
if (typeof module !== 'undefined') module.exports = _exports;
export {
  annuityPayment, monthsUntil, liabilityPayment, amortize, projectLiability, liabilitySummary, extraPaymentImpact,
  listLiabilities, getLiability, createLiability, updateLiability, deleteLiability,
  totalLiabilities, totalDebtPayments, LIABILITY_ICONS,
};
