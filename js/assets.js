import { loadData, saveData, generateId } from './storage.js';
import { getAssetCurrentValue } from './calculations.js';

// Categorical palette (fixed order, CVD-validated) — assigned to assets in creation order.
const ASSET_COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];

const DEFAULT_ICONS = {
  portfolio:    '📈',
  pension:      '🏛️',
  gemel:        '💰',
  kesafi:       '🏦',
  checking:     '💳',
  deposit:      '🏧',
  hashtalamut:  '🎓',
  realestate:   '🏠',
  crypto:       '🪙',
  custom:       '⭐'
};

const MAX_VALUE_HISTORY = 240;

/** Append today's value to an asset's own history (one point per day). */
function pushValuePoint(asset) {
  const value = Math.round(getAssetCurrentValue(asset));
  const date  = new Date().toISOString().slice(0, 10);
  if (!Array.isArray(asset.valueHistory)) asset.valueHistory = [];
  const last = asset.valueHistory.at(-1);
  if (last && last.date === date) { last.value = value; }
  else if (!last || last.value !== value) { asset.valueHistory.push({ date, value }); }
  if (asset.valueHistory.length > MAX_VALUE_HISTORY) asset.valueHistory = asset.valueHistory.slice(-MAX_VALUE_HISTORY);
}

function listAssets() {
  return loadData().assets;
}

function getAsset(id) {
  return loadData().assets.find(a => a.id === id) ?? null;
}

function createAsset(type, name, extraFields = {}) {
  const data = loadData();
  const { icon, ...fields } = extraFields;
  const usedColors = new Set(data.assets.map(a => a.color));
  const color = ASSET_COLORS.find(c => !usedColors.has(c)) ?? ASSET_COLORS[data.assets.length % ASSET_COLORS.length];
  const now = new Date().toISOString();
  const asset = {
    id:        generateId(),
    type,
    name,
    icon:      icon || DEFAULT_ICONS[type] || '⭐',
    color,
    createdAt: now,
    updatedAt: now,
    fields,
    valueHistory: []
  };
  pushValuePoint(asset);
  data.assets.push(asset);
  saveData(data);
  return asset;
}

function updateAsset(id, updates) {
  const data = loadData();
  const idx = data.assets.findIndex(a => a.id === id);
  if (idx === -1) throw new Error(`Asset ${id} not found`);
  const merged = {
    ...data.assets[idx],
    ...updates,
    fields: { ...data.assets[idx].fields, ...(updates.fields ?? {}) },
    updatedAt: new Date().toISOString()
  };
  pushValuePoint(merged);
  data.assets[idx] = merged;
  saveData(data);
  return merged;
}

function deleteAsset(id) {
  const data = loadData();
  data.assets = data.assets.filter(a => a.id !== id);
  saveData(data);
}

/** The field that holds an asset's headline value (used by quick-update). */
function valueFieldFor(type) {
  if (type === 'checking') return 'balance';
  if (type === 'deposit')  return 'principal';
  if (type === 'portfolio') return null; // value is the sum of holdings
  return 'currentValue';
}

/**
 * Default name for a new item: the type label, numbered from the second one on
 * ("קרן פנסיה", "קרן פנסיה 2", ...). `sameTypeNames` = names of existing items of that type.
 */
function defaultAssetName(label, sameTypeNames = []) {
  if (!sameTypeNames.length) return label;
  let k = sameTypeNames.length + 1;
  while (sameTypeNames.includes(`${label} ${k}`)) k++;
  return `${label} ${k}`;
}

if (typeof module !== 'undefined') module.exports = { defaultAssetName, listAssets, getAsset, createAsset, updateAsset, deleteAsset, valueFieldFor, DEFAULT_ICONS, ASSET_COLORS };
export { defaultAssetName, listAssets, getAsset, createAsset, updateAsset, deleteAsset, valueFieldFor, DEFAULT_ICONS, ASSET_COLORS };
