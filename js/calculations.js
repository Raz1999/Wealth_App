/**
 * Standard FV with compound interest and monthly contributions.
 * Effective annual rate = annualRate - annualFee (fee as drag).
 */
function projectStandard({ pv, annualRate, annualFee = 0, pmt = 0, months }) {
  const effectiveAnnual = annualRate - annualFee;
  const rm = effectiveAnnual / 12;
  if (Math.abs(rm) < 1e-10) return pv + pmt * months;
  const fv = pv * Math.pow(1 + rm, months) + pmt * ((Math.pow(1 + rm, months) - 1) / rm);
  return fv;
}

/**
 * Pension / Study Fund FV.
 * PMT derived from salary × contribution percentages, minus deposit fee.
 * Accumulation fee applied as annual drag on rate.
 */
function projectPension({ pv, annualRate, accumulationFee = 0, depositFee = 0, salary, employeeContrib, employerContrib, months }) {
  const pmtGross = salary * (employeeContrib + employerContrib);
  const pmtNet = pmtGross * (1 - depositFee);
  return projectStandard({ pv, annualRate, annualFee: accumulationFee, pmt: pmtNet, months });
}

/**
 * Bank deposit — simple or compound interest, no contributions.
 * If autoRenew is false, value flatlines at maturityMonths.
 */
function projectDeposit({ principal, annualRate, interestType = 'simple', months, maturityMonths = null, autoRenew = true }) {
  const effectiveMonths = (!autoRenew && maturityMonths !== null && months > maturityMonths)
    ? maturityMonths
    : months;
  if (interestType === 'simple') {
    return principal * (1 + annualRate * (effectiveMonths / 12));
  }
  return projectStandard({ pv: principal, annualRate, annualFee: 0, pmt: 0, months: effectiveMonths });
}

const MARKET_RATE_ANNUAL = 0.10; // S&P 500 historical average
const TA125_RATE_ANNUAL  = 0.08; // ת"א 125 historical average
const MSCI_WORLD_RATE    = 0.09; // MSCI World historical average

/**
 * Investment classes for portfolio holdings: long-run expected nominal return (%/yr) and volatility (%).
 * Conservative, round planning assumptions — not predictions.
 */
const ASSET_CLASSES = {
  us_index:     { rate: 9,  vol: 16, he: 'מדד אמריקאי (S&P 500 / שוק רחב)', en: 'US index (S&P 500 / total market)' },
  nasdaq:       { rate: 10, vol: 22, he: 'נאסד"ק / טכנולוגיה',               en: 'Nasdaq / technology' },
  global_index: { rate: 8,  vol: 15, he: 'מניות עולמי',                      en: 'Global equities' },
  em_index:     { rate: 8,  vol: 20, he: 'שווקים מתעוררים',                  en: 'Emerging markets' },
  il_index:     { rate: 8,  vol: 18, he: 'מדד ישראלי (ת"א 35/125)',          en: 'Israeli index (TA-35/125)' },
  stock:        { rate: 8,  vol: 32, he: 'מניה בודדת',                       en: 'Single stock' },
  bonds:        { rate: 4,  vol: 6,  he: 'אג"ח',                              en: 'Bonds' },
  cash:         { rate: 4,  vol: 1,  he: 'מזומן / כספית / פיקדון',            en: 'Cash / money market' },
  commodity:    { rate: 5,  vol: 16, he: 'זהב / סחורות',                     en: 'Gold / commodities' },
  crypto:       { rate: 6,  vol: 70, he: 'קריפטו',                           en: 'Crypto' },
  manual:       { rate: null, vol: 18, he: 'אחר — תשואה ידנית',              en: 'Other — manual return' },
};

const LEGACY_MODE_CLASS = { market: 'us_index', msci: 'global_index', ta125: 'il_index' };

function holdingClass(h) {
  if (h.assetClass && ASSET_CLASSES[h.assetClass]) return h.assetClass;
  return LEGACY_MODE_CLASS[h.projectionMode] || 'manual';
}

/** Returns holding annual rate as a decimal (0–1). */
function getHoldingRate(holding) {
  if (holding.assetClass && ASSET_CLASSES[holding.assetClass] && holding.assetClass !== 'manual') {
    return ASSET_CLASSES[holding.assetClass].rate / 100;
  }
  if (holding.assetClass === 'manual') return (holding.manualReturn || 0) / 100;
  if (holding.projectionMode === 'market')    return MARKET_RATE_ANNUAL;
  if (holding.projectionMode === 'ta125')     return TA125_RATE_ANNUAL;
  if (holding.projectionMode === 'msci')      return MSCI_WORLD_RATE;
  if (holding.projectionMode === 'unknown')   return 0;
  if (holding.projectionMode === 'manual')    return (holding.manualReturn || 0) / 100;
  // 'historical' — user entered their own researched rate in manualReturn
  return (holding.historicalCagr || holding.manualReturn || 0) / 100;
}

