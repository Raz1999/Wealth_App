const { searchCatalog, quoteFromFeed, isSecurityNumber } = require('../js/market.js');
const { portfolioOutlook, holdingClass, getHoldingRate, salaryContribution } = require('../js/calculations.js');
const { benchmarkBalance, assetReview, trackRate, detectTrack } = require('../js/reviews.js');
const { generateInsights } = require('../js/insights.js');
const { defaultAssetName } = require('../js/assets.js');
const catalog = require('../data/securities.json').items;

describe('catalog search', () => {
  test('symbol exact match ranks first', () => {
    expect(searchCatalog(catalog, 'voo')[0].s).toBe('VOO');
  });
  test('Hebrew name search finds TASE stock', () => {
    expect(searchCatalog(catalog, 'טבע').some(i => i.s === 'TEVA.TA')).toBe(true);
  });
  test('name search (S&P) returns index funds', () => {
    const r = searchCatalog(catalog, 'S&P');
    expect(r.length).toBeGreaterThan(0);
    expect(r.every(i => i.c)).toBe(true);
  });
  test('empty query returns nothing', () => { expect(searchCatalog(catalog, '')).toEqual([]); });
  test('security number detection', () => {
    expect(isSecurityNumber('5100386')).toBe(true);
    expect(isSecurityNumber('VOO')).toBe(false);
  });
  test('catalog items are well-formed and unique', () => {
    const syms = catalog.map(i => i.s);
    expect(new Set(syms).size).toBe(syms.length);
    catalog.forEach(i => { expect(i.n).toBeTruthy(); expect(i.c).toBeTruthy(); });
  });
});

describe('price feed', () => {
  const feed = { updatedAt: '2026-01-01T00:00:00Z', fx: { USD: 3.6 }, quotes: {
    VOO: { price: 500, currency: 'USD', prevClose: 490, time: 1 },
    'TEVA.TA': { price: 6500, currency: 'ILA', time: 1 } } };
  test('USD quote converted to ₪', () => { expect(quoteFromFeed(feed, 'voo').priceILS).toBeCloseTo(1800); });
  test('agorot converted to ₪', () => { expect(quoteFromFeed(feed, 'TEVA.TA').priceILS).toBeCloseTo(65); });
  test('unknown symbol → null', () => { expect(quoteFromFeed(feed, 'XYZ')).toBeNull(); });
  test('no feed → null', () => { expect(quoteFromFeed(null, 'VOO')).toBeNull(); });
});

describe('forward-looking portfolio', () => {
  const asset = { type: 'portfolio', fields: { monthlyContribution: 0, holdings: [
    { ticker: 'VOO', totalValue: 60000, assetClass: 'us_index' },
    { ticker: 'BND', totalValue: 40000, assetClass: 'bonds' }] } };
  test('range brackets the expected value', () => {
    const o = portfolioOutlook(asset, 10);
    expect(o.low).toBeLessThan(o.expected);
    expect(o.high).toBeGreaterThan(o.expected);
    expect(o.expected).toBeGreaterThan(100000);
  });
  test('range widens with horizon', () => {
    const a = portfolioOutlook(asset, 5), b = portfolioOutlook(asset, 20);
    expect(b.high / b.low).toBeGreaterThan(a.high / a.low);
  });
  test('class breakdown sums to 100%', () => {
    const o = portfolioOutlook(asset, 1);
    expect(o.byClass.reduce((s, c) => s + c.pct, 0)).toBeCloseTo(100);
  });
  test('legacy projectionMode maps to classes', () => {
    expect(holdingClass({ projectionMode: 'market' })).toBe('us_index');
    expect(holdingClass({ projectionMode: 'ta125' })).toBe('il_index');
    expect(holdingClass({})).toBe('manual');
  });
  test('assetClass rate wins; manual uses manualReturn', () => {
    expect(getHoldingRate({ assetClass: 'bonds' })).toBeCloseTo(0.04);
    expect(getHoldingRate({ assetClass: 'manual', manualReturn: 5 })).toBeCloseTo(0.05);
  });
});

