const { fiAnalysis, pensionAnnuity, feeImpact, holdingsBreakdown, portfolioTax, getAssetCurrentValue, projectAsset } = require('../js/calculations.js');

const settings = { currentAge: 40, retirementAge: 67, inflationRate: 0, withdrawalRate: 4, monthlyExpenses: 10000, annuityFactor: 200 };

test('FI number is annual spend / withdrawal rate', () => {
  const r = fiAnalysis([], settings);
  expect(r.fiNumber).toBe(3000000);
});

test('FI is reached immediately when investable assets exceed the FI number', () => {
  const assets = [{ type: 'custom', fields: { currentValue: 3500000, expectedReturn: 0 } }];
  const r = fiAnalysis(assets, settings);
  expect(r.yearsToFi).toBe(0);
  expect(r.ageAtFi).toBe(40);
});

test('FI excludes pension from investable assets', () => {
  const assets = [{ type: 'pension', fields: { currentValue: 5000000, expectedReturn: 0 } }];
  expect(fiAnalysis(assets, settings).currentInvestable).toBe(0);
});

test('pension annuity = balance at retirement / factor', () => {
  const assets = [{ type: 'pension', fields: { currentValue: 2000000, expectedReturn: 0, managementFee: 0 } }];
  const p = pensionAnnuity(assets, settings);
  expect(p.balanceAtRetirement).toBe(2000000);
  expect(p.nominal).toBe(10000);
});

test('feeImpact is positive when there is a fee and zero without', () => {
  const a = { type: 'gemel', fields: { currentValue: 100000, expectedReturn: 7, managementFee: 1 } };
  expect(feeImpact(a, 240)).toBeGreaterThan(20000);
  expect(feeImpact({ ...a, fields: { ...a.fields, managementFee: 0 } }, 240)).toBe(0);
});

describe('portfolio breakdown', () => {
  const asset = { type: 'portfolio', fields: { cash: 1000, holdings: [
    { ticker: 'AAA', totalValue: 6000, costBasis: 5000, projectionMode: 'manual', manualReturn: 5 },
    { ticker: 'BBB', totalValue: 3000, projectionMode: 'market' },
  ] } };

  test('current value includes cash', () => {
    expect(getAssetCurrentValue(asset)).toBe(10000);
  });

  test('breakdown sums to 100% including cash', () => {
    const rows = holdingsBreakdown(asset);
    expect(rows.map(r => r.ticker)).toEqual(['AAA', 'BBB', 'CASH']);
    expect(rows.reduce((s, r) => s + r.pct, 0)).toBeCloseTo(100);
    expect(rows[0].gain).toBe(1000);
  });

  test('tax uses only holdings with cost basis', () => {
    const t = portfolioTax(asset);
    expect(t.gain).toBe(1000);
    expect(t.tax).toBe(250);
    expect(t.covered).toBe(1);
  });

  test('projection starts at current value including cash', () => {
    expect(projectAsset(asset, 12)[0].value).toBe(10000);
  });
});
