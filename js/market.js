/**
 * Market data — v3 strategy
 *
 * 1. Price feed: data/prices.json, built server-side by GitHub Actions every few hours and
 *    served from the app's own origin (no CORS proxies, works offline from cache).
 * 2. Crypto: live from CoinGecko (keyless, CORS-enabled), priced directly in ₪.
 * 3. FX fallback: Frankfurter (ECB rates, keyless, CORS-enabled) if the feed has no rate.
 * 4. Anything else (e.g. Israeli mutual funds by security number): the user enters the value.
 *
 * Symbol search uses the bundled catalogs: data/securities.json (curated) + data/catalog-auto.json
 * (all Israeli ETFs on Yahoo and more stocks, rebuilt weekly by tools/build-catalog.mjs).
 */

const FEED_URL = './data/prices.json';
const CATALOG_URL = './data/securities.json';
const CATALOG_AUTO_URL = './data/catalog-auto.json';
const COINGECKO = 'https://api.coingecko.com/api/v3/simple/price';
const FRANKFURTER = 'https://api.frankfurter.app/latest';
const TIMEOUT_MS = 8000;

let _feed = null, _feedAt = 0;
let _catalog = null;

/* ─── Pure helpers (unit-tested) ─────────────────────────────── */

/** Normalize what the user typed to a lookup symbol. Numeric IDs stay numeric (TASE security number). */
function normalizeSymbol(raw) {
  if (raw == null) return raw;
  return String(raw).trim().toUpperCase().replace(/\s+/g, '');
}

/** Kept for compatibility: numeric codes get the TASE suffix used by Yahoo. */
function tickerForYahoo(ticker) {
  if (!ticker) return ticker;
  const t = normalizeSymbol(ticker);
  if (t.includes('.') || t.includes('=')) return t;
  if (/^\d{6,}$/.test(t)) return t + '.TA';
  return t;
}

function isSecurityNumber(raw) { return /^\d{5,9}$/.test(normalizeSymbol(raw || '')); }

/** Extract price from a parsed Yahoo chart response object. */
function parseYahooResponse(json) { return parseYahooQuote(json)?.price ?? null; }

function parseYahooQuote(json) {
  const meta = json?.chart?.result?.[0]?.meta;
  if (!meta || typeof meta.regularMarketPrice !== 'number') return null;
  const prev = meta.chartPreviousClose ?? meta.previousClose ?? null;
  return {
    price: meta.regularMarketPrice,
    currency: meta.currency || 'USD',
    previousClose: typeof prev === 'number' ? prev : null,
    name: meta.longName || meta.shortName || meta.symbol || null,
    exchange: meta.exchangeName || null,
    time: meta.regularMarketTime ? meta.regularMarketTime * 1000 : Date.now(),
  };
}

/** Convert a price to ₪. ILA = agorot (TASE). fx: currency -> ₪ per unit. Null if no rate. */
function toILS(price, currency, fx = {}) {
  if (price == null) return null;
  const cur = currency || 'ILS';
  if (cur === 'ILA' || cur === 'ILa') return price / 100;
  if (cur === 'ILS') return price;
  if (cur === 'GBp' || cur === 'GBX') return fx.GBP ? (price / 100) * fx.GBP : null;
  return fx[cur] ? price * fx[cur] : null;
}

function dayChangePct(q) {
  if (!q || !q.previousClose) return null;
  return (q.price - q.previousClose) / q.previousClose * 100;
}

/** Normalize text for search: case, Hebrew quote marks (ת"א → תא), hyphens. */
function normSearch(x) {
  return String(x || '').toLowerCase().replace(/["'״׳`]/g, '').replace(/[-_/,()]+/g, ' ').replace(/\s+/g, ' ').trim();
}
const SYNONYMS = [[/אס ?אנד ?פי|snp|s ?& ?p/g, 's&p'], [/תל ?אביב/g, 'תא'], [/נסדק|נאסדאק/g, 'נאסדק'], [/ביטקוין/g, 'bitcoin']];
const _hay = new WeakMap();

/**
 * Search the catalog. Every word typed must appear in the symbol, English name or Hebrew name
 * ("קסם 125" finds "קסם סל ת"א 125"). Exact / prefix symbol matches rank first, then the curated
 * list before the auto-generated one. Returns up to `limit` items.
 */
function searchCatalog(items, query, limit = 8) {
  const raw = String(query || '').trim().toLowerCase();
  let q = normSearch(query);
  if (!q) return [];
  SYNONYMS.forEach(([re, to]) => { q = q.replace(re, to); });
  const tokens = q.split(' ');
  const scored = [];
  for (const it of items) {
    const s = it.s.toLowerCase(), base = s.split(/[.-]/)[0];
    let hay = _hay.get(it);
    if (!hay) { hay = normSearch(`${it.s} ${it.n || ''} ${it.he || ''}`); _hay.set(it, hay); }
    let score = -1;
    if (s === raw || base === raw || s.split('.')[0] === raw || s === q) score = 0;
    else if (s.startsWith(raw) || s.startsWith(q)) score = 1;
    else {
      // Each typed word must start a word of the name (numbers must match whole: "125" ≠ "F125").
      const words = hay.split(' ');
      const hit = t => /^\d+$/.test(t) ? words.includes(t) : words.some(w => w.startsWith(t)) || (t.length >= 3 && hay.includes(t));
      if (tokens.every(hit)) score = words.slice(1).some(w => w.startsWith(tokens[0])) ? 2 : 3;
    }
    if (score >= 0) scored.push([score, it.auto ? 1 : 0, (it.he || it.n || '').length, it]);
  }
  return scored.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).slice(0, limit).map(x => x[3]);
}

/** Look up a quote in the feed and return it priced in ₪, or null. */
function quoteFromFeed(feed, symbol) {
  const q = feed?.quotes?.[normalizeSymbol(symbol)];
  if (!q) return null;
  const priceILS = toILS(q.price, q.currency, feed.fx || {});
  if (priceILS == null) return null;
  return { ...q, priceILS, change: dayChangePct(q), source: 'feed' };
}

/* ─── Network ────────────────────────────────────────────────── */

async function fetchJson(url) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), TIMEOUT_MS) : null;
  try {
    const res = await fetch(url, ctrl ? { signal: ctrl.signal, cache: 'no-cache' } : undefined);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.json();
  } finally { if (timer) clearTimeout(timer); }
}