describe('pension review', () => {
  const settings = { currentAge: 45, retirementAge: 67, monthlyIncome: 20000 };
  const pension = (f) => ({ id: 'p', type: 'pension', fields: { salary: 20000, employeeContrib: 6, employerContrib: 6.5, severanceContrib: 6, managementFee: 0.22, depFee: 1, expectedReturn: 6, trackKey: 'age', ...f } });
  test('benchmark grows with age', () => {
    expect(benchmarkBalance(25, 20000)).toBe(0);
    expect(benchmarkBalance(45, 20000)).toBeGreaterThan(benchmarkBalance(35, 20000));
  });
  test('very low balance for age is critical', () => {
    const r = assetReview(pension({ currentValue: 50000 }), settings);
    expect(r.some(x => x.tone === 'critical')).toBe(true);
  });
  test('high fees are flagged', () => {
    const r = assetReview(pension({ currentValue: 900000, managementFee: 0.5, depFee: 3 }), settings);
    expect(r.some(x => x.tone !== 'good' && /דמי ניהול|fee/i.test(x.title))).toBe(true);
  });
  test('every finding has a why', () => {
    assetReview(pension({ currentValue: 300000 }), settings).forEach(x => expect(x.why).toBeTruthy());
  });
  test('track helpers', () => {
    expect(trackRate('bonds')).toBe(3.5);
    expect(trackRate('age', 30)).toBeGreaterThan(trackRate('age', 62));
    expect(detectTrack('מסלול מניות')).toBe('equity');
  });
  test('severance counts toward pension deposits', () => {
    expect(salaryContribution(pension({}))).toBeCloseTo(20000 * 0.185);
  });
});

test('every insight carries a "why" explanation', () => {
  const r = generateInsights({ assets: [{ id: 'c', type: 'checking', fields: { balance: 200000 } }], liabilities: [],
    settings: { monthlyIncome: 20000, monthlyExpenses: 19000, currentAge: 35, retirementAge: 67 } });
  expect(r.length).toBeGreaterThan(1);
  r.forEach(i => expect(i.why).toBeTruthy());
});

test('concentration ignores a broad index fund', () => {
  const assets = [{ id: 'p', type: 'portfolio', fields: { holdings: [
    { ticker: 'VOO', totalValue: 90000, assetClass: 'us_index' }, { ticker: 'X', totalValue: 10000, assetClass: 'stock' }] } }];
  const r = generateInsights({ assets, liabilities: [], settings: { monthlyIncome: 20000, monthlyExpenses: 10000, currentAge: 35 } });
  expect(r.some(i => i.id === 'conc-p')).toBe(false);
});

describe('default names', () => {
  test('first gets the type label, then numbered', () => {
    expect(defaultAssetName('קרן פנסיה', [])).toBe('קרן פנסיה');
    expect(defaultAssetName('קרן פנסיה', ['קרן פנסיה'])).toBe('קרן פנסיה 2');
    expect(defaultAssetName('קרן פנסיה', ['קרן פנסיה', 'קרן פנסיה 2'])).toBe('קרן פנסיה 3');
    expect(defaultAssetName('קרן פנסיה', ['הראל', 'קרן פנסיה 3'])).toBe('קרן פנסיה 4');
  });
});

describe('extended catalog search (Israeli ETFs)', () => {
  const all = [...catalog, ...require('../data/catalog-auto.json').items.map(i => ({ ...i, auto: true }))];
  const syms = q => searchCatalog(all, q, 10).map(i => i.s);
  test('manager + index number finds TA-125 funds', () => {
    const r = searchCatalog(all, 'קסם 125', 10);
    expect(r.length).toBeGreaterThan(0);
    r.forEach(i => expect(i.he).toContain('125'));
  });
  test('Hebrew quote marks are optional', () => { expect(syms('תא 125')).toEqual(syms('ת"א 125')); });
  test('numbers match whole words only', () => { expect(syms('קסם 125')).not.toContain('KSM-F125.TA'); });
  test('exact Yahoo symbol ranks first', () => { expect(syms('TCH-F2')[0]).toBe('TCH-F2.TA'); });
  test('English manager name works', () => { expect(syms('Harel 125').every(s => s.startsWith('HRL-'))).toBe(true); });
  test('curated list ranks before the auto list', () => { expect(syms('S&P 500')[0]).toBe('VOO'); });
  test('auto items are classified with known classes', () => {
    const { ASSET_CLASSES } = require('../js/calculations.js');
    require('../data/catalog-auto.json').items.forEach(i => expect(ASSET_CLASSES[i.c]).toBeTruthy());
  });
});
