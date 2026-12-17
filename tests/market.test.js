const { tickerForYahoo, parseYahooResponse } = require('../js/market.js');

describe('tickerForYahoo', () => {
  test('US ticker passes through unchanged', () => {
    expect(tickerForYahoo('AAPL')).toBe('AAPL');
  });

  test('Israeli fund code (7 digits) gets .TA suffix', () => {
    expect(tickerForYahoo('5100386')).toBe('5100386.TA');
  });

  test('6-digit code also gets .TA suffix', () => {
    expect(tickerForYahoo('123456')).toBe('123456.TA');
  });

  test('ticker that already has .TA is not doubled', () => {
    expect(tickerForYahoo('5100386.TA')).toBe('5100386.TA');
  });

  test('null/empty returns as-is', () => {
    expect(tickerForYahoo('')).toBe('');
    expect(tickerForYahoo(null)).toBe(null);
  });
});

describe('parseYahooResponse', () => {
  test('extracts regularMarketPrice from chart response', () => {
    const mock = { chart: { result: [{ meta: { regularMarketPrice: 182.5 } }], error: null } };
    expect(parseYahooResponse(mock)).toBe(182.5);
  });

  test('returns null on error response with null result', () => {
    const mock = { chart: { result: null, error: { code: 'Not Found' } } };
    expect(parseYahooResponse(mock)).toBeNull();
  });

  test('returns null on empty result array', () => {
    const mock = { chart: { result: [], error: null } };
    expect(parseYahooResponse(mock)).toBeNull();
  });

  test('returns null on null input', () => {
    expect(parseYahooResponse(null)).toBeNull();
  });
});

const { parseYahooQuote, toILS, dayChangePct } = require('../js/market.js');

describe('parseYahooQuote', () => {
  test('reads price, currency, previous close and name', () => {
    const q = parseYahooQuote({ chart: { result: [{ meta: { regularMarketPrice: 1500, currency: 'ILA', chartPreviousClose: 1450, longName: 'Teva', regularMarketTime: 1700000000 } }] } });
    expect(q).toMatchObject({ price: 1500, currency: 'ILA', previousClose: 1450, name: 'Teva', time: 1700000000000 });
  });
  test('returns null without a numeric price', () => {
    expect(parseYahooQuote({ chart: { result: [{ meta: {} }] } })).toBeNull();
  });
});

describe('toILS', () => {
  test('TASE agorot are divided by 100', () => { expect(toILS(1500, 'ILA')).toBe(15); });
  test('shekel prices pass through', () => { expect(toILS(15, 'ILS')).toBe(15); });
  test('USD converted with fx rate', () => { expect(toILS(100, 'USD', { USD: 3.7 })).toBeCloseTo(370); });
  test('pence converted via GBP', () => { expect(toILS(200, 'GBp', { GBP: 4.5 })).toBeCloseTo(9); });
  test('unknown fx returns null', () => { expect(toILS(100, 'JPY', {})).toBeNull(); });
});

test('dayChangePct', () => {
  expect(dayChangePct({ price: 110, previousClose: 100 })).toBeCloseTo(10);
  expect(dayChangePct({ price: 110, previousClose: null })).toBeNull();
});

test('tickerForYahoo upper-cases and keeps FX symbols', () => {
  expect(tickerForYahoo('voo')).toBe('VOO');
  expect(tickerForYahoo('USDILS=X')).toBe('USDILS=X');
});
