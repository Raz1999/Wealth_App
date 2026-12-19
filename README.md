# MyWealth — Personal Financial Dashboard

A personal financial dashboard (Hebrew RTL / English) for net worth, assets, liabilities, forecasts and personalized recommendations.
**All data stays in your browser (localStorage).** Prices come from a feed file published with the site, so your holdings are never sent anywhere (crypto prices are fetched from CoinGecko by coin id only).

## What's inside

- **Overview** — net worth with monthly and year-to-date change, a "today" panel (daily market move, top movers, to-dos and upcoming dates), key metrics incl. progress to financial independence, net worth history/forecast, assets table with 30-day change, allocation donut, upcoming events. Two-column layout on desktop, single column on mobile.
- **Assets** — pension, study fund (השתלמות), investment provident fund, money-market fund, checking, deposits, investment portfolio, real estate, crypto, custom.
- **Investment portfolio** — built for copying from your broker app: pick a security (autocomplete by name, symbol or Hebrew name), enter quantity, current value and optional change-from-cost. Donut by holding or by investment type, detail table, estimated 25% capital-gains tax, and a forward-looking **"what lies ahead"** card: expected value in 5/10/20 years with a likely range (fan chart) and risk level.
- **Reviews** — pension, study fund and provident fund pages include an automatic review: balance vs. a typical saver your age, fees vs. default funds, track vs. age, contribution rate (incl. severance), expected annuity and replacement rate.
- **"?" explanations** — hover or tap for the reasoning behind every recommendation and metric.
- **Liabilities** — mortgage tracks, loans, car loans, credit card, overdraft. Amortization, payoff date, remaining interest, CPI-linked balances.
- **Planning & recommendations** — rule-based advice from your own data (expensive debt, emergency fund, idle cash, fees vs. benchmarks, pension minimums, concentration, maturing deposits, allocation drift, savings rate), financial-independence calculator, pension annuity estimate, target forecast, debt payoff plan (avalanche), fee cost per asset, rebalancing.
- **Quick update** — update every balance on one screen once a month; every update is kept in the asset's value history.
- **Simulator** — "what if" for contributions, returns and fees.
- **Works offline / installable (PWA)** — add to your phone's home screen.

## Running locally

```bash
npm install
python -m http.server 8080
```
Then open http://localhost:8080

## Tests

```bash
npm test
```

## Deploying to GitHub Pages

The workflow in `.github/workflows/pages.yml` runs the tests and publishes the site on every push to `main`.
One-time setup: repository **Settings → Pages → Build and deployment → Source: GitHub Actions**.
The site will be at `https://<user>.github.io/<repo>/`.

## Notes

- **Market data strategy**
  - `data/securities.json` — curated catalog (~150 popular ETFs, US/Israeli stocks, crypto).
  - `data/catalog-auto.json` — generated weekly by `tools/build-catalog.mjs` (workflow `catalog.yml`): every Israeli ETF (קרנות סל — KSM/קסם, Tachlit/תכלית, Harel/הראל, MTF/מגדל, IBI) found on Yahoo, classified by the index it tracks and given a Hebrew name, plus the validated symbols from `data/candidates.json` (more TASE and US stocks/ETFs). Search is word-based: "קסם 125", "תכלית S&P", "הראל נאסדק".
  - `tools/fetch-prices.mjs` runs in GitHub Actions (on every deploy and every 3 hours on trading days) and publishes `data/prices.json` with prices and FX rates. The browser reads it from the site itself — no CORS proxies.
  - To get prices for more symbols, add Yahoo symbols (e.g. `MSFT`, `ESLT.TA`) to `data/watchlist.json`.
  - Crypto: CoinGecko in ₪. FX fallback: Frankfurter (ECB).
  - Israeli mutual funds by security number: enter the value manually and update it in the monthly quick update.
- Fonts: IBM Plex Sans Hebrew (SIL Open Font License), self-hosted in `fonts/`.
- Back up from **Settings → Back up to file**; restore the file on a new device. Data does not sync between devices.
- Recommendations are general information based on your inputs, not licensed investment advice.
