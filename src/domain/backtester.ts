import { computeEma } from './aoiEngine';
import { getInstrument } from './instruments';
import type {
  BacktestSession,
  BacktestTrade,
  Candle,
  SameCandleConflictPolicy,
  Timeframe,
  TradeDirection,
} from './types';

export const BACKTEST_MISTAKE_TAGS = [
  'FOMO / Chased Entry',
  'No 30M BOS Confirmation',
  'Against EMA / Trend',
  'Outside AOI Zone',
  'Tight Stop Loss',
  'Poor R:R (< 1:2)',
  'Revenge / Early Entry',
] as const;

export interface SimulateTradeParams {
  sessionId: string;
  symbol: string;
  timeframe: Timeframe;
  strategy: string;
  direction: TradeDirection;
  candles: Candle[];
  entryBarIndex: number;
  stopLoss: number;
  takeProfit: number;
  spreadPips: number;
  commissionPerLot: number;
  lots: number;
  conflictPolicy: SameCandleConflictPolicy;
  mistakes?: string[];
  notes?: string;
}

export interface MistakeStat {
  label: string;
  count: number;
  wins: number;
  losses: number;
  winRate: number;
  netR: number;
}

export interface BacktestMetrics {
  sampleSize: number;
  closedTrades: number;
  openTrades: number;
  wins: number;
  losses: number;
  breakevens: number;
  winRate: number;
  buyTrades: number;
  buyWinRate: number;
  sellTrades: number;
  sellWinRate: number;
  cleanTradesCount: number;
  cleanWinRate: number;
  mistakeTradesCount: number;
  mistakeWinRate: number;
  mistakeBreakdown: MistakeStat[];
  profitFactor: number;
  averageR: number;
  netR: number;
  maxDrawdownR: number;
  sameCandleConflicts: number;
  equityCurveR: { index: number; netR: number }[];
}

/**
 * Evaluates objective execution mistakes at the current replay bar using ONLY candles[0..entryBarIndex]
 * so there is strictly zero look-ahead bias.
 */
export function detectObjectiveTradeMistakes(params: {
  symbol: string;
  direction: TradeDirection;
  candles: Candle[];
  entryBarIndex: number;
  stopLoss: number;
  takeProfit: number;
}): string[] {
  const { symbol, direction, candles, entryBarIndex, stopLoss, takeProfit } = params;
  if (entryBarIndex < 0 || entryBarIndex >= candles.length) return [];

  const inst = getInstrument(symbol);
  const pipSize = inst?.pipSize ?? 0.0001;
  const bar = candles[entryBarIndex];
  const entry = bar.close;
  const riskDist = Math.abs(entry - stopLoss);
  const rewardDist = Math.abs(takeProfit - entry);
  const rr = riskDist > 0 ? rewardDist / riskDist : 0;
  const stopPips = riskDist / pipSize;

  const detected: string[] = [];

  if (rr < 1.95) {
    detected.push('Poor R:R (< 1:2)');
  }
  if (stopPips < 15) {
    detected.push('Tight Stop Loss');
  }

  const visibleSlice = candles.slice(0, entryBarIndex + 1);
  if (visibleSlice.length >= 25) {
    const closes = visibleSlice.map((c) => c.close);
    const ema20 = computeEma(closes, 20);
    const ema50 = computeEma(closes, Math.min(50, closes.length));
    const e20 = ema20[ema20.length - 1];
    const e50 = ema50[ema50.length - 1];
    if (direction === 'Buy' && bar.close < e20 && bar.close < e50) {
      detected.push('Against EMA / Trend');
    } else if (direction === 'Sell' && bar.close > e20 && bar.close > e50) {
      detected.push('Against EMA / Trend');
    }
  }

  return detected;
}

/**
 * Simulates a trade strictly forward from `entryBarIndex` using ONLY candles[i] for i > entryBarIndex
 * (zero look-ahead bias). Explicitly accounts for spread, commission R-drag, and same-candle SL/TP hits.
 */
