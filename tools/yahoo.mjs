/**
 * Minimal Yahoo Finance client for the build tools (runs in Node / GitHub Actions only).
 * spark: up to 20 symbols per request, returns latest price, previous close, currency and full name.
 * chart: single-symbol fallback.
 */
const UA = { 'User-Agent': 'MyWealth price feed (GitHub Actions)' };
export const sleep = ms => new Promise(r => setTimeout(r, ms));

function fromMeta(meta) {
  if (!meta || typeof meta.regularMarketPrice !== 'number') return null;
  return {
    price: meta.regularMarketPrice,
    currency: meta.currency || 'USD',
    previousClose: meta.chartPreviousClose ?? meta.previousClose ?? null,
    name: meta.longName || meta.shortName || null,
    type: meta.instrumentType || null,
    time: meta.regularMarketTime ? meta.regularMarketTime * 1000 : Date.now(),
  };
}

async function getJson(url) {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(url, { headers: UA });
      if (res.status === 429 || res.status >= 500) { await sleep(2500 * (attempt + 1)); continue; }
      if (!res.ok) return null;
      return await res.json();
    } catch { await sleep(1500); }
  }
  return null;
}

/** Quotes for up to 20 symbols. Unknown symbols are simply missing from the result. */
export async function spark(symbols) {
  const url = `https://query1.finance.yahoo.com/v7/finance/spark?symbols=${encodeURIComponent(symbols.join(','))}&range=1d&interval=1d`;
  const j = await getJson(url);
  const out = {};
  for (const r of j?.spark?.result || []) {
    const q = fromMeta(r.response?.[0]?.meta);
    if (q) out[r.symbol] = q;
  }
  return out;
}

export async function chart(symbol) {
  const j = await getJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=5d`);
  return fromMeta(j?.chart?.result?.[0]?.meta);
}

/** Quotes for any number of symbols: batches of 20, then a single-symbol retry for misses. */
export async function quotes(symbols, { delay = 300, retryMissing = true } = {}) {
  const out = {};
  for (let i = 0; i < symbols.length; i += 20) {
    Object.assign(out, await spark(symbols.slice(i, i + 20)));
    await sleep(delay);
  }
  if (retryMissing) {
    for (const s of symbols.filter(s => !out[s])) {
      const q = await chart(s);
      if (q) out[s] = q;
      await sleep(delay);
    }
  }
  return out;
}