/**
 * Compute the effective annual return for a portfolio asset (%).
 * Weighted average of holding rates minus management fee.
 */
function getPortfolioEffectiveReturn(asset) {
  const holdings = asset.fields?.holdings || [];
  const totalVal  = holdings.reduce((s, h) => s + (h.totalValue || 0), 0);
  if (!totalVal || !holdings.length) return 0;
  const weighted  = holdings.reduce((s, h) => {
    const w = (h.totalValue || 0) / totalVal;
    return s + w * getHoldingRate(h) * 100;
  }, 0);
  return Math.max(0, weighted - (asset.fields?.managementFee || 0));
}

/**
 * Dispatch projection for any asset type.
 * Returns array of { month, value } for chart plotting.
 * All percentage fields in `asset.fields` are stored as RAW % (e.g. 7 = 7%).
 * This function converts to decimals before passing to projection math.
 */
function projectAsset(asset, totalMonths = 240) {
  const { type, fields } = asset;
  const points = [];
  const step = Math.max(1, Math.floor(totalMonths / 120));

  for (let m = 0; m <= totalMonths; m += step) {
    let fv;

    if (type === 'pension' || type === 'hashtalamut') {
      fv = projectPension({
        pv:              fields.currentValue || 0,
        annualRate:      (fields.expectedReturn || 0) / 100,
        accumulationFee: (fields.managementFee || 0) / 100,
        depositFee:      (fields.depFee || 0) / 100,
        salary:          fields.salary || 0,
        employeeContrib: (fields.employeeContrib || 0) / 100,
        employerContrib: ((fields.employerContrib || 0) + (type === 'pension' ? (fields.severanceContrib ?? 6) : 0)) / 100,
        months: m
      });
    } else if (type === 'deposit') {
      const maturityDate = fields.maturityDate ? new Date(fields.maturityDate) : null;
      const maturityMonths = maturityDate
        ? Math.max(0, Math.round((maturityDate - new Date()) / (1000 * 60 * 60 * 24 * 30.44)))
        : null;
      fv = projectDeposit({
        principal:     fields.principal || 0,
        annualRate:    (fields.interestRate || 0) / 100,
        interestType:  fields.interestType || 'simple',
        months: m,
        maturityMonths,
        autoRenew: fields.autoRenew === 'true' || fields.autoRenew === true
      });
    } else if (type === 'portfolio') {
      const holdings = fields.holdings || [];
      const totalHoldingsValue = holdings.reduce((s, h) => s + (h.totalValue || 0), 0);
      const monthlyPmt = fields.monthlyContribution || 0;
      const cash = fields.cash || 0;
      if (!holdings.length) {
        fv = cash + monthlyPmt * m;
      } else {
        fv = holdings.reduce((s, h) => {
          const hv = h.totalValue || 0;
          const weight = totalHoldingsValue > 0 ? hv / totalHoldingsValue : 0;
          return s + projectStandard({
            pv: hv,
            annualRate: getHoldingRate(h),
            annualFee: (fields.managementFee || 0) / 100,
            pmt: monthlyPmt * weight,
            months: m
          });
        }, 0) + cash;
      }
    } else {
      // gemel, kesafi, checking, custom
      fv = projectStandard({
        pv:         fields.currentValue || fields.balance || 0,
        annualRate: (fields.expectedReturn || fields.interestRate || 0) / 100,
        annualFee:  (fields.managementFee || 0) / 100,
        pmt:        fields.monthlyContribution || 0,
        months: m
      });
    }
    points.push({ month: m, value: Math.round(fv) });
  }
  return points;
}

/**
 * Sum effective monthly contributions across all assets.
 * Excludes checking accounts and deposits (no PMT).
 * Percentage fields are stored as RAW % — divide by 100 here.
 */
function totalMonthlyContribution(assets) {
  return assets.reduce((sum, a) => {
    const f = a.fields || {};
    if (a.type === 'checking' || a.type === 'deposit') return sum;
    if (a.type === 'pension' || a.type === 'hashtalamut') {
      return sum + salaryContribution(a) * (1 - (f.depFee || 0) / 100);
    }
    return sum + (f.monthlyContribution || 0);
  }, 0);
}