export function simulateHistoricalTrade(params: SimulateTradeParams): BacktestTrade {
  const {
    sessionId,
    symbol,
    timeframe,
    strategy,
    direction,
    candles,
    entryBarIndex,
    stopLoss,
    takeProfit,
    spreadPips,
    commissionPerLot,
    lots,
    conflictPolicy,
    mistakes = [],
    notes = '',
  } = params;

  if (entryBarIndex < 0 || entryBarIndex >= candles.length) {
    throw new Error('Entry bar index out of candle bounds.');
  }

  const inst = getInstrument(symbol);
  const pipSize = inst?.pipSize ?? 0.0001;
  const contractSize = inst?.contractSize ?? 100000;
  const spreadPrice = spreadPips * pipSize;
  const entryBar = candles[entryBarIndex];

  // Spread adjustment: Buy fills at Ask (close + half spread), Sell fills at Bid
  const effectiveEntry =
    direction === 'Buy' ? entryBar.close + spreadPrice * 0.5 : entryBar.close - spreadPrice * 0.5;

  const riskDistance = Math.abs(effectiveEntry - stopLoss);
  if (riskDistance <= 0) {
    throw new Error('Stop loss must differ from entry price.');
  }

  const plannedRR = Number((Math.abs(takeProfit - effectiveEntry) / riskDistance).toFixed(2));

  // Approximate commission cost in R terms relative to initial monetary risk
  const pipValuePerLot = contractSize * pipSize;
  const riskPips = riskDistance / pipSize;
  const monetaryRisk = Math.max(1, riskPips * pipValuePerLot * lots);
  const commissionCost = commissionPerLot * lots;
  const commissionR = commissionCost / monetaryRisk;

  let exitTime: number | null = null;
  let exitPrice: number | null = null;
  let result: BacktestTrade['result'] = 'Open';
  let rawR = 0;
  let sameCandleConflict = false;

  // Step forward strictly bar-by-bar after entry bar (no look-ahead)
  for (let i = entryBarIndex + 1; i < candles.length; i++) {
    const bar = candles[i];

    const slHit =
      direction === 'Buy'
        ? bar.low <= stopLoss
        : bar.high + spreadPrice >= stopLoss;

    const tpHit =
      direction === 'Buy'
        ? bar.high >= takeProfit
        : bar.low + spreadPrice <= takeProfit;

    if (slHit && tpHit) {
      sameCandleConflict = true;
      exitTime = bar.time;
      if (conflictPolicy === 'conservative_sl_first') {
        exitPrice = stopLoss;
        result = 'Loss';
        rawR = -1;
      } else {
        exitPrice = takeProfit;
        result = 'Win';
        rawR = Math.abs(takeProfit - effectiveEntry) / riskDistance;
      }
      break;
    }

    if (slHit) {
      exitTime = bar.time;
      exitPrice = stopLoss;
      result = 'Loss';
      rawR = -1;
      break;
    }

    if (tpHit) {
      exitTime = bar.time;
      exitPrice = takeProfit;
      result = 'Win';
      rawR = Math.abs(takeProfit - effectiveEntry) / riskDistance;
      break;
    }
  }

  const netR =
    result === 'Open' ? 0 : Number((rawR - commissionR).toFixed(2));

  const uniqueMistakes = Array.from(new Set(mistakes.map((m) => m.trim()).filter(Boolean)));

  return {
    id: `bt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    sessionId,
    symbol,
    timeframe,
    strategy,
    direction,
    entryTime: entryBar.time,
    exitTime,
    entryPrice: Number(effectiveEntry.toFixed(inst?.pricePrecision ?? 5)),
    stopLoss,
    takeProfit,
    exitPrice: exitPrice !== null ? Number(exitPrice.toFixed(inst?.pricePrecision ?? 5)) : null,
    spreadPips,
    commissionPerLot,
    lots,
    plannedRR,
    result,
    rMultiple: netR,
    sameCandleConflict,
    mistakes: uniqueMistakes,
    notes,
  };
}

export function computeBacktestMetrics(trades: BacktestTrade[]): BacktestMetrics {
  const closed = trades.filter((t) => t.result !== 'Open');
  const openTrades = trades.length - closed.length;
  const wins = closed.filter((t) => t.result === 'Win');
  const losses = closed.filter((t) => t.result === 'Loss');
  const breakevens = closed.filter((t) => t.result === 'Breakeven');

  const grossWin = wins.reduce((s, t) => s + Math.max(0, t.rMultiple), 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + Math.min(0, t.rMultiple), 0));
  const netR = closed.reduce((s, t) => s + t.rMultiple, 0);

  let cumR = 0;
  let peakR = 0;
  let maxDd = 0;
  const equityCurveR = [...closed]
    .reverse()
    .map((t, idx) => {
      cumR = Number((cumR + t.rMultiple).toFixed(2));
      if (cumR > peakR) peakR = cumR;
      const dd = peakR - cumR;
      if (dd > maxDd) maxDd = dd;
      return { index: idx + 1, netR: cumR };
    });

  const calcWinRate = (list: BacktestTrade[]) => {
    const w = list.filter((t) => t.result === 'Win').length;
    const l = list.filter((t) => t.result === 'Loss').length;
    const d = w + l;
    return d > 0 ? Number(((w / d) * 100).toFixed(1)) : 0;
  };

  const buyList = trades.filter((t) => t.direction === 'Buy');
  const sellList = trades.filter((t) => t.direction === 'Sell');
  const cleanList = trades.filter((t) => !t.mistakes || t.mistakes.length === 0);
  const mistakeList = trades.filter((t) => t.mistakes && t.mistakes.length > 0);

  const mistakeMap = new Map<string, BacktestTrade[]>();
  for (const t of trades) {
    for (const m of t.mistakes ?? []) {
      mistakeMap.set(m, [...(mistakeMap.get(m) ?? []), t]);
    }
  }
  const mistakeBreakdown: MistakeStat[] = Array.from(mistakeMap.entries())
    .map(([label, items]) => {
      const mClosed = items.filter((t) => t.result !== 'Open');
      const mWins = mClosed.filter((t) => t.result === 'Win').length;
      const mLosses = mClosed.filter((t) => t.result === 'Loss').length;
      const mDecisive = mWins + mLosses;
      return {
        label,
        count: items.length,
        wins: mWins,
        losses: mLosses,
        winRate: mDecisive > 0 ? Number(((mWins / mDecisive) * 100).toFixed(1)) : 0,
        netR: Number(mClosed.reduce((s, t) => s + t.rMultiple, 0).toFixed(2)),
      };
    })
    .sort((a, b) => b.count - a.count || a.netR - b.netR);

  const decisive = wins.length + losses.length;
  return {
    sampleSize: trades.length,
    closedTrades: closed.length,
    openTrades,
    wins: wins.length,
    losses: losses.length,
    breakevens: breakevens.length,
    winRate: decisive > 0 ? Number(((wins.length / decisive) * 100).toFixed(1)) : 0,
    buyTrades: buyList.length,
    buyWinRate: calcWinRate(buyList),
    sellTrades: sellList.length,
    sellWinRate: calcWinRate(sellList),
    cleanTradesCount: cleanList.length,
    cleanWinRate: calcWinRate(cleanList),
    mistakeTradesCount: mistakeList.length,
    mistakeWinRate: calcWinRate(mistakeList),
    mistakeBreakdown,
    profitFactor:
      grossLoss > 0 ? Number((grossWin / grossLoss).toFixed(2)) : grossWin > 0 ? 99.9 : 0,
    averageR: closed.length > 0 ? Number((netR / closed.length).toFixed(2)) : 0,
    netR: Number(netR.toFixed(2)),
    maxDrawdownR: Number(maxDd.toFixed(2)),
    sameCandleConflicts: closed.filter((t) => t.sameCandleConflict).length,
    equityCurveR,
  };
}

export function compareBacktestMarkets(sessions: BacktestSession[]) {
  const map = new Map<string, BacktestTrade[]>();
  for (const s of sessions) {
    for (const t of s.trades) {
      map.set(t.symbol, [...(map.get(t.symbol) ?? []), t]);
    }
  }
  return Array.from(map.entries()).map(([symbol, trades]) => ({
    symbol,
    ...computeBacktestMetrics(trades),
  }));
}
