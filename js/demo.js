/** Sample household so a new user can explore every screen. Not real data. */
export function buildDemoData(existingSettings = {}) {
  const now = new Date();
  const iso = (d) => d.toISOString();
  const daysAgo = (n) => iso(new Date(now.getTime() - n * 86400000));
  const monthsFromNow = (n) => { const d = new Date(now); d.setMonth(d.getMonth() + n); return d.toISOString().slice(0, 10); };
  const id = (s) => 'demo-' + s;

  const hist = (base, growth, n = 10) => Array.from({ length: n }, (_, i) => {
    const d = new Date(now); d.setMonth(d.getMonth() - (n - 1 - i));
    return { date: d.toISOString().slice(0, 10), value: Math.round(base * Math.pow(1 + growth, i) * (1 + (Math.sin(i * 1.7) * 0.012))) };
  });

  const assets = [
    { id: id('pension'), type: 'pension', name: 'פנסיה — הראל', icon: '🏛️', color: '#257de0', createdAt: daysAgo(300), updatedAt: daysAgo(20),
      fields: { company: 'הראל', track: 'מסלול לפי גיל', trackKey: 'age', currentValue: 412000, salary: 22000, employeeContrib: 6, employerContrib: 6.5, severanceContrib: 6, managementFee: 0.3, depFee: 2, expectedReturn: 6 },
      valueHistory: hist(370000, 0.011) },
    { id: id('hish'), type: 'hashtalamut', name: 'השתלמות — אלטשולר', icon: '🎓', color: '#00b894', createdAt: daysAgo(300), updatedAt: daysAgo(20),
      fields: { company: 'אלטשולר שחם', track: 'מניות', trackKey: 'equity', currentValue: 168000, salary: 15712, employeeContrib: 2.5, employerContrib: 7.5, managementFee: 0.7, liquidityDate: monthsFromNow(14), expectedReturn: 7.5 },
      valueHistory: hist(150000, 0.012) },
    { id: id('ibkr'), type: 'portfolio', name: 'תיק השקעות', icon: '📈', color: '#f47230', createdAt: daysAgo(300), updatedAt: daysAgo(3),
      fields: { broker: 'IBKR', managementFee: 0.1, monthlyContribution: 2500, cash: 4200, holdings: [
        { ticker: 'VOO', name: 'Vanguard S&P 500 ETF', quantity: 95, costBasis: 152000, totalValue: 189000, assetClass: 'us_index', currency: 'USD' },
        { ticker: 'VXUS', name: 'Vanguard Total Intl Stock', quantity: 160, costBasis: 33000, totalValue: 38500, assetClass: 'global_index', currency: 'USD' },
        { ticker: 'TEVA.TA', name: 'טבע', quantity: 300, costBasis: 18000, totalValue: 21600, assetClass: 'stock', currency: 'ILA' },
        { ticker: '1159250.TA', name: 'קסם ת"א 125', quantity: 900, costBasis: 22000, totalValue: 26900, assetClass: 'il_index', currency: 'ILA' },
        { ticker: 'BTC-USD', name: 'Bitcoin', quantity: 0.05, costBasis: 9000, totalValue: 17800, assetClass: 'crypto', cg: 'bitcoin', currency: 'USD' },
      ] },
      valueHistory: hist(255000, 0.014) },
    { id: id('gemel'), type: 'gemel', name: 'גמל להשקעה — מיטב', icon: '💰', color: '#f2a600', createdAt: daysAgo(200), updatedAt: daysAgo(30),
      fields: { company: 'מיטב', track: 'S&P 500', trackKey: 'sp500', currentValue: 64000, monthlyContribution: 1000, expectedReturn: 8, managementFee: 0.65 },
      valueHistory: hist(56000, 0.012) },
    { id: id('kesafi'), type: 'kesafi', name: 'קרן כספית', icon: '🏦', color: '#ee7fac', createdAt: daysAgo(200), updatedAt: daysAgo(12),
      fields: { fundName: 'קרן כספית שקלית', currentValue: 38000, monthlyContribution: 0, expectedReturn: 4.2, managementFee: 0.25 } },
    { id: id('checking'), type: 'checking', name: 'עו"ש — לאומי', icon: '💳', color: '#008a17', createdAt: daysAgo(300), updatedAt: daysAgo(2),
      fields: { bank: 'לאומי', balance: 52000, interestRate: 0 } },
    { id: id('deposit'), type: 'deposit', name: 'פיקדון שנתי', icon: '🏧', color: '#6a4ce2', createdAt: daysAgo(330), updatedAt: daysAgo(60),
      fields: { bank: 'דיסקונט', principal: 50000, interestRate: 4.1, interestType: 'simple', maturityDate: monthsFromNow(1), autoRenew: 'false' } },
  ];

  const liabilities = [
    { id: id('mortgage'), type: 'mortgage', name: 'משכנתא — פריים', icon: '🏠', color: '#dc3c3d', createdAt: daysAgo(300), updatedAt: daysAgo(40),
      fields: { lender: 'מזרחי טפחות', balance: 520000, interestRate: 5.25, monthlyPayment: 3900, cpiLinked: false } },
    { id: id('car'), type: 'car', name: 'הלוואת רכב', icon: '🚗', color: '#dc3c3d', createdAt: daysAgo(200), updatedAt: daysAgo(40),
      fields: { lender: 'כאל', balance: 46000, interestRate: 8.9, endDate: monthsFromNow(30), cpiLinked: false } },
  ];

  const history = Array.from({ length: 10 }, (_, i) => {
    const d = new Date(now); d.setMonth(d.getMonth() - (10 - i));
    return { month: d.toISOString().slice(0, 7), value: Math.round(445000 * Math.pow(1.013, i)) };
  });

  const settings = {
    ...existingSettings,
    currentAge: 38, retirementAge: 67, monthlyIncome: 26000, monthlyExpenses: 19500, inflationRate: 3,
    withdrawalRate: 4, annuityFactor: 200, retirementExpenses: 15000,
    targetAllocation: { pension: 35, portfolio: 30, hashtalamut: 15, gemel: 10, kesafi: 5, checking: 5 },
    dismissedInsights: [],
  };

  return { assets, liabilities, history, settings };
}