/** Gross monthly deposit from salary-based products (pension includes severance, default 6%). */
function salaryContribution(asset) {
  const f = asset.fields || {};
  const sev = asset.type === 'pension' ? (f.severanceContrib ?? 6) : 0;
  return (f.salary || 0) * ((f.employeeContrib || 0) + (f.employerContrib || 0) + sev) / 100;
}

/**
 * Portfolio-aware current value helper.
 * Portfolio assets store value per holding, not as a top-level currentValue.
 */
function getAssetCurrentValue(asset) {
  if (asset.type === 'portfolio') {
    return (asset.fields?.holdings || []).reduce((s, h) => s + (h.totalValue || 0), 0) + (asset.fields?.cash || 0);
  }
  return asset.fields?.currentValue ?? asset.fields?.balance ?? asset.fields?.principal ?? 0;
}

/**
 * Compute projected total at a target date/age/year.
 * Returns { total, yearAt, ageAt, yearsAway }.
 */
function computeTargetForecast(assets, settings) {
  const { targetMode = 'years', targetValue = 20, currentAge = 0, inflationRate = 0 } = settings;
  const currentYear = new Date().getFullYear();
  let months;
  if (targetMode === 'age' && currentAge > 0)
    months = Math.max(0, (targetValue - currentAge)) * 12;
  else if (targetMode === 'year')
    months = Math.max(0, (targetValue - currentYear)) * 12;
  else
    months = Math.max(0, targetValue) * 12;

  const total     = assets.reduce((s, a) => s + (projectAsset(a, months).at(-1)?.value ?? 0), 0);
  const yearsAway = Math.round(months / 12);
  const yearAt    = currentYear + yearsAway;
  const ageAt     = currentAge ? currentAge + yearsAway : 0;
  const realValue = yearsAway > 0 && inflationRate > 0
    ? total / Math.pow(1 + inflationRate / 100, yearsAway)
    : null;
  return { total, yearAt, ageAt, yearsAway, realValue };
}

/**
 * Compute the additional monthly contribution needed to reach a target amount.
 * Uses weighted average portfolio return for the PMT formula.
 * Returns 0 if already on track or no target set.
 */
function computeRequiredMonthly(assets, settings) {
  const { targetMode = 'years', targetValue = 20, currentAge = 0, targetAmount = 0 } = settings;
  if (!targetAmount) return 0;

  const currentYear = new Date().getFullYear();
  let months;
  if (targetMode === 'age' && currentAge > 0) months = Math.max(0, (targetValue - currentAge)) * 12;
  else if (targetMode === 'year') months = Math.max(0, (targetValue - currentYear)) * 12;
  else months = Math.max(0, targetValue) * 12;

  if (months <= 0) return 0;

  const baseline = assets.reduce((s, a) => s + (projectAsset(a, months).at(-1)?.value ?? 0), 0);
  const gap = targetAmount - baseline;
  if (gap <= 0) return 0;

  const totalVal = assets.reduce((s, a) => s + getAssetCurrentValue(a), 0);
  let weightedRate = 0;
  if (totalVal > 0) {
    weightedRate = assets.reduce((s, a) => {
      const w = getAssetCurrentValue(a) / totalVal;
      const r = a.type === 'portfolio'
        ? getPortfolioEffectiveReturn(a) / 100
        : (a.fields?.expectedReturn || a.fields?.interestRate || 0) / 100;
      return s + w * r;
    }, 0);
  }

  const rm = weightedRate / 12;
  if (Math.abs(rm) < 1e-10) return Math.ceil(gap / months);
  return Math.ceil(gap * rm / (Math.pow(1 + rm, months) - 1));
}


/* ─── Portfolio / planning helpers ─────────────────────────────── */

/** Expected annual return (%) for any asset, before fees for non-portfolio types. */
function assetAnnualReturn(asset) {
  if (asset.type === 'portfolio') return getPortfolioEffectiveReturn(asset);
  return asset.fields?.expectedReturn || asset.fields?.interestRate || 0;
}

/** Value-weighted average annual return (%) across assets. */
function avgAnnualReturn(assets) {
  const totalValue = assets.reduce((s, a) => s + getAssetCurrentValue(a), 0);
  if (!totalValue) return 0;
  return assets.reduce((s, a) => s + (getAssetCurrentValue(a) / totalValue) * assetAnnualReturn(a), 0);
}

