import { analyzeAoiSetup } from '../src/domain/aoiEngine.ts';
import { getInstrument, INSTRUMENTS } from '../src/domain/instruments.ts';
import type {
  AoiAnalysisResult,
  Candle,
  FeedStatus,
  MarketOhlcvResponse,
  MarketQuote,
  Timeframe,
} from '../src/domain/types.ts';

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const quoteCache = new Map<string, CacheEntry<MarketQuote>>();
const ohlcvCache = new Map<string, CacheEntry<MarketOhlcvResponse>>();
const aoiCache = new Map<string, CacheEntry<AoiAnalysisResult>>();

const QUOTE_TTL_MS = 3_000;
const YAHOO_QUOTE_TTL_MS = 12_000;
const OHLCV_TTL_MS = 10_000;
const YAHOO_OHLCV_TTL_MS = 45_000;
const AOI_TTL_MS = 90_000;
const BINANCE_MARKET_URL = 'https://data-api.binance.vision/api/v3';
const TIMEFRAMES: Timeframe[] = ['30M', '1H', '4H', '1D', '1W'];

function aggregate1hTo4h(candles1h: Candle[]): Candle[] {
  if (candles1h.length === 0) return [];
  const buckets = new Map<number, Candle>();
  for (const c of candles1h) {
    const bucketTime = Math.floor(c.time / 14400) * 14400;
    const existing = buckets.get(bucketTime);
    if (!existing) {
      buckets.set(bucketTime, {
        time: bucketTime,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
      });
    } else {
      existing.high = Math.max(existing.high, c.high);
      existing.low = Math.min(existing.low, c.low);
      existing.close = c.close;
      existing.volume += c.volume;
    }
  }
  return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
}

async function fetchBinanceOhlcv(providerSymbol: string, timeframe: Timeframe): Promise<Candle[]> {
  const intervalMap: Record<Timeframe, string> = {
    '30M': '30m',
    '1H': '1h',
    '4H': '4h',
    '1D': '1d',
    '1W': '1w',
  };
  const limit = timeframe === '1W' ? 200 : 300;
  const url = `${BINANCE_MARKET_URL}/klines?symbol=${encodeURIComponent(
    providerSymbol,
  )}&interval=${intervalMap[timeframe]}&limit=${limit}`;

  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) {
    throw new Error(`Binance API HTTP ${res.status}`);
  }
  const rows = (await res.json()) as unknown[];
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('Binance returned empty klines array');
  }

  const candles = rows
    .filter(Array.isArray)
    .map((r) => {
      const arr = r as [number, string, string, string, string, string];
      return {
        time: Math.floor(Number(arr[0]) / 1000),
        open: Number(arr[1]),
        high: Number(arr[2]),
        low: Number(arr[3]),
        close: Number(arr[4]),
        volume: Number(arr[5]),
      };
    })
    .filter(
      (c) =>
        Number.isFinite(c.time) &&
        Number.isFinite(c.open) &&
        Number.isFinite(c.high) &&
        Number.isFinite(c.low) &&
        Number.isFinite(c.close) &&
        Number.isFinite(c.volume),
    );
  if (candles.length === 0) throw new Error('Binance returned no valid candles');
  return candles;
}

