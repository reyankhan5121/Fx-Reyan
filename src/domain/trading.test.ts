import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeAoiSetup } from './aoiEngine';
import { calculatePositionRisk } from './riskCalculator';
import { computePortfolioAnalytics } from './analytics';
import {
  computeBacktestMetrics,
  detectObjectiveTradeMistakes,
  simulateHistoricalTrade,
} from './backtester';
import { evaluateTradeSetupWinChance } from './setupEvaluator';
import { selectTopHighProbabilityTrades } from './highProbability';
import type { AoiAnalysisResult, Candle, ChartDrawing, TradeRecord } from './types';

function makeTrendCandles(
  count: number,
  startPrice: number,
  step: number,
  volatility: number,
  stepSeconds: number,
  startTime = 1700000000,
): Candle[] {
  const out: Candle[] = [];
  let price = startPrice;
  for (let i = 0; i < count; i++) {
    const open = price;
    const wave = Math.sin(i * 0.7) * volatility * 0.6;
    const close = open + step + wave;
    const high = Math.max(open, close) + volatility * 0.5;
    const low = Math.min(open, close) - volatility * 0.5;
    out.push({
      time: startTime + i * stepSeconds,
      open: Number(open.toFixed(5)),
      high: Number(high.toFixed(5)),
      low: Number(low.toFixed(5)),
      close: Number(close.toFixed(5)),
      volume: 1000 + i * 10,
    });
    price = close;
  }
  return out;
}

test('AOI Engine returns Data Unavailable when feed status is unavailable', () => {
  const res = analyzeAoiSetup({
    symbol: 'EURUSD',
    weekly: [],
    daily: [],
    fourHour: [],
    thirtyMin: [],
    dataStatus: 'unavailable',
    unavailableReason: 'Upstream provider timeout',
  });
  assert.equal(res.classification, 'Data Unavailable');
  assert.equal(res.bias, 'Unavailable');
  assert.equal(res.conditions.every((c) => c.state === 'Not available'), true);
});

test('AOI Engine never labels setup Confirmed when a mandatory condition is missing/waiting', () => {
  const weekly = makeTrendCandles(60, 1.04, 0.0012, 0.004, 604800);
  const daily = makeTrendCandles(120, 1.07, 0.0003, 0.002, 86400);
  const fourHour = makeTrendCandles(120, 1.09, 0.0001, 0.001, 14400);
  // Make 30M deliberately insufficient so 30M BOS is Not available
  const thirtyMin = makeTrendCandles(5, 1.1, 0.0001, 0.0005, 1800);

  const res = analyzeAoiSetup({
    symbol: 'EURUSD',
    weekly,
    daily,
    fourHour,
    thirtyMin,
    dataStatus: 'delayed',
  });

  assert.notEqual(res.classification, 'Confirmed');
  const bosCond = res.conditions.find((c) => c.key === 'thirtyMinBos');
  assert.equal(bosCond?.state, 'Not available');
});

