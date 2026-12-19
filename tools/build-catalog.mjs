#!/usr/bin/env node
/**
 * Builds data/catalog-auto.json — the extended securities list used by the app's autocomplete
 * and by the price feed.
 *
 * 1. Israeli ETFs (קרנות סל): Yahoo lists them as <MANAGER>-F<n>.TA / <MANAGER>-FK<n>.TA.
 *    We probe the number ranges for each manager in batches and keep the ones that exist.
 *    The full Yahoo name says which index the fund tracks, which gives the investment type
 *    and a Hebrew display name ("תכלית סל S&P 500 מנוטרל מטבע").
 * 2. data/candidates.json: extra stocks/ETFs (TASE + US + UCITS). Each is validated; dead symbols drop out.
 *
 * Runs weekly in GitHub Actions (and can be run by hand: node tools/build-catalog.mjs).
 * Non-fatal: if Yahoo is unreachable the previous file is kept.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { quotes } from './yahoo.mjs';

const OUT = process.argv.slice(2).find(a => !a.startsWith('--')) || 'data/catalog-auto.json';
const MANAGERS = {
  KSM: { he: 'קסם', en: 'KSM' },
  TCH: { he: 'תכלית', en: 'Tachlit' },
  HRL: { he: 'הראל', en: 'Harel Sal' },
  MTF: { he: 'מגדל MTF', en: 'MTF' },
  IBI: { he: 'IBI', en: 'IBI' },
};
const RANGES = [['F', 1, 400], ['FK', 1, 160]];

async function readJson(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')); } catch { return fallback; }
}

// Index phrases → Hebrew. Order matters (first match wins for the class).
const RULES = [
  [/^ta[- ]|^tel[- ]?aviv|^tase/i, 'il_index', null],
  [/makam|t-?bill|short[- ]term gov|money market|shekel short|0-1|tel gov.?makam/i, 'cash', 'מק"מ / שקלי קצר'],
  [/gold/i, 'commodity', 'זהב'], [/silver/i, 'commodity', 'כסף'], [/oil|commodit|brent|crude/i, 'commodity', 'סחורות'],
  [/nasdaq ?100|nasdaq-100/i, 'nasdaq', 'נאסד"ק 100'], [/nasdaq/i, 'nasdaq', 'נאסד"ק'],
  [/semiconductor|technology|tech|cyber|cloud|artificial|robot|\bai\b/i, 'nasdaq', 'טכנולוגיה'],
  [/s&p ?500|s&p500|sp ?500/i, 'us_index', 'S&P 500'],
  [/s&p|russell|dow jones|us total|msci usa|united states|\busa\b|\bus\b/i, 'us_index', 'ארה"ב'],
  [/acwi|all country|msci world|world|global equit|global/i, 'global_index', 'עולמי'],
  [/emerging|china|india|hang seng|brazil|korea|taiwan/i, 'em_index', 'שווקים מתעוררים'],
  [/euro ?stoxx|stoxx|dax|ftse|europe|germany|uk\b/i, 'global_index', 'אירופה'], [/japan|nikkei|topix/i, 'global_index', 'יפן'],
  [/bond|gov|tel-?bond|corporate|treasur|linked|aggregate|tlv bond|agach|credit/i, 'bonds', 'אג"ח'],
  [/ta[- ]?35|tel aviv 35/i, 'il_index', 'ת"א 35'], [/ta[- ]?125|tel aviv 125/i, 'il_index', 'ת"א 125'],
  [/ta[- ]?90/i, 'il_index', 'ת"א 90'], [/sme|ta[- ]?60/i, 'il_index', 'ת"א SME'],
  [/bank/i, 'il_index', 'ת"א בנקים'], [/real ?estate|nadlan/i, 'il_index', 'נדל"ן'],
  [/tel-?div/i, 'il_index', 'תל דיב'], [/insur/i, 'il_index', 'ביטוח'], [/tel aviv|tase|\bta\b/i, 'il_index', 'ת"א'],
];
const EXTRA_HE = [
  [/currency[- ]hedged|hedged/i, 'מנוטרל מטבע'], [/cpi|inflation|(?<!non[- ])linked/i, 'צמוד מדד'], [/non[- ]linked|nominal/i, 'שקלי'],
  [/government|gov\b|gov\./i, 'ממשלתי'], [/corporate|tel-?bond|credit/i, 'קונצרני'], [/dividend|div\b/i, 'דיבידנד'],
  [/kosher/i, 'כשר'], [/equal/i, 'משקל שווה'], [/japan|nikkei|topix/i, 'יפן'], [/china|hang seng/i, 'סין'], [/india/i, 'הודו'],
  [/germany|dax/i, 'גרמניה'], [/euro ?stoxx|europe/i, 'אירופה'], [/real ?estate/i, 'נדל"ן'], [/oil|gas/i, 'נפט וגז'], [/bank/i, 'בנקים'], [/brent|crude/i, 'נפט'], [/industrial/i, 'תעשייה'], [/health/i, 'בריאות'],
  [/financ/i, 'פיננסים'], [/energy/i, 'אנרגיה'], [/consumer/i, 'צריכה'], [/semiconductor/i, 'שבבים'], [/cyber/i, 'סייבר'],
];
// TASE classification code inside the name: (00) bonds, (40) Israeli shares, (4A)/(4D) foreign shares.
const CODE_CLASS = { '00': 'bonds', '40': 'il_index', '4A': 'global_index', '4D': 'global_index', '20': 'bonds', '0A': 'bonds' };

function cleanName(n) {
  // "Tachlit Indices Mutual Fund Management Ltd. - Tachlit SAL (4A) S&P 500 Currency-Hedged" → part after " - "
  const i = n.indexOf(' - ');
  return (i > 0 ? n.slice(i + 3) : n).replace(/\s+/g, ' ').trim();
}

export function classifyFund(name) {
  const short = cleanName(name);
  const indexPart = short.replace(/^.*?\)\s*/, '') || short;   // text after "(4A)"
  let cls = null, heIdx = '';
  for (const [re, c, he] of RULES) if (re.test(indexPart)) { cls = c; heIdx = he; break; }
  if (cls === 'il_index' && heIdx === null) {
    // "TA-35", "TA-RealEstate", "TA-Oil&Gas": Israeli shares; use the specific index name when we have one.
    const m = RULES.slice(1).find(([re, c]) => c === 'il_index' && re.test(indexPart));
    heIdx = m ? m[2] : 'ת"א';
  }
  const code = (short.match(/\((\w{2})\)/) || [])[1];
  if (!cls) cls = CODE_CLASS[code] || 'global_index';
  const extras = EXTRA_HE.filter(([re, he]) => re.test(indexPart) && !heIdx.includes(he)).map(([, he]) => he);
  return { cls, heIdx, extras: [...new Set(extras)].slice(0, 3), short, indexPart };
}

