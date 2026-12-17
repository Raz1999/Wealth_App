#!/usr/bin/env node
/**
 * Builds data/prices.json — the app's price feed.
 *
 * Runs in GitHub Actions (server side, so no browser CORS problem) before each Pages deploy
 * and on a schedule. Reads the symbols from data/securities.json + data/watchlist.json,
 * fetches the latest quote for each from Yahoo Finance's public chart endpoint, plus FX rates
 * to ILS, and writes a single JSON file that the app loads from its own origin.
 *
 * Failures are non-fatal: a symbol that cannot be fetched is simply left out.
 * Usage: node tools/fetch-prices.mjs [outFile]
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

const OUT = process.argv[2] || 'data/prices.json';
const FX = ['USD', 'EUR', 'GBP'];
const DELAY_MS = 250;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function readJson(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')); } catch { return fallback; }
}

async function chart(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=5d`;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'MyWealth price feed (GitHub Actions)' } });
      if (res.status === 429) { await sleep(2000 * (attempt + 1)); continue; }
      if (!res.ok) return null;
      const meta = (await res.json())?.chart?.result?.[0]?.meta;
      if (!meta || typeof meta.regularMarketPrice !== 'number') return null;
      return {
        price: meta.regularMarketPrice,
        currency: meta.currency || 'USD',
        previousClose: meta.chartPreviousClose ?? meta.previousClose ?? null,
        name: meta.longName || meta.shortName || null,
        time: meta.regularMarketTime ? meta.regularMarketTime * 1000 : Date.now(),
      };
    } catch { await sleep(1000); }
  }
  return null;
}

async function main() {
  const catalog = await readJson('data/securities.json', { items: [] });
  const watch = await readJson('data/watchlist.json', { symbols: [] });
  const symbols = [...new Set([...catalog.items.map(i => i.s), ...(watch.symbols || [])].map(s => String(s).trim().toUpperCase()).filter(Boolean))];

  const quotes = {};
  let ok = 0;
  for (const s of symbols) {
    const q = await chart(s);
    if (q) { quotes[s] = q; ok++; }
    await sleep(DELAY_MS);
  }

  const fx = {};
  for (const cur of FX) {
    const q = await chart(`${cur}ILS=X`);
    if (q) fx[cur] = q.price;
    await sleep(DELAY_MS);
  }

  // Keep the previous file's quotes for symbols that failed this time (marked stale).
  const prev = await readJson(OUT, { quotes: {}, fx: {} });
  for (const [s, q] of Object.entries(prev.quotes || {})) if (!quotes[s] && symbols.includes(s)) quotes[s] = { ...q, stale: true };
  for (const [c, v] of Object.entries(prev.fx || {})) if (!fx[c]) fx[c] = v;

  await mkdir(dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify({ updatedAt: new Date().toISOString(), fx, quotes }));
  console.log(`price feed: ${ok}/${symbols.length} symbols, fx: ${Object.keys(fx).join(',') || 'none'} -> ${OUT}`);
}

main().catch(e => { console.error('price feed failed (non-fatal):', e.message); process.exit(0); });