test('Risk Calculator handles FX USD-quote, JPY-quote, and XAUUSD contract specs accurately', () => {
  // EURUSD: $100,000 balance, 1% risk ($1,000), 50 pip SL => $10/pip/lot => 2.00 lots
  const eurusd = calculatePositionRisk({
    accountBalance: 100000,
    riskPercent: 1,
    entryPrice: 1.085,
    stopLossPrice: 1.08,
    takeProfitPrice: 1.095,
    symbol: 'EURUSD',
  });
  assert.equal(eurusd.valid, true);
  assert.equal(eurusd.monetaryRisk, 1000);
  assert.equal(eurusd.stopDistancePips, 50);
  assert.equal(eurusd.pipValuePerStandardLot, 10);
  assert.equal(eurusd.positionLots, 2.0);
  assert.equal(eurusd.riskRewardRatio, 2);

  // USDJPY: entry 150.00, SL 149.50 (50 pips), pip = 0.01, contract = 100,000
  // pipValuePerLot = 100000 * 0.01 * (1/150) = $6.6667 => $1000 / (50 * 6.6667) = 3.00 lots
  const usdjpy = calculatePositionRisk({
    accountBalance: 100000,
    riskPercent: 1,
    entryPrice: 150.0,
    stopLossPrice: 149.5,
    symbol: 'USDJPY',
  });
  assert.equal(usdjpy.valid, true);
  assert.equal(usdjpy.stopDistancePips, 50);
  assert.equal(usdjpy.positionLots, 3.0);

  // XAUUSD: contract 100 oz, pip = 0.10 => $10/pip/lot; 5.00 move = 50 pips => 2.00 lots
  const xau = calculatePositionRisk({
    accountBalance: 100000,
    riskPercent: 1,
    entryPrice: 2650.0,
    stopLossPrice: 2645.0,
    takeProfitPrice: 2665.0,
    symbol: 'XAUUSD',
  });
  assert.equal(xau.valid, true);
  assert.equal(xau.stopDistancePips, 50);
  assert.equal(xau.pipValuePerStandardLot, 10);
  assert.equal(xau.positionLots, 2.0);
  assert.equal(xau.riskRewardRatio, 3);
});

test('Portfolio Analytics computes win rate, profit factor, net R, and max drawdown accurately', () => {
  const sampleTrades: TradeRecord[] = [
    {
      id: '1',
      market: 'EURUSD',
      direction: 'Buy',
      entryPrice: 1.08,
      stopLoss: 1.075,
      takeProfit: 1.09,
      exitPrice: 1.09,
      entryDate: '2026-01-05T10:00:00Z',
      exitDate: '2026-01-07T14:00:00Z',
      timeframe: '4H',
      strategy: 'AOI Swing v1.4',
      riskPercent: 1,
      accountBalanceAtEntry: 100000,
      riskRewardPlanned: 2,
      result: 'Win',
      rMultiple: 2.0,
      pnlMonetary: 2000,
      setupQuality: 'A+',
      executionMistakes: [],
      psychologyNotes: 'Clean retest',
      createdAt: '2026-01-05T10:00:00Z',
    },
    {
      id: '2',
      market: 'GBPUSD',
      direction: 'Sell',
      entryPrice: 1.27,
      stopLoss: 1.275,
      takeProfit: 1.26,
      exitPrice: 1.275,
      entryDate: '2026-01-10T09:00:00Z',
      exitDate: '2026-01-11T09:00:00Z',
      timeframe: '4H',
      strategy: 'AOI Swing v1.4',
      riskPercent: 1,
      accountBalanceAtEntry: 102000,
      riskRewardPlanned: 2,
      result: 'Loss',
      rMultiple: -1.0,
      pnlMonetary: -1020,
      setupQuality: 'A',
      executionMistakes: [],
      psychologyNotes: 'News spike',
      createdAt: '2026-01-10T09:00:00Z',
    },
    {
      id: '3',
      market: 'XAUUSD',
      direction: 'Buy',
      entryPrice: 2600,
      stopLoss: 2590,
      takeProfit: 2630,
      exitPrice: 2630,
      entryDate: '2026-01-15T13:00:00Z',
      exitDate: '2026-01-18T16:00:00Z',
      timeframe: '4H',
      strategy: 'AOI Swing v1.4',
      riskPercent: 1,
      accountBalanceAtEntry: 100980,
      riskRewardPlanned: 3,
      result: 'Win',
      rMultiple: 3.0,
      pnlMonetary: 3029.4,
      setupQuality: 'A+',
      executionMistakes: [],
      psychologyNotes: 'Held to HTF target',
      createdAt: '2026-01-15T13:00:00Z',
    },
  ];

  const stats = computePortfolioAnalytics(sampleTrades);
  assert.equal(stats.totalTrades, 3);
  assert.equal(stats.winningTrades, 2);
  assert.equal(stats.losingTrades, 1);
  assert.equal(stats.winRate, 66.7);
  assert.equal(stats.netR, 4.0);
  assert.equal(stats.profitFactor, 5.0);
  assert.equal(stats.maxDrawdownR, 1.0);
});

