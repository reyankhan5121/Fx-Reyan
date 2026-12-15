import assert from 'node:assert/strict';
import test from 'node:test';
import market from '../netlify/functions/market.mts';

const origin = 'https://example.test';

test('serves live Binance candles and quotes from the public market-data endpoint', async (context) => {
  context.mock.method(globalThis, 'fetch', async (input: string) => {
    const url = new URL(input);
    assert.equal(url.origin, 'https://data-api.binance.vision');
    assert.equal(url.searchParams.get('symbol'), 'BTCUSDT');
    if (url.pathname === '/api/v3/klines') {
      assert.equal(url.searchParams.get('interval'), '4h');
      return Response.json([[1_728_000_000_000, '100', '110', '96', '105', '28']]);
    }
    assert.equal(url.pathname, '/api/v3/ticker/24hr');
    return Response.json({ lastPrice: '105', prevClosePrice: '100', priceChange: '5', priceChangePercent: '5', highPrice: '110', lowPrice: '96' });
  });

  const chart = await market(new Request(`${origin}/api/market/ohlcv?symbol=btcusd&timeframe=4h`));
  const payload = await chart.json();
  assert.equal(chart.status, 200);
  assert.equal(payload.status, 'live');
  assert.equal(payload.timeframe, '4H');
  assert.deepEqual(payload.candles, [{ time: 1_728_000_000, open: 100, high: 110, low: 96, close: 105, volume: 28 }]);

  const quoteResponse = await market(new Request(`${origin}/api/market/quotes?symbols=BTCUSD`));
  const { quotes } = await quoteResponse.json();
  assert.equal(quotes[0].status, 'live');
  assert.equal(quotes[0].price, 105);
});

test('aggregates Yahoo hourly bars and labels the result delayed', async (context) => {
  const start = 1_728_000_000;
  context.mock.method(globalThis, 'fetch', async (input: string) => {
    const url = new URL(input);
    assert.equal(url.origin, 'https://query1.finance.yahoo.com');
    assert.equal(decodeURIComponent(url.pathname), '/v8/finance/chart/EURUSD=X');
    assert.equal(url.searchParams.get('interval'), '1h');
    return Response.json({
      chart: {
        result: [{
          timestamp: [start, start + 3_600, start + 14_400],
          indicators: { quote: [{ open: [1, 2, 3], high: [3, 4, 5], low: [1, 1, 2], close: [2, 3, 4], volume: [5, 7, 3] }] },
        }],
      },
    });
  });

  const response = await market(new Request(`${origin}/api/market/ohlcv?symbol=EURUSD&timeframe=4H`));
  const payload = await response.json();
  assert.equal(payload.status, 'delayed');
  assert.deepEqual(payload.candles, [
    { time: start, open: 1, high: 4, low: 1, close: 3, volume: 12 },
    { time: start + 14_400, open: 3, high: 5, low: 2, close: 4, volume: 3 },
  ]);
});

test('reports upstream errors and invalid candle responses as unavailable', async (context) => {
  const upstream = context.mock.method(globalThis, 'fetch', async () => Response.json([null, ['bad']]));
  const invalid = await market(new Request(`${origin}/api/market/ohlcv?symbol=ETHUSD&timeframe=1D`));
  const invalidPayload = await invalid.json();
  assert.equal(invalidPayload.status, 'unavailable');
  assert.deepEqual(invalidPayload.candles, []);

  upstream.mock.mockImplementation(async () => new Response(null, { status: 429 }));
  const limited = await market(new Request(`${origin}/api/market/ohlcv?symbol=ETHUSD&timeframe=1D`));
  const limitedPayload = await limited.json();
  assert.equal(limitedPayload.status, 'unavailable');
  assert.match(limitedPayload.error, /429/);
});