// Yahoo sometimes has only a generic placeholder name — such funds cannot be recognised, so skip them.
const GENERIC = /^(etf\b.*(stock|bond) market( fund)?|etf \(stock market\)|migdal mutual funds limited|.*\bpr \w+ etf)$/i;

function fundItem(s, rawName, currency) {
  const mgr = MANAGERS[s.split('-')[0]];
  const { cls, heIdx, extras, short, indexPart } = classifyFund(rawName || '');
  if (!short || GENERIC.test(short)) return null;
  const he = [mgr.he, 'סל', heIdx || indexPart, ...extras].filter(Boolean).join(' ');
  return { s, n: short, he, c: cls, cur: currency || 'ILA', k: 'etf-il' };
}

async function probeFunds() {
  const symbols = [];
  for (const m of Object.keys(MANAGERS)) for (const [p, a, b] of RANGES) for (let i = a; i <= b; i++) symbols.push(`${m}-${p}${i}.TA`);
  const q = await quotes(symbols, { delay: 250, retryMissing: false });
  return Object.entries(q).map(([s, x]) => fundItem(s, x.name, x.currency)).filter(Boolean);
}

async function validateCandidates() {
  const cand = (await readJson('data/candidates.json', { items: [] })).items;
  const q = await quotes(cand.map(c => c.s), { delay: 250, retryMissing: true });
  return cand.filter(c => q[c.s]).map(c => ({
    s: c.s, n: q[c.s].name || c.n || c.s, ...(c.he ? { he: c.he } : {}), c: c.c || 'stock', cur: q[c.s].currency,
  }));
}

async function main() {
  const prev = await readJson(OUT, { items: [] });
  if (process.argv.includes('--reclassify')) {   // re-derive names/types from the stored names, no network
    const items = prev.items.map(i => i.k === 'etf-il' ? fundItem(i.s, i.n, i.cur) : i).filter(Boolean);
    await writeFile(OUT, JSON.stringify({ note: prev.note, items }).replace(/},{/g, '},\n{'));
    console.log(`catalog: reclassified ${items.length} items`);
    return;
  }
  const base = new Set((await readJson('data/securities.json', { items: [] })).items.map(i => i.s));
  const [funds, extra] = await Promise.all([probeFunds(), validateCandidates()]);
  const seen = new Set();
  const items = [...extra, ...funds].filter(i => !base.has(i.s) && !seen.has(i.s) && seen.add(i.s));
  if (items.length < (prev.items?.length || 0) * 0.6) {
    console.log(`catalog: only ${items.length} items (previous ${prev.items.length}) — keeping the previous file`);
    return;
  }
  items.sort((a, b) => a.s.localeCompare(b.s));
  await writeFile(OUT, JSON.stringify({ note: 'Generated by tools/build-catalog.mjs — do not edit by hand. Add symbols to data/candidates.json or data/watchlist.json.', items }, null, 0).replace(/},{/g, '},\n{'));
  console.log(`catalog: ${funds.length} Israeli ETFs + ${extra.length} stocks/ETFs -> ${OUT}`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch(e => { console.error('catalog build failed (non-fatal):', e.message); process.exit(0); });
