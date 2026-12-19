#!/usr/bin/env node
/**
 * Builds data/prices.json — the app's price feed.
 *
 * Runs in GitHub Actions (server side, so no browser CORS problem) before each Pages deploy
 * and on a schedule. Reads the symbols from data/securities.json, data/catalog-auto.json and
 * data/watchlist.json, fetches the latest quotes from Yahoo Finance in batches of 20, plus FX rates
 * to ILS, and writes a single JSON file that the app loads from its own origin.
 *
 * Failures are non-fatal: a symbol that cannot be fetched is simply left out.
 * Usage: node tools/fetch-prices.mjs [outFile]
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { quotes as fetchQuotes, chart } from './yahoo.mjs';

const OUT = process.argv[2] || 'data/prices.json';
const FX = ['USD', 'EUR', 'GBP'];
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function readJson(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')); } catch { return fallback; }
}

async function main() {
  const catalog = await readJson('data/securities.json', { items: [] });
  const auto = await readJson('data/catalog-auto.json', { items: [] });
  const watch = await readJson('data/watchlist.json', { symbols: [] });
  const symbols = [...new Set([...catalog.items, ...auto.items].map(i => i.s).concat(watch.symbols || [])
    .map(s => String(s).trim().toUpperCase()).filter(Boolean))];

  // Names are already in the catalogs; keep them in the feed only for watchlist symbols (saves space).
  const named = new Set((watch.symbols || []).map(s => String(s).trim().toUpperCase()));
  const raw = await fetchQuotes(symbols, { delay: 300, retryMissing: true });
  const quotes = {};
  for (const [s, q] of Object.entries(raw)) {
    quotes[s] = { price: q.price, currency: q.currency, previousClose: q.previousClose, time: q.time, ...(named.has(s) ? { name: q.name } : {}) };
  }
  const ok = Object.keys(quotes).length;

  const fx = {};
  for (const cur of FX) {
    const q = await chart(`${cur}ILS=X`);
    if (q) fx[cur] = q.price;
    await sleep(300);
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