/** Sum of projected values of all assets after `months`. */
function projectedTotal(assets, months) {
  return assets.reduce((s, a) => s + (projectAsset(a, months).at(-1)?.value ?? 0), 0);
}

/** Annual fee (%) charged on accumulated balance. */
function assetFee(asset) {
  return asset.fields?.managementFee || 0;
}

/**
 * How much fees cost over `months`: projected value with fees set to zero
 * minus projected value with the current fees.
 */
function feeImpact(asset, months) {
  const withFees = projectAsset(asset, months).at(-1)?.value ?? 0;
  const noFeeFields = { ...asset.fields, managementFee: 0, depFee: 0 };
  const noFees = projectAsset({ ...asset, fields: noFeeFields }, months).at(-1)?.value ?? 0;
  return Math.max(0, noFees - withFees);
}

function monthsToRetirement(settings) {
  const age = settings.currentAge || 0;
  const ret = settings.retirementAge || 67;
  return age > 0 ? Math.max(0, (ret - age) * 12) : 0;
}

/** Assets that can fund early financial independence (not pension, not your home). */
const NON_INVESTABLE = ['pension', 'realestate'];
function investableAssets(assets) {
  return assets.filter(a => !NON_INVESTABLE.includes(a.type));
}

/**
 * Financial-independence analysis.
 * FI number = annual retirement spending / withdrawal rate.
 * Finds the first year where investable assets (in today's money) reach it.
 */
function fiAnalysis(assets, settings, maxYears = 50) {
  const monthlySpend = settings.retirementExpenses || settings.monthlyExpenses || 0;
  const wr   = (settings.withdrawalRate || 4) / 100;
  const infl = (settings.inflationRate || 0) / 100;
  const fiNumber = monthlySpend > 0 ? (monthlySpend * 12) / wr : 0;
  const inv = investableAssets(assets);
  const currentInvestable = inv.reduce((s, a) => s + getAssetCurrentValue(a), 0);
  const series = [];
  let yearsToFi = null;
  for (let y = 0; y <= maxYears; y++) {
    const nominal = projectedTotal(inv, y * 12);
    const real = nominal / Math.pow(1 + infl, y);
    series.push({ year: y, real: Math.round(real) });
    if (yearsToFi === null && fiNumber > 0 && real >= fiNumber) yearsToFi = y;
  }
  const progress = fiNumber > 0 ? Math.min(1, currentInvestable / fiNumber) : 0;
  const ageAtFi = yearsToFi !== null && settings.currentAge ? settings.currentAge + yearsToFi : null;
  const safeMonthlyIncomeToday = (currentInvestable * wr) / 12;
  return { fiNumber, currentInvestable, progress, yearsToFi, ageAtFi, series, safeMonthlyIncomeToday };
}

/**
 * Estimated monthly pension annuity at retirement: projected pension balance / conversion factor.
 * Returns { nominal, real, balanceAtRetirement, years }.
 */
function pensionAnnuity(assets, settings) {
  const months = monthsToRetirement(settings);
  const pensions = assets.filter(a => a.type === 'pension');
  const balanceAtRetirement = projectedTotal(pensions, months);
  const factor = settings.annuityFactor || 200;
  const nominal = factor > 0 ? balanceAtRetirement / factor : 0;
  const years = months / 12;
  const real = nominal / Math.pow(1 + (settings.inflationRate || 0) / 100, years);
  return { nominal, real, balanceAtRetirement, years, hasAge: (settings.currentAge || 0) > 0 };
}

/** Holdings breakdown for a portfolio: [{ticker, name, value, pct, gain, gainPct}] sorted by value. */
function holdingsBreakdown(asset) {
  const holdings = asset.fields?.holdings || [];
  const total = holdings.reduce((s, h) => s + (h.totalValue || 0), 0);
  const grand = total + (asset.fields?.cash || 0);
  return holdings
    .map(h => {
      const value = h.totalValue || 0;
      const cost  = h.costBasis || 0;
      return {
        ticker: h.ticker, name: h.name || h.ticker, value,
        currency: h.currency || 'ILS', price: h.price ?? null, change: h.dayChangePct ?? null,
        pct: grand ? value / grand * 100 : 0,
        cost, gain: cost ? value - cost : null, gainPct: cost ? (value - cost) / cost * 100 : null,
        rate: getHoldingRate(h) * 100,
      };
    })
    .concat((asset.fields?.cash || 0) > 0 ? [{
      ticker: 'CASH', name: 'מזומן', isCash: true, value: asset.fields.cash,
      pct: (total + asset.fields.cash) ? asset.fields.cash / (total + asset.fields.cash) * 100 : 0,
      cost: 0, gain: null, gainPct: null, rate: 0,
    }] : [])
    .sort((a, b) => b.value - a.value);
}