async function fetchYahooOhlcv(providerSymbol: string, timeframe: Timeframe): Promise<Candle[]> {
  const configMap: Record<Timeframe, { interval: string; range: string }> = {
    '30M': { interval: '30m', range: '1mo' },
    '1H': { interval: '1h', range: '3mo' },
    '4H': { interval: '1h', range: '6mo' },
    '1D': { interval: '1d', range: '2y' },
    '1W': { interval: '1wk', range: '5y' },
  };
  const cfg = configMap[timeframe];
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    providerSymbol,
  )}?interval=${cfg.interval}&range=${cfg.range}`;

  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) {
    throw new Error(`Yahoo Finance HTTP ${res.status}`);
  }
  const json = (await res.json()) as {
    chart?: {
      result?: Array<{
        timestamp?: number[];
        indicators?: {
          quote?: Array<{
            open?: Array<number | null>;
            high?: Array<number | null>;
            low?: Array<number | null>;
            close?: Array<number | null>;
            volume?: Array<number | null>;
          }>;
        };
      }>;
      error?: { description?: string };
    };
  };

  const result = json?.chart?.result?.[0];
  if (!result || !result.timestamp || !result.indicators?.quote?.[0]) {
    throw new Error(json?.chart?.error?.description ?? 'Yahoo Finance returned no chart result');
  }

  const ts = result.timestamp;
  const q = result.indicators.quote[0];
  const rawCandles: Candle[] = [];

  for (let i = 0; i < ts.length; i++) {
    const o = q.open?.[i];
    const h = q.high?.[i];
    const l = q.low?.[i];
    const c = q.close?.[i];
    const v = q.volume?.[i] ?? 0;
    if (
      typeof o === 'number' &&
      typeof h === 'number' &&
      typeof l === 'number' &&
      typeof c === 'number' &&
      Number.isFinite(o) &&
      Number.isFinite(h) &&
      Number.isFinite(l) &&
      Number.isFinite(c)
    ) {
      rawCandles.push({
        time: ts[i],
        open: o,
        high: h,
        low: l,
        close: c,
        volume: typeof v === 'number' && Number.isFinite(v) ? v : 0,
      });
    }
  }

  if (rawCandles.length === 0) {
    throw new Error('No valid OHLCV bars in Yahoo Finance response');
  }

  return timeframe === '4H' ? aggregate1hTo4h(rawCandles) : rawCandles;
}

async function getMarketOhlcv(symbol: string, timeframe: Timeframe): Promise<MarketOhlcvResponse> {
  const inst = getInstrument(symbol);
  if (!inst) {
    return {
      symbol,
      timeframe,
      candles: [],
      status: 'unavailable',
      provider: 'None',
      error: `Unsupported instrument symbol: ${symbol}`,
      fetchedAt: new Date().toISOString(),
    };
  }

  const cacheKey = `${inst.symbol}:${timeframe}`;
  const cached = ohlcvCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  try {
    const candles =
      inst.provider === 'binance'
        ? await fetchBinanceOhlcv(inst.providerSymbol, timeframe)
        : await fetchYahooOhlcv(inst.providerSymbol, timeframe);

    const status: FeedStatus = inst.provider === 'binance' ? 'live' : 'delayed';
    const providerLabel =
      inst.provider === 'binance'
        ? 'Binance Spot'
        : inst.proxyNote
          ? `Yahoo Finance · ${inst.proxyNote}`
          : 'Yahoo Finance';

    const payload: MarketOhlcvResponse = {
      symbol: inst.symbol,
      timeframe,
      candles,
      status,
      provider: providerLabel,
      delayNote:
        status === 'live'
          ? 'Live spot data'
          : inst.proxyNote
            ? `${inst.proxyNote} · Delayed feed`
            : 'Delayed market feed',
      fetchedAt: new Date().toISOString(),
    };
    const ttl = inst.provider === 'binance' ? OHLCV_TTL_MS : YAHOO_OHLCV_TTL_MS;
    ohlcvCache.set(cacheKey, { expiresAt: Date.now() + ttl, value: payload });
    return payload;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Market data provider error';
    return {
      symbol: inst.symbol,
      timeframe,
      candles: [],
      status: 'unavailable',
      provider: inst.provider === 'binance' ? 'Binance Spot' : 'Yahoo Finance',
      error: `Data unavailable: ${message}`,
      fetchedAt: new Date().toISOString(),
    };
  }
}

async function getMarketQuote(symbol: string): Promise<MarketQuote> {
  const inst = getInstrument(symbol);
  if (!inst) {
    return {
      symbol,
      price: null,
      prevClose: null,
      change: null,
      changePercent: null,
      dayHigh: null,
      dayLow: null,
      status: 'unavailable',
      provider: 'None',
      error: `Unsupported instrument: ${symbol}`,
      fetchedAt: new Date().toISOString(),
    };
  }

  const cached = quoteCache.get(inst.symbol);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  try {
    if (inst.provider === 'binance') {
      const url = `${BINANCE_MARKET_URL}/ticker/24hr?symbol=${encodeURIComponent(
        inst.providerSymbol,
      )}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
      if (!res.ok) throw new Error(`Binance HTTP ${res.status}`);
      const j = (await res.json()) as {
        lastPrice?: string;
        prevClosePrice?: string;
        priceChange?: string;
        priceChangePercent?: string;
        highPrice?: string;
        lowPrice?: string;
      };
      const price = Number(j.lastPrice);
      const prevClose = Number(j.prevClosePrice);
      if (!Number.isFinite(price)) throw new Error('Invalid Binance ticker price');
      const quote: MarketQuote = {
        symbol: inst.symbol,
        price,
        prevClose: Number.isFinite(prevClose) ? prevClose : null,
        change: Number.isFinite(Number(j.priceChange)) ? Number(j.priceChange) : null,
        changePercent: Number.isFinite(Number(j.priceChangePercent))
          ? Number(j.priceChangePercent)
          : null,
        dayHigh: Number.isFinite(Number(j.highPrice)) ? Number(j.highPrice) : null,
        dayLow: Number.isFinite(Number(j.lowPrice)) ? Number(j.lowPrice) : null,
        status: 'live',
        provider: 'Binance Spot',
        delayNote: 'Live spot ticker',
        fetchedAt: new Date().toISOString(),
      };
      quoteCache.set(inst.symbol, { expiresAt: Date.now() + QUOTE_TTL_MS, value: quote });
      return quote;
    } else {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
        inst.providerSymbol,
      )}?interval=1d&range=2d`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(`Yahoo HTTP ${res.status}`);
      const json = (await res.json()) as {
        chart?: {
          result?: Array<{
            meta?: {
              regularMarketPrice?: number;
              chartPreviousClose?: number;
              previousClose?: number;
              regularMarketChange?: number;
              regularMarketChangePercent?: number;
              fulldayChange?: number;
              fulldayChangePercent?: number;
              regularMarketTime?: number;
              regularMarketDayHigh?: number;
              regularMarketDayLow?: number;
            };
            indicators?: {
              quote?: Array<{
                close?: Array<number | null>;
              }>;
            };
          }>;
        };
      };
      const result = json?.chart?.result?.[0];
      const meta = result?.meta;
      const price = meta?.regularMarketPrice;
      if (typeof price !== 'number' || !Number.isFinite(price)) {
        throw new Error('Missing market price in Yahoo response');
      }

      const closes = (result?.indicators?.quote?.[0]?.close ?? []).filter(
        (v): v is number => typeof v === 'number' && Number.isFinite(v),
      );
      const priorBarClose = closes.length >= 2 ? closes[closes.length - 2] : null;
      const prevClose = meta?.previousClose ?? priorBarClose ?? meta?.chartPreviousClose ?? null;

      const metaChange = meta?.regularMarketChange ?? meta?.fulldayChange;
      const metaChangePct = meta?.regularMarketChangePercent ?? meta?.fulldayChangePercent;

      const change =
        typeof metaChange === 'number' && Number.isFinite(metaChange)
          ? metaChange
          : prevClose !== null
            ? price - prevClose
            : null;
      const changePercent =
        typeof metaChangePct === 'number' && Number.isFinite(metaChangePct)
          ? metaChangePct
          : prevClose !== null && prevClose !== 0 && change !== null
            ? (change / prevClose) * 100
            : null;

      const marketTimeStr = meta?.regularMarketTime
        ? new Date(meta.regularMarketTime * 1000).toISOString().slice(11, 16) + ' UTC'
        : null;

      const quote: MarketQuote = {
        symbol: inst.symbol,
        price,
        prevClose,
        change,
        changePercent,
        dayHigh: meta?.regularMarketDayHigh ?? null,
        dayLow: meta?.regularMarketDayLow ?? null,
        status: 'delayed',
        provider: inst.proxyNote ? `Yahoo Finance · ${inst.proxyNote}` : 'Yahoo Finance',
        delayNote: inst.proxyNote
          ? `${inst.proxyNote} · Delayed${marketTimeStr ? ` (${marketTimeStr})` : ''}`
          : `Delayed${marketTimeStr ? ` · ${marketTimeStr}` : ''}`,
        fetchedAt: new Date().toISOString(),
      };
      quoteCache.set(inst.symbol, { expiresAt: Date.now() + YAHOO_QUOTE_TTL_MS, value: quote });
      return quote;
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Quote fetch failed';
    return {
      symbol: inst.symbol,
      price: null,
      prevClose: null,
      change: null,
      changePercent: null,
      dayHigh: null,
      dayLow: null,
      status: 'unavailable',
      provider: inst.provider === 'binance' ? 'Binance Spot' : 'Yahoo Finance',
      error: message,
      fetchedAt: new Date().toISOString(),
    };
  }
}

async function evaluateAoiForSymbol(symbol: string): Promise<AoiAnalysisResult> {
  const upper = symbol.toUpperCase();
  const cached = aoiCache.get(upper);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const [w, d, h4, m30] = await Promise.all([
    getMarketOhlcv(upper, '1W'),
    getMarketOhlcv(upper, '1D'),
    getMarketOhlcv(upper, '4H'),
    getMarketOhlcv(upper, '30M'),
  ]);

  const anyUnavailable =
    w.status === 'unavailable' &&
    d.status === 'unavailable' &&
    h4.status === 'unavailable' &&
    m30.status === 'unavailable';

  const status: FeedStatus = anyUnavailable
    ? 'unavailable'
    : d.status === 'live' && h4.status === 'live'
      ? 'live'
      : 'delayed';

  const result = analyzeAoiSetup({
    symbol: upper,
    weekly: w.candles,
    daily: d.candles,
    fourHour: h4.candles,
    thirtyMin: m30.candles,
    dataStatus: status,
    unavailableReason: anyUnavailable ? d.error ?? w.error ?? 'Market data unavailable' : undefined,
  });

  aoiCache.set(upper, { expiresAt: Date.now() + AOI_TTL_MS, value: result });
  return result;
}

async function runPool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await fn(items[idx]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return results;
}

function requestedSymbols(params: URLSearchParams): string[] {
  const symbols = (params.get('symbols') ?? '').split(',').map((symbol) => symbol.trim().toUpperCase());
  return [...new Set(symbols)].filter((symbol) => Boolean(getInstrument(symbol)));
}

export async function handleMarketRequest({ pathname, searchParams }: URL): Promise<Response> {
  const symbol = (searchParams.get('symbol') ?? 'EURUSD').toUpperCase();

  switch (pathname.replace(/\/$/, '')) {
    case '/api/market/quotes': {
      const requested = requestedSymbols(searchParams);
      const list = requested.length > 0
        ? requested.slice(0, 50)
        : ['EURUSD', 'GBPUSD', 'USDJPY', 'XAUUSD', 'BTCUSD', 'ETHUSD', 'SPX500', 'NAS100', 'USOIL'];
      const quotes = await runPool(list, 10, getMarketQuote);
      return Response.json({ quotes, fetchedAt: new Date().toISOString() });
    }
    case '/api/market/ohlcv': {
      const rawTimeframe = (searchParams.get('timeframe') ?? '4H').toUpperCase();
      const timeframe = TIMEFRAMES.find((candidate) => candidate === rawTimeframe) ?? '4H';
      return Response.json(await getMarketOhlcv(symbol, timeframe));
    }
    case '/api/market/aoi-analysis':
      if (!getInstrument(symbol)) {
        return Response.json({ error: `Unsupported symbol: ${symbol}` }, { status: 400 });
      }
      return Response.json(await evaluateAoiForSymbol(symbol));
    case '/api/market/aoi-scan': {
      const requested = requestedSymbols(searchParams);
      const list = requested.length > 0
        ? requested.slice(0, 20)
        : INSTRUMENTS.slice(0, 12).map((instrument) => instrument.symbol);
      const results = await runPool(list, 4, evaluateAoiForSymbol);
      return Response.json({ results, scannedCount: results.length, evaluatedAt: new Date().toISOString() });
    }
    default:
      return Response.json({ error: 'Market endpoint not found' }, { status: 404 });
  }
}
