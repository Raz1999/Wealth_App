# MyWealth — Personal Financial Dashboard

A personal financial dashboard (Hebrew RTL / English) for net worth, assets, liabilities, forecasts and personalized recommendations.
**All data stays in your browser (localStorage).** Nothing is sent to a server except anonymous price requests for the tickers you enter.

## What's inside

- **Overview** — net worth (assets − liabilities), month-over-month change, key metrics (emergency fund, savings rate), allocation donut (by type / by asset), forecast and history.
- **Assets** — pension, study fund (השתלמות), investment provident fund, money-market fund, checking, deposits, investment portfolio, real estate, crypto, custom.
- **Investment portfolio** — holdings donut + detail table (price, daily change, value, weight, gain/loss, estimated 25% capital-gains tax). Live prices with currency conversion (USD→₪, TASE agorot→₪).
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

- Market data: Yahoo Finance through public CORS proxies (several, with automatic fallback). Israeli securities: use `TEVA.TA` or the numeric security ID. Mutual funds not on Yahoo: enter the value manually.
- Back up from **Settings → Back up to file**; restore the file on a new device. Data does not sync between devices.
- Recommendations are general information based on your inputs, not licensed investment advice.