test('Backtester enforces no look-ahead bias and conservative same-candle SL/TP resolution', () => {
  const candles: Candle[] = [
    { time: 1000, open: 1.1, high: 1.102, low: 1.098, close: 1.1, volume: 100 }, // bar 0 (entry)
    // bar 1 hits BOTH SL (1.095) and TP (1.110) inside the same bar!
    { time: 2000, open: 1.1, high: 1.112, low: 1.093, close: 1.108, volume: 200 },
  ];

  const conservative = simulateHistoricalTrade({
    sessionId: 's1',
    symbol: 'EURUSD',
    timeframe: '4H',
    strategy: 'AOI Swing v1.4',
    direction: 'Buy',
    candles,
    entryBarIndex: 0,
    stopLoss: 1.095,
    takeProfit: 1.11,
    spreadPips: 0,
    commissionPerLot: 0,
    lots: 1,
    conflictPolicy: 'conservative_sl_first',
  });

  assert.equal(conservative.sameCandleConflict, true);
  assert.equal(conservative.result, 'Loss');
  assert.equal(conservative.rMultiple, -1);

  const favorable = simulateHistoricalTrade({
    sessionId: 's1',
    symbol: 'EURUSD',
    timeframe: '4H',
    strategy: 'AOI Swing v1.4',
    direction: 'Buy',
    candles,
    entryBarIndex: 0,
    stopLoss: 1.095,
    takeProfit: 1.11,
    spreadPips: 0,
    commissionPerLot: 0,
    lots: 1,
    conflictPolicy: 'favorable_tp_first',
  });

  assert.equal(favorable.sameCandleConflict, true);
  assert.equal(favorable.result, 'Win');
  assert.equal(favorable.rMultiple, 2);

  const metrics = computeBacktestMetrics([conservative, favorable]);
  assert.equal(metrics.sameCandleConflicts, 2);
  assert.equal(metrics.sampleSize, 2);
});