/** Unrealized gain and estimated capital-gains tax (25%) for a portfolio, using cost basis where entered. */
function portfolioTax(asset, taxRate = 0.25) {
  const rows = holdingsBreakdown(asset).filter(r => r.cost > 0);
  const gain = rows.reduce((s, r) => s + (r.value - r.cost), 0);
  const tax  = Math.max(0, gain) * taxRate;
  return { gain, tax, covered: rows.length, total: (asset.fields?.holdings || []).length };
}


/**
 * Forward-looking view of a portfolio: expected value after `years`, plus a likely range
 * (10th–90th percentile) from a lognormal model using each class's volatility and a uniform
 * 0.6 correlation between holdings. Monthly contributions are included in the expected value
 * and the range is scaled proportionally (an approximation, clearly labelled in the UI).
 */
function portfolioOutlook(asset, years) {
  const holdings = asset.fields?.holdings || [];
  const cash = asset.fields?.cash || 0;
  const total = getAssetCurrentValue(asset);
  const months = Math.round(years * 12);
  const expected = projectAsset(asset, Math.max(months, 1)).at(-1)?.value ?? total;
  if (!total) return { expected, low: expected, high: expected, vol: 0, rate: 0, byClass: [] };
  const items = holdings.map(h => ({ w: (h.totalValue || 0) / total, vol: (ASSET_CLASSES[holdingClass(h)]?.vol ?? 18) / 100, cls: holdingClass(h), v: h.totalValue || 0 }));
  if (cash > 0) items.push({ w: cash / total, vol: 0.01, cls: 'cash', v: cash });
  const rho = 0.6;
  let variance = 0;
  items.forEach((a, i) => items.forEach((b, j) => { variance += a.w * b.w * a.vol * b.vol * (i === j ? 1 : rho); }));
  const vol = Math.sqrt(variance);
  const rate = getPortfolioEffectiveReturn(asset) / 100;
  const z = 1.2816; // 10th / 90th percentile
  const mu = Math.log(1 + rate) - vol * vol / 2;
  const t = Math.max(years, 0.0001);
  const median = Math.exp(mu * t), mean = Math.pow(1 + rate, t);
  const lowF = Math.exp(mu * t - z * vol * Math.sqrt(t)) / mean;
  const highF = Math.exp(mu * t + z * vol * Math.sqrt(t)) / mean;
  const byClassMap = {};
  items.forEach(it => { byClassMap[it.cls] = (byClassMap[it.cls] || 0) + it.v; });
  const byClass = Object.entries(byClassMap).map(([cls, value]) => ({ cls, value, pct: value / total * 100 })).sort((a, b) => b.value - a.value);
  return { expected, low: expected * lowF, high: expected * highF, median: expected * median / mean, vol: vol * 100, rate: rate * 100, byClass };
}

/** Holding-level forward projection (no contributions) for `years`. */
function holdingOutlook(h, years) {
  const r = getHoldingRate(h);
  return (h.totalValue || 0) * Math.pow(1 + r, years);
}

const _exports = { projectStandard, projectPension, projectDeposit, projectAsset, totalMonthlyContribution, getHoldingRate, getAssetCurrentValue, computeTargetForecast, getPortfolioEffectiveReturn, computeRequiredMonthly,
  assetAnnualReturn, avgAnnualReturn, projectedTotal, assetFee, feeImpact, monthsToRetirement, investableAssets, fiAnalysis, pensionAnnuity, holdingsBreakdown, portfolioTax,
  ASSET_CLASSES, holdingClass, portfolioOutlook, holdingOutlook, salaryContribution };
if (typeof module !== 'undefined') module.exports = _exports;
export { projectStandard, projectPension, projectDeposit, projectAsset, totalMonthlyContribution, getHoldingRate, getAssetCurrentValue, computeTargetForecast, getPortfolioEffectiveReturn, computeRequiredMonthly,
  assetAnnualReturn, avgAnnualReturn, projectedTotal, assetFee, feeImpact, monthsToRetirement, investableAssets, fiAnalysis, pensionAnnuity, holdingsBreakdown, portfolioTax,
  ASSET_CLASSES, holdingClass, portfolioOutlook, holdingOutlook, salaryContribution };
