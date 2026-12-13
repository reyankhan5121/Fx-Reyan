import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { analyzeAoiSetup } from './src/domain/aoiEngine.ts';
import { getInstrument, INSTRUMENTS } from './src/domain/instruments.ts';
import type {
  AoiAnalysisResult,
  Candle,
  FeedStatus,
  MarketOhlcvResponse,
  MarketQuote,
  Timeframe,
} from './src/domain/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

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
  const url = `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(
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

  return rows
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
        Number.isFinite(c.close),
    );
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
          ? 'Real-time spot stream'
          : inst.proxyNote
            ? `${inst.proxyNote} · Delayed feed`
            : 'Delayed market feed (~15m)',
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
      const url = `https://api.binance.com/api/v3/ticker/24hr?symbol=${encodeURIComponent(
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
          : `Delayed (~15m)${marketTimeStr ? ` · ${marketTimeStr}` : ''}`,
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'FX REYAN Terminal', timestamp: new Date().toISOString() });
  });

  app.get('/api/market/quotes', async (req, res) => {
    const raw = typeof req.query.symbols === 'string' ? req.query.symbols : '';
    const requested = raw
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter((s) => Boolean(getInstrument(s)));

    const list =
      requested.length > 0
        ? requested.slice(0, 50)
        : ['EURUSD', 'GBPUSD', 'USDJPY', 'XAUUSD', 'BTCUSD', 'ETHUSD', 'SPX500', 'NAS100', 'USOIL'];

    const quotes = await runPool(list, 10, getMarketQuote);
    res.json({ quotes, fetchedAt: new Date().toISOString() });
  });

  app.get('/api/market/ohlcv', async (req, res) => {
    const symbol = (typeof req.query.symbol === 'string' ? req.query.symbol : 'EURUSD').toUpperCase();
    const rawTf = (typeof req.query.timeframe === 'string' ? req.query.timeframe : '4H').toUpperCase();
    const validTf: Timeframe[] = ['30M', '1H', '4H', '1D', '1W'];
    const timeframe: Timeframe = validTf.includes(rawTf as Timeframe) ? (rawTf as Timeframe) : '4H';

    const payload = await getMarketOhlcv(symbol, timeframe);
    res.json(payload);
  });

  app.get('/api/market/aoi-analysis', async (req, res) => {
    const symbol = (typeof req.query.symbol === 'string' ? req.query.symbol : 'EURUSD').toUpperCase();
    if (!getInstrument(symbol)) {
      res.status(400).json({ error: `Unsupported symbol: ${symbol}` });
      return;
    }
    const analysis = await evaluateAoiForSymbol(symbol);
    res.json(analysis);
  });

  app.get('/api/market/aoi-scan', async (req, res) => {
    const raw = typeof req.query.symbols === 'string' ? req.query.symbols : '';
    const requested = raw
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter((s) => Boolean(getInstrument(s)));

    const scanList =
      requested.length > 0
        ? requested.slice(0, 20)
        : INSTRUMENTS.slice(0, 12).map((i) => i.symbol);

    const results = await runPool(scanList, 4, evaluateAoiForSymbol);
    res.json({
      results,
      scannedCount: results.length,
      evaluatedAt: new Date().toISOString(),
    });
  });

  app.post('/api/ai/assistant', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(503).json({
        error:
          'Personal AI Assistant requires GEMINI_API_KEY to be configured in the server environment.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      messages?: Array<{ role: 'user' | 'assistant'; text: string }>;
      context?: {
        symbol?: string;
        timeframe?: string;
        quote?: MarketQuote | null;
        aoiAnalysis?: AoiAnalysisResult | null;
        setupEvaluation?: unknown;
        drawings?: unknown[];
        analytics?: unknown;
        plannedTrade?: { direction?: string; entry?: number; stopLoss?: number; takeProfit?: number } | null;
      };
    };

    const messages = Array.isArray(body.messages) ? body.messages : [];
    const latestUserMsg = messages.filter((m) => m.role === 'user').pop()?.text?.trim();
    if (!latestUserMsg) {
      res.status(400).json({ error: 'Prompt message cannot be empty.' });
      return;
    }

    const ctx = body.context ?? {};
    const systemInstruction = `You are the personal institutional AOI Swing Trading Assistant inside the FX REYAN terminal.
You analyze the trader's real-time market data, Weekly/Daily/4H/30M AOI conditions, user chart drawings (rectangles, trendlines, rays, Fibonacci levels, horizontal S/R, entry/SL/TP brackets), trade win-chance evaluations, and historical journal analytics.

Rules:
1. Be direct, objective, and institutional. Never hallucinate live prices — rely strictly on the supplied JSON terminal context. If a market feed is unavailable or delayed, state that clearly.
2. Respect the AOI Swing mandatory gating rule: Weekly trend bias -> Daily AOI -> Liquidity sweep -> 4H structure + EMA + reversal candle -> 30M BOS confirmation. Never tell the user a setup is "Confirmed" if mandatory conditions are Waiting, Failed, or Not available.
3. When asked whether to take a trade or about win probability, weigh Weekly alignment, 30M BOS confirmation, chart markup confluence, Risk-to-Reward, and their journal win rate, and explain both confirmation triggers and invalidation levels clearly.
4. Keep responses crisp, structured with clear bullet points or short paragraphs, ready to act on inside a trading desk.`;

    const contextSnapshot = JSON.stringify(
      {
        activeSymbol: ctx.symbol ?? 'EURUSD',
        timeframe: ctx.timeframe ?? '4H',
        quote: ctx.quote
          ? {
              price: ctx.quote.price,
              changePercent: ctx.quote.changePercent,
              status: ctx.quote.status,
              provider: ctx.quote.provider,
              delayNote: ctx.quote.delayNote,
            }
          : null,
        aoiAnalysis: ctx.aoiAnalysis
          ? {
              bias: ctx.aoiAnalysis.bias,
              classification: ctx.aoiAnalysis.classification,
              score: ctx.aoiAnalysis.score,
              scoreCappedByGate: ctx.aoiAnalysis.scoreCappedByGate,
              summary: ctx.aoiAnalysis.summary,
              conditions: ctx.aoiAnalysis.conditions,
              zones: ctx.aoiAnalysis.zones.slice(0, 4),
              tradePlan: ctx.aoiAnalysis.tradePlan,
            }
          : null,
        plannedTrade: ctx.plannedTrade ?? null,
        setupEvaluation: ctx.setupEvaluation ?? null,
        userDrawings: Array.isArray(ctx.drawings) ? ctx.drawings.slice(0, 12) : [],
        portfolioAnalytics: ctx.analytics ?? null,
      },
      null,
      2,
    );

    const historyTranscript = messages
      .slice(-8, -1)
      .map((m) => `${m.role === 'user' ? 'Trader' : 'Assistant'}: ${m.text}`)
      .join('\n\n');

    const fullPrompt = `LIVE TERMINAL CONTEXT (JSON):
${contextSnapshot}

${historyTranscript ? `RECENT CONVERSATION:\n${historyTranscript}\n\n` : ''}TRADER QUESTION:
${latestUserMsg}`;

    const extractGeminiError = (err: unknown): { status: number; message: string; transient: boolean } => {
      const raw = err instanceof Error ? err.message : String(err ?? 'AI assistant request failed');
      let parsedCode = 502;
      let parsedStatus = '';
      let parsedMessage = raw;

      const jsonStart = raw.indexOf('{');
      if (jsonStart !== -1) {
        try {
          const obj = JSON.parse(raw.slice(jsonStart)) as {
            error?: { code?: number; message?: string; status?: string };
          };
          if (obj?.error) {
            if (typeof obj.error.code === 'number') parsedCode = obj.error.code;
            if (typeof obj.error.status === 'string') parsedStatus = obj.error.status;
            if (typeof obj.error.message === 'string') parsedMessage = obj.error.message;
          }
        } catch {
          // Keep raw message if JSON slice isn't valid
        }
      }

      const lower = `${parsedStatus} ${parsedMessage}`.toLowerCase();
      if (parsedCode === 400 || lower.includes('api_key_invalid') || lower.includes('api key not valid')) {
        return {
          status: 400,
          message: 'Invalid Gemini API key. Check your GEMINI_API_KEY in Settings > Secrets.',
          transient: false,
        };
      }
      if (parsedCode === 403 || lower.includes('permission_denied')) {
        return {
          status: 403,
          message: 'Gemini API permission denied. Check your GEMINI_API_KEY in Settings > Secrets.',
          transient: false,
        };
      }
      if (parsedCode === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
        return {
          status: 429,
          message: 'Gemini API quota reached (429). Wait a moment and retry, or upgrade your API key in Settings > Secrets.',
          transient: true,
        };
      }
      const isTransient =
        parsedCode === 503 ||
        parsedCode === 500 ||
        parsedCode === 504 ||
        lower.includes('unavailable') ||
        lower.includes('high demand') ||
        lower.includes('timeout') ||
        lower.includes('econnreset') ||
        lower.includes('fetch failed');

      if (isTransient) {
        return {
          status: 503,
          message: 'AI model is temporarily experiencing high demand. Please click Retry in a moment.',
          transient: true,
        };
      }

      return { status: 502, message: parsedMessage, transient: false };
    };

    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const attempts: Array<{ model: string; delayMs: number; useLowThinking: boolean }> = [
        { model: 'gemini-4-hydrogen', delayMs: 0, useLowThinking: true },
        { model: 'gemini-4-hydrogen', delayMs: 700, useLowThinking: true },
        { model: 'gemini-3.5-flash-lite', delayMs: 1200, useLowThinking: false },
      ];

      let lastErr: unknown = null;
      for (const attempt of attempts) {
        if (attempt.delayMs > 0) {
          await sleep(attempt.delayMs);
        }
        try {
          const response = await ai.models.generateContent({
            model: attempt.model,
            contents: fullPrompt,
            config: attempt.useLowThinking
              ? {
                  systemInstruction,
                  thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                }
              : {
                  systemInstruction,
                },
          });

          const replyText = response.text?.trim();
          if (replyText) {
            res.json({ reply: replyText, model: attempt.model });
            return;
          }
          lastErr = new Error('AI model returned an empty response.');
        } catch (err) {
          lastErr = err;
          const info = extractGeminiError(err);
          if (!info.transient) {
            res.status(info.status).json({ error: info.message });
            return;
          }
        }
      }

      const finalInfo = extractGeminiError(lastErr);
      res.status(finalInfo.status).json({ error: finalInfo.message });
    } catch (err) {
      const info = extractGeminiError(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FX REYAN server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