test('Setup Evaluator enforces unavailable gate, counter-trend caps, and drawing zone confluence', () => {
  const unavail = evaluateTradeSetupWinChance({
    symbol: 'EURUSD',
    direction: 'Buy',
    entry: 1.085,
    stopLoss: 1.08,
    takeProfit: 1.095,
    aoiAnalysis: null,
    drawings: [],
    historicalTrades: [],
  });
  assert.equal(unavail.winChancePercent, 0);
  assert.equal(unavail.verdict, 'Feed Unavailable');
  assert.equal(unavail.recommendation, 'Skip Trade');

  const confirmedAoi: AoiAnalysisResult = {
    symbol: 'EURUSD',
    evaluatedAt: '2026-12-13T12:00:00Z',
    dataStatus: 'delayed',
    bias: 'Bullish',
    classification: 'Confirmed',
    score: 92,
    scoreCappedByGate: false,
    currentPrice: 1.085,
    conditions: [
      { key: 'weeklyTrend', label: 'Weekly Trend', timeframe: '1W', mandatory: true, state: 'Passed', detail: 'HH/HL' },
      { key: 'dailyAoi', label: 'Daily AOI', timeframe: '1D', mandatory: true, state: 'Passed', detail: 'Inside Daily AOI' },
      { key: 'liquiditySweep', label: 'Liquidity', timeframe: '4H', mandatory: true, state: 'Passed', detail: 'SSL swept' },
      { key: 'fourHourStructure', label: '4H Struct', timeframe: '4H', mandatory: true, state: 'Passed', detail: 'Breakout & retest' },
      { key: 'emaConfirmation', label: 'EMA', timeframe: '4H', mandatory: true, state: 'Passed', detail: 'EMA20 rejection' },
      { key: 'reversalCandle', label: 'Reversal', timeframe: '4H', mandatory: true, state: 'Passed', detail: 'Bullish engulfing' },
      { key: 'thirtyMinBos', label: '30M BOS', timeframe: '30M', mandatory: true, state: 'Passed', detail: '30M BOS up' },
    ],
    zones: [],
    liquidityLevels: [],
    structureEvents: [],
    tradePlan: {
      direction: 'Buy',
      entry: 1.085,
      stopLoss: 1.081,
      takeProfit1: 1.093,
      takeProfit2: 1.097,
      stopDistancePips: 40,
      riskReward1: 2.0,
      riskReward2: 3.0,
    },
    summary: 'Confirmed Bullish AOI',
  };

  const rectDrawing: ChartDrawing[] = [
    {
      id: 'd1',
      symbol: 'EURUSD',
      type: 'rectangle',
      label: 'Daily Demand Box',
      color: '#10B981',
      price1: 1.083,
      price2: 1.087,
      time1: 1700000000,
      time2: 1700086400,
    },
  ];

  const alignedConfirmed = evaluateTradeSetupWinChance({
    symbol: 'EURUSD',
    direction: 'Buy',
    entry: 1.085,
    stopLoss: 1.081,
    takeProfit: 1.093,
    aoiAnalysis: confirmedAoi,
    drawings: rectDrawing,
    historicalTrades: [],
  });
  assert.equal(alignedConfirmed.alignedWithWeekly, true);
  assert.equal(alignedConfirmed.insideDrawingZone, true);
  assert.equal(alignedConfirmed.recommendation, 'Take Setup');
  assert.equal(alignedConfirmed.winChancePercent >= 65, true);

  const counterTrend = evaluateTradeSetupWinChance({
    symbol: 'EURUSD',
    direction: 'Sell',
    entry: 1.085,
    stopLoss: 1.089,
    takeProfit: 1.077,
    aoiAnalysis: confirmedAoi,
    drawings: [],
    historicalTrades: [],
  });
  assert.equal(counterTrend.alignedWithWeekly, false);
  assert.equal(counterTrend.recommendation, 'Skip Trade');
  assert.equal(counterTrend.winChancePercent <= 42, true);
});

test('Top High-Probability Trades selector returns up to 3 setups >= 80% and excludes Incomplete/unavailable', () => {
  const mkAnalysis = (
    symbol: string,
    classification: AoiAnalysisResult['classification'],
    passedCount: number,
    score: number,
    dataStatus: AoiAnalysisResult['dataStatus'] = 'delayed',
  ): AoiAnalysisResult => ({
    symbol,
    evaluatedAt: '2026-12-13T12:00:00Z',
    dataStatus,
    bias: 'Bullish',
    classification,
    score,
    scoreCappedByGate: classification !== 'Confirmed',
    currentPrice: 1.1,
    conditions: Array.from({ length: 7 }, (_, i) => ({
      key: (
        [
          'weeklyTrend',
          'dailyAoi',
          'liquiditySweep',
          'fourHourStructure',
          'emaConfirmation',
          'reversalCandle',
          'thirtyMinBos',
        ] as const
      )[i],
      label: `Cond ${i}`,
      timeframe: '4H',
      mandatory: true,
      state: i < passedCount ? 'Passed' : 'Waiting',
      detail: 'Test condition',
    })),
    zones: [],
    liquidityLevels: [],
    structureEvents: [],
    tradePlan: {
      direction: 'Buy',
      entry: 1.1,
      stopLoss: 1.095,
      takeProfit1: 1.11,
      takeProfit2: 1.116,
      stopDistancePips: 50,
      riskReward1: 2.0,
      riskReward2: 3.2,
    },
    summary: 'Test',
  });

  const sampleHistory: TradeRecord[] = Array.from({ length: 5 }, (_, i) => ({
    id: `t-${i}`,
    market: 'EURUSD',
    direction: 'Buy',
    entryPrice: 1.08,
    stopLoss: 1.075,
    takeProfit: 1.09,
    exitPrice: 1.09,
    entryDate: '2026-10-01T00:00:00Z',
    exitDate: '2026-10-02T00:00:00Z',
    timeframe: '4H',
    strategy: 'AOI Swing v1.4',
    riskPercent: 1,
    accountBalanceAtEntry: 100000,
    riskRewardPlanned: 2,
    result: i < 4 ? 'Win' : 'Loss',
    rMultiple: i < 4 ? 2 : -1,
    pnlMonetary: i < 4 ? 2000 : -1000,
    setupQuality: 'A+',
    executionMistakes: [],
    psychologyNotes: '',
    createdAt: '2026-10-01T00:00:00Z',
  }));

  const results: AoiAnalysisResult[] = [
    mkAnalysis('GBPUSD', 'Developing', 5, 78),
    mkAnalysis('XAUUSD', 'Confirmed', 7, 96),
    mkAnalysis('USDCHF', 'Developing', 6, 82),
    mkAnalysis('EURJPY', 'Developing', 5, 77),
    mkAnalysis('AUDUSD', 'Incomplete', 3, 55),
    mkAnalysis('BTCUSD', 'Data Unavailable', 0, 0, 'unavailable'),
  ];

  const top3 = selectTopHighProbabilityTrades(results, [], sampleHistory, 80, 3);
  assert.equal(top3.length, 3);
  assert.equal(top3[0].analysis.symbol, 'XAUUSD');
  assert.equal(top3.every((t) => t.evaluation.winChancePercent >= 80), true);
  assert.equal(top3.some((t) => t.analysis.symbol === 'AUDUSD'), false);
  assert.equal(top3.some((t) => t.analysis.symbol === 'BTCUSD'), false);
});

