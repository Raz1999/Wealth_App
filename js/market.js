/**
 * Market data — Yahoo Finance chart API through public CORS proxies.
 *
 * Upgrades over v1:
 *  - several proxies, tried in order, with a timeout; the last one that worked is tried first next time
 *  - currency aware: TASE prices are quoted in agorot (ILA) and are divided by 100;
 *    foreign prices are converted to ₪ with live FX rates (e.g. USDILS=X)
 *  - returns name, currency, previous close (daily change) and a timestamp, for caching
 */

const YAHOO_HOSTS = ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com'];

const PROXIES = [
  { name: 'corsproxy',  build: u => `https://corsproxy.io/?url=${encodeURIComponent(u)}` },
  { name: 'allorigins', build: u => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}` },
  { name: 'codetabs',   build: u => `https://api.codetabs.com/v1/proxy/?quest=${encodeURIComponent(u)}` },
];

const TIMEOUT_MS = 9000;
const CACHE_TTL_MS = 15 * 60 * 1000; // reuse a quote for 15 minutes
let preferredProxy = 0;

/** Convert a raw ticker/fund code to Yahoo Finance format. */
function tickerForYahoo(ticker) {
  if (!ticker) return ticker;
  const t = String(ticker).trim().toUpperCase();
  if (t.includes('.') || t.includes('=')) return t;   // already has suffix (e.g. TEVA.TA, USDILS=X)
  if (/^\d{6,}$/.test(t)) return t + '.TA';           // Israeli security numeric code
  return t;
}

/** Extract price from a parsed Yahoo Finance chart API response object. */
function parseYahooResponse(json) {
  return parseYahooQuote(json)?.price ?? null;
}

/** Full quote from a chart response: { price, currency, previousClose, name, exchange, time } or null. */
function parseYahooQuote(json) {
  const meta = json?.chart?.result?.[0]?.meta;
  if (!meta || typeof meta.regularMarketPrice !== 'number') return null;
  const prev = meta.chartPreviousClose ?? meta.previousClose ?? null;
  return {
    price:         meta.regularMarketPrice,
    currency:      meta.currency || 'USD',
    previousClose: typeof prev === 'number' ? prev : null,
    name:          meta.longName || meta.shortName || meta.symbol || null,
    exchange:      meta.exchangeName || null,
    time:          meta.regularMarketTime ? meta.regularMarketTime * 1000 : Date.now(),
  };
}

/**
 * Convert a price to ₪.
 * ILA/ILa = agorot (TASE). fx maps currency -> ₪ per unit. Returns null if no rate is known.
 */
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

async function fetchWithTimeout(url) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), TIMEOUT_MS) : null;
  try {
    const res = await fetch(url, ctrl ? { signal: ctrl.signal } : undefined);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const text = await res.text();
    const json = JSON.parse(text);
    // allorigins /get wraps content — handle both shapes
    return typeof json?.contents === 'string' ? JSON.parse(json.contents) : json;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Fetch a Yahoo URL path through the proxy chain. Returns parsed JSON or throws. */
async function fetchYahoo(path) {
  let lastErr;
  for (let i = 0; i < PROXIES.length; i++) {
    const pi = (preferredProxy + i) % PROXIES.length;
    for (const host of YAHOO_HOSTS) {
      try {
        const json = await fetchWithTimeout(PROXIES[pi].build(host + path));
        preferredProxy = pi;
        return json;
      } catch (e) { lastErr = e; }
    }
  }
  throw lastErr || new Error('all proxies failed');
}

/** Fetch a full quote for one ticker, using the cache when fresh. Returns quote or null. */
async function fetchQuote(rawTicker, cache = {}) {
  const ticker = tickerForYahoo(rawTicker);
  if (!ticker) return null;
  const hit = cache[ticker];
  if (hit && Date.now() - hit.fetchedAt < CACHE_TTL_MS) return hit;
  try {
    const json = await fetchYahoo(`/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1d&range=5d`);
    const q = parseYahooQuote(json);
    if (!q) return null;
    const quote = { ...q, ticker, fetchedAt: Date.now() };
    cache[ticker] = quote;
    return quote;
  } catch {
    return null;
  }
}

/** Backward compatible: price only. */
async function fetchPrice(rawTicker) {
  return (await fetchQuote(rawTicker))?.price ?? null;
}

/** ₪ per unit for each currency, e.g. { USD: 3.62 }. Missing rates are omitted. */
async function fetchFxRates(currencies, cache = {}) {
  const need = [...new Set(currencies)].filter(c => c && !['ILS', 'ILA', 'ILa'].includes(c))
    .map(c => (c === 'GBp' || c === 'GBX') ? 'GBP' : c);
  const fx = {};
  await Promise.all([...new Set(need)].map(async cur => {
    const q = await fetchQuote(`${cur}ILS=X`, cache);
    if (q?.price) fx[cur] = q.price;
  }));
  return fx;
}

/** Run async tasks with a concurrency limit. */
async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const idx = i++; out[idx] = await fn(items[idx], idx); }
  });
  await Promise.all(workers);
  return out;
}

/**
 * Refresh every holding of a portfolio asset.
 * Holdings with a quantity get totalValue = quantity × price in ₪.
 * Returns { holdings, updated, failed: [tickers], fx }.
 */
async function refreshPortfolioHoldings(asset, cache = {}) {
  const holdings = (asset.fields?.holdings || []).map(h => ({ ...h }));
  const quotes = await pool(holdings, 4, h => fetchQuote(h.ticker, cache));
  const fx = await fetchFxRates(quotes.filter(Boolean).map(q => q.currency), cache);
  let updated = 0;
  const failed = [];
  holdings.forEach((h, i) => {
    const q = quotes[i];
    if (!q) { if (h.ticker) failed.push(h.ticker); return; }
    const priceILS = toILS(q.price, q.currency, fx);
    if (priceILS == null) { failed.push(h.ticker); return; }
    h.price = q.price;
    h.currency = q.currency;
    h.priceILS = priceILS;
    h.dayChangePct = dayChangePct(q);
    h.priceUpdatedAt = new Date(q.fetchedAt).toISOString();
    if (!h.name && q.name) h.name = q.name;
    if (h.quantity > 0) h.totalValue = Math.round(h.quantity * priceILS);
    updated++;
  });
  return { holdings, updated, failed, fx };
}

/** Backward compatible: Map<ticker, price|null>. */
async function fetchPortfolioPrices(asset) {
  const holdings = asset.fields?.holdings || [];
  const results = await Promise.all(holdings.map(async h => [h.ticker, await fetchPrice(h.ticker)]));
  return new Map(results);
}

const _exports = { tickerForYahoo, parseYahooResponse, parseYahooQuote, toILS, dayChangePct, fetchQuote, fetchPrice, fetchFxRates, refreshPortfolioHoldings, fetchPortfolioPrices, PROXIES };
if (typeof module !== 'undefined') module.exports = _exports;
export { tickerForYahoo, parseYahooResponse, parseYahooQuote, toILS, dayChangePct, fetchQuote, fetchPrice, fetchFxRates, refreshPortfolioHoldings, fetchPortfolioPrices, PROXIES };
