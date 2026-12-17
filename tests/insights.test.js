const { generateInsights } = require('../js/insights.js');

const base = { monthlyIncome: 20000, monthlyExpenses: 15000, currentAge: 35, retirementAge: 67, inflationRate: 2, withdrawalRate: 4 };
const ids = list => list.map(i => i.id);

test('no assets → getting-started tip only', () => {
  const r = generateInsights({ assets: [], liabilities: [], settings: base });
  expect(ids(r)).toEqual(['start']);
});

test('low emergency fund is flagged as high priority', () => {
  const assets = [{ id: 'c', type: 'checking', fields: { balance: 10000 } }];
  const r = generateInsights({ assets, settings: base });
  const e = r.find(i => i.id === 'emergency-low');
  expect(e).toBeDefined();
  expect(e.severity).toBe('high');
});

test('expensive debt is flagged and sorted first', () => {
  const assets = [{ id: 'c', type: 'checking', fields: { balance: 100000 } }];
  const liabilities = [{ id: 'l', name: 'Card', type: 'creditCard', fields: { balance: 20000, interestRate: 14, monthlyPayment: 1000 } }];
  const r = generateInsights({ assets, liabilities, settings: base });
  expect(r[0].id).toBe('debt-high');
});

test('idle cash in checking is suggested for a money-market fund', () => {
  const assets = [{ id: 'c', type: 'checking', fields: { balance: 120000, interestRate: 0 } }];
  expect(ids(generateInsights({ assets, settings: base }))).toContain('idle-cash');
});

test('high pension fees are flagged', () => {
  const assets = [{ id: 'p', name: 'Pension', type: 'pension', fields: { currentValue: 300000, salary: 20000, employeeContrib: 6, employerContrib: 6.5, managementFee: 0.5, depFee: 3, expectedReturn: 6 } }];
  expect(ids(generateInsights({ assets, settings: base }))).toContain('fee-p');
});

test('pension under legal minimum is flagged', () => {
  const assets = [{ id: 'p', name: 'Pension', type: 'pension', fields: { currentValue: 1000, salary: 10000, employeeContrib: 5, employerContrib: 5, expectedReturn: 6 } }];
  expect(ids(generateInsights({ assets, settings: base }))).toContain('pension-min-p');
});

test('concentration in a single holding is flagged', () => {
  const assets = [{ id: 'pf', type: 'portfolio', fields: { holdings: [
    { ticker: 'AAA', name: 'A', totalValue: 80000 }, { ticker: 'BBB', name: 'B', totalValue: 20000 },
  ] } }];
  expect(ids(generateInsights({ assets, settings: base }))).toContain('conc-pf');
});

test('dismissed insights are hidden', () => {
  const assets = [{ id: 'c', type: 'checking', fields: { balance: 10000 } }];
  const r = generateInsights({ assets, settings: { ...base, dismissedInsights: ['emergency-low'] } });
  expect(ids(r)).not.toContain('emergency-low');
});

test('missing profile prompts to complete it', () => {
  const assets = [{ id: 'c', type: 'checking', fields: { balance: 10000 } }];
  expect(ids(generateInsights({ assets, settings: {} }))).toContain('profile');
});