test('Backtester detects objective execution mistakes and aggregates Buy/Sell & mistake analytics', () => {
  const downtrendCandles = makeTrendCandles(40, 1.15, -0.001, 0.001, 14400);
  const barIdx = 30;
  const entry = downtrendCandles[barIdx].close;
  // Tight 8-pip stop (<15) + Poor R:R (1:1) + Buy against bearish EMA stack
  const mistakes = detectObjectiveTradeMistakes({
    symbol: 'EURUSD',
    direction: 'Buy',
    candles: downtrendCandles,
    entryBarIndex: barIdx,
    stopLoss: entry - 0.0008,
    takeProfit: entry + 0.0008,
  });

  assert.equal(mistakes.includes('Poor R:R (< 1:2)'), true);
  assert.equal(mistakes.includes('Tight Stop Loss'), true);
  assert.equal(mistakes.includes('Against EMA / Trend'), true);

  const badBuy = simulateHistoricalTrade({
    sessionId: 's2',
    symbol: 'EURUSD',
    timeframe: '4H',
    strategy: 'Test',
    direction: 'Buy',
    candles: downtrendCandles,
    entryBarIndex: barIdx,
    stopLoss: entry - 0.0008,
    takeProfit: entry + 0.0008,
    spreadPips: 0,
    commissionPerLot: 0,
    lots: 1,
    conflictPolicy: 'conservative_sl_first',
    mistakes,
  });

  const cleanSell = simulateHistoricalTrade({
    sessionId: 's2',
    symbol: 'EURUSD',
    timeframe: '4H',
    strategy: 'Test',
    direction: 'Sell',
    candles: downtrendCandles,
    entryBarIndex: barIdx,
    stopLoss: entry + 0.003,
    takeProfit: entry - 0.006,
    spreadPips: 0,
    commissionPerLot: 0,
    lots: 1,
    conflictPolicy: 'conservative_sl_first',
    mistakes: [],
  });

  const metrics = computeBacktestMetrics([cleanSell, badBuy]);
  assert.equal(metrics.sampleSize, 2);
  assert.equal(metrics.buyTrades, 1);
  assert.equal(metrics.sellTrades, 1);
  assert.equal(metrics.cleanTradesCount, 1);
  assert.equal(metrics.mistakeTradesCount, 1);
  assert.equal(metrics.mistakeBreakdown.length >= 2, true);
});


