const { annuityPayment, amortize, liabilityPayment, extraPaymentImpact, projectLiability, totalLiabilities } = require('../js/liabilities.js');

test('annuityPayment matches the Spitzer formula', () => {
  // ₪100,000 over 12 months at 12%/yr → ≈ ₪8,884.88
  expect(annuityPayment(100000, 0.12, 12)).toBeCloseTo(8884.88, 1);
});

test('annuityPayment with zero interest is a straight split', () => {
  expect(annuityPayment(12000, 0, 12)).toBe(1000);
});

test('amortize pays the loan off in the expected number of months', () => {
  const pay = annuityPayment(100000, 0.06, 60);
  const r = amortize({ balance: 100000, annualRate: 0.06, payment: pay });
  expect(r.payoffMonth).toBe(60);
  expect(r.totalInterest).toBeGreaterThan(15000);
  expect(r.totalInterest).toBeLessThan(16500);
});

test('amortize reports no payoff when payment does not cover interest', () => {
  const r = amortize({ balance: 100000, annualRate: 0.12, payment: 500, maxMonths: 120 });
  expect(r.payoffMonth).toBeNull();
});

test('liabilityPayment derives payment from end date when missing', () => {
  const end = new Date(); end.setMonth(end.getMonth() + 24);
  const l = { fields: { balance: 24000, interestRate: 0, endDate: end.toISOString().slice(0, 10) } };
  expect(liabilityPayment(l)).toBeCloseTo(1000, 0);
});

test('extra payments save interest and months', () => {
  const l = { fields: { balance: 200000, interestRate: 6, monthlyPayment: 2500 } };
  const r = extraPaymentImpact(l, 500);
  expect(r.interestSaved).toBeGreaterThan(0);
  expect(r.monthsSaved).toBeGreaterThan(0);
});

test('CPI-linked loans grow faster than unlinked', () => {
  const base = { fields: { balance: 300000, interestRate: 3, monthlyPayment: 1800 } };
  const linked = { fields: { ...base.fields, cpiLinked: true } };
  const a = projectLiability(base, 120, 3).at(-1).value;
  const b = projectLiability(linked, 120, 3).at(-1).value;
  expect(b).toBeGreaterThan(a);
});

test('totalLiabilities sums balances', () => {
  expect(totalLiabilities([{ fields: { balance: 100 } }, { fields: { balance: 50 } }, { fields: {} }])).toBe(150);
});
