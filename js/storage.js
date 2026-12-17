const STORAGE_KEY = 'mywealth_data';
const SCHEMA_VERSION = 2;

const DEFAULT_SETTINGS = {
  language: 'he',
  defaultHorizon: 20,
  currentAge: 0,
  retirementAge: 67,
  targetMode: 'years',
  targetValue: 20,
  inflationRate: 3,
  darkMode: false,
  targetAmount: 0,
  targetAllocation: {},
  // Personal profile — powers the recommendations engine
  monthlyIncome: 0,        // net monthly household income (₪)
  monthlyExpenses: 0,      // average monthly spending (₪)
  retirementExpenses: 0,   // expected monthly spending in retirement (₪, today's money); 0 = same as monthlyExpenses
  withdrawalRate: 4,       // safe withdrawal rate (%) for financial independence
  annuityFactor: 200,      // pension conversion factor (מקדם המרה)
  dismissedInsights: [],
};

const DEFAULT_DATA = {
  version: SCHEMA_VERSION,
  assets: [],
  liabilities: [],
  settings: DEFAULT_SETTINGS,
  marketCache: {},
  history: [],
};

function clone(o) { return JSON.parse(JSON.stringify(o)); }

/** Fill in any field missing from older saved data so callers can rely on the shape. */
function normalize(data) {
  const d = data && typeof data === 'object' ? data : {};
  return {
    ...d,
    version:     SCHEMA_VERSION,
    assets:      Array.isArray(d.assets) ? d.assets : [],
    liabilities: Array.isArray(d.liabilities) ? d.liabilities : [],
    settings:    { ...clone(DEFAULT_SETTINGS), ...(d.settings || {}) },
    marketCache: d.marketCache && typeof d.marketCache === 'object' ? d.marketCache : {},
    history:     Array.isArray(d.history) ? d.history : [],
  };
}

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return clone(DEFAULT_DATA);
    return normalize(JSON.parse(raw));
  } catch {
    return clone(DEFAULT_DATA);
  }
}

function saveData(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (e) {
    console.error('[storage] saveData failed:', e);
    throw e;
  }
}

function clearData() {
  localStorage.removeItem(STORAGE_KEY);
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
}

/**
 * Record this month's net worth. The first call in a month adds an entry;
 * later calls in the same month update it so the point reflects the latest value.
 * Keeps the last 120 months. Returns true only if a new entry was added.
 */
function snapshotNetWorth(totalValue, breakdown = null) {
  const month = new Date().toISOString().slice(0, 7); // 'YYYY-MM'
  const data  = loadData();
  const value = Math.round(totalValue);
  const existing = data.history.find(h => h.month === month);
  if (existing) {
    if (existing.value === value) return false;
    existing.value = value;
    if (breakdown) Object.assign(existing, breakdown);
    saveData(data);
    return false;
  }
  data.history.push({ month, value, ...(breakdown || {}) });
  if (data.history.length > 120) data.history = data.history.slice(-120);
  saveData(data);
  return true;
}

if (typeof module !== 'undefined') module.exports = { loadData, saveData, clearData, generateId, snapshotNetWorth, normalize, DEFAULT_SETTINGS };
export { loadData, saveData, clearData, generateId, snapshotNetWorth, normalize, DEFAULT_SETTINGS };