async function loadCatalog() {
  if (_catalog) return _catalog;
  const [base, auto] = await Promise.all([
    fetchJson(CATALOG_URL).then(j => j.items || []).catch(() => []),
    fetchJson(CATALOG_AUTO_URL).then(j => (j.items || []).map(i => ({ ...i, auto: true }))).catch(() => []),
  ]);
  const seen = new Set(base.map(i => i.s));
  _catalog = [...base, ...auto.filter(i => !seen.has(i.s))];
  return _catalog;
}

/** Price feed, refetched at most every 10 minutes. Returns null if unavailable. */
async function loadFeed(force = false) {
  if (_feed && !force && Date.now() - _feedAt < 10 * 60 * 1000) return _feed;
  try { _feed = await fetchJson(FEED_URL + '?t=' + Math.floor(Date.now() / 600000)); _feedAt = Date.now(); }
  catch { /* keep the previous feed, if any */ }
  return _feed;
}

async function fetchCryptoILS(ids) {
  if (!ids.length) return {};
  try {
    const j = await fetchJson(`${COINGECKO}?ids=${ids.join(',')}&vs_currencies=ils&include_24hr_change=true`);
    const out = {};
    for (const id of ids) if (j[id]?.ils) out[id] = { priceILS: j[id].ils, change: j[id].ils_24h_change ?? null };
    return out;
  } catch { return {}; }
}

async function fetchFxFallback(curs) {
  const need = curs.filter(c => ['USD', 'EUR', 'GBP'].includes(c));
  const fx = {};
  await Promise.all(need.map(async c => {
    try { const j = await fetchJson(`${FRANKFURTER}?from=${c}&to=ILS`); if (j?.rates?.ILS) fx[c] = j.rates.ILS; } catch {}
  }));
  return fx;
}

/**
 * Refresh every holding of a portfolio.
 * Holdings with a quantity get totalValue = quantity × price in ₪; holdings without a known
 * price keep the value the user entered (manual).
 * Returns { holdings, updated, manual: [names], feedTime }.
 */
async function refreshPortfolioHoldings(asset) {
  const holdings = (asset.fields?.holdings || []).map(h => ({ ...h }));
  const [feed, catalog] = await Promise.all([loadFeed(true), loadCatalog()]);
  if (feed && Object.keys(feed.fx || {}).length < 3) feed.fx = { ...(await fetchFxFallback(['USD', 'EUR', 'GBP'])), ...(feed.fx || {}) };

  const cgIds = holdings.map(h => h.cg || catalog.find(c => c.s === normalizeSymbol(h.ticker))?.cg).filter(Boolean);
  const crypto = await fetchCryptoILS([...new Set(cgIds)]);

  let updated = 0;
  const manual = [];
  holdings.forEach(h => {
    const cg = h.cg || catalog.find(c => c.s === normalizeSymbol(h.ticker))?.cg;
    let q = cg && crypto[cg] ? { priceILS: crypto[cg].priceILS, price: crypto[cg].priceILS, currency: 'ILS', change: crypto[cg].change, time: Date.now(), source: 'coingecko' } : null;
    if (!q && h.ticker) q = quoteFromFeed(feed, h.ticker);
    if (!q) { manual.push(h.name || h.ticker); h.priceSource = 'manual'; return; }
    h.price = q.price;
    h.currency = q.currency;
    h.priceILS = q.priceILS;
    h.dayChangePct = q.change;
    h.priceUpdatedAt = new Date(q.time || Date.now()).toISOString();
    h.priceSource = q.source;
    if (!h.name && q.name) h.name = q.name;
    if (h.quantity > 0) h.totalValue = Math.round(h.quantity * q.priceILS);
    updated++;
  });
  return { holdings, updated, manual, feedTime: feed?.updatedAt || null };
}

/** Price info for a single symbol (used by the autocomplete preview). */
async function lookupSymbol(symbol) {
  const [feed, catalog] = await Promise.all([loadFeed(), loadCatalog()]);
  const s = normalizeSymbol(symbol);
  const item = catalog.find(c => c.s === s) || null;
  if (item?.cg) {
    const c = await fetchCryptoILS([item.cg]);
    if (c[item.cg]) return { item, quote: { priceILS: c[item.cg].priceILS, price: c[item.cg].priceILS, currency: 'ILS' } };
  }
  return { item, quote: quoteFromFeed(feed, s) };
}

const _exports = { normalizeSymbol, tickerForYahoo, isSecurityNumber, parseYahooResponse, parseYahooQuote, toILS, dayChangePct, searchCatalog, quoteFromFeed,
  loadCatalog, loadFeed, refreshPortfolioHoldings, lookupSymbol };
if (typeof module !== 'undefined') module.exports = _exports;
export { normalizeSymbol, tickerForYahoo, isSecurityNumber, parseYahooResponse, parseYahooQuote, toILS, dayChangePct, searchCatalog, quoteFromFeed,
  loadCatalog, loadFeed, refreshPortfolioHoldings, lookupSymbol };
