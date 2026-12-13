import { getInstrument } from './instruments';
import type {
  AoiAnalysisResult,
  AoiBias,
  AoiConditionResult,
  AoiTradePlan,
  AoiZone,
  Candle,
  ConditionState,
  FeedStatus,
  LiquidityLevel,
  SetupClassification,
  StructureEvent,
} from './types';

export function computeEma(values: number[], period: number): number[] {
  if (values.length === 0) return [];
  const k = 2 / (period + 1);
  const ema: number[] = [values[0]];
  for (let i = 1; i < values.length; i++) {
    ema.push(values[i] * k + ema[i - 1] * (1 - k));
  }
  return ema;
}

export function computeAtr(candles: Candle[], period = 14): number {
  if (candles.length < 2) return 0;
  const trs: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const prevClose = candles[i - 1].close;
    trs.push(Math.max(c.high - c.low, Math.abs(c.high - prevClose), Math.abs(c.low - prevClose)));
  }
  const slice = trs.slice(-period);
  return slice.reduce((a, b) => a + b, 0) / Math.max(1, slice.length);
}

interface SwingPoint {
  index: number;
  time: number;
  price: number;
  kind: 'high' | 'low';
}

export function findSwingPoints(candles: Candle[], lookback = 2): SwingPoint[] {
  const swings: SwingPoint[] = [];
  if (candles.length < lookback * 2 + 1) return swings;
  for (let i = lookback; i < candles.length - lookback; i++) {
    const current = candles[i];
    let isHigh = true;
    let isLow = true;
    for (let j = 1; j <= lookback; j++) {
      if (candles[i - j].high >= current.high || candles[i + j].high > current.high) {
        isHigh = false;
      }
      if (candles[i - j].low <= current.low || candles[i + j].low < current.low) {
        isLow = false;
      }
    }
    if (isHigh) swings.push({ index: i, time: current.time, price: current.high, kind: 'high' });
    if (isLow) swings.push({ index: i, time: current.time, price: current.low, kind: 'low' });
  }
  return swings;
}

function detectWeeklyBias(weekly: Candle[]): {
  bias: AoiBias;
  state: ConditionState;
  detail: string;
  events: StructureEvent[];
} {
  if (weekly.length < 20) {
    return {
      bias: 'Unavailable',
      state: 'Not available',
      detail: 'Insufficient Weekly historical candles (need >= 20 bars).',
      events: [],
    };
  }

  const swings = findSwingPoints(weekly, 2);
  const highs = swings.filter((s) => s.kind === 'high');
  const lows = swings.filter((s) => s.kind === 'low');
  const closes = weekly.map((c) => c.close);
  const ema20 = computeEma(closes, 20);
  const ema50 = computeEma(closes, Math.min(50, closes.length));
  const lastClose = closes[closes.length - 1];
  const e20 = ema20[ema20.length - 1];
  const e50 = ema50[ema50.length - 1];

  const events: StructureEvent[] = [];

  if (highs.length >= 2 && lows.length >= 2) {
    const h1 = highs[highs.length - 2];
    const h2 = highs[highs.length - 1];
    const l1 = lows[lows.length - 2];
    const l2 = lows[lows.length - 1];

    const higherHighs = h2.price > h1.price;
    const higherLows = l2.price > l1.price;
    const lowerHighs = h2.price < h1.price;
    const lowerLows = l2.price < l1.price;

    if (higherHighs && higherLows && lastClose >= e50) {
      events.push({
        time: h2.time,
        timeframe: '1W',
        label: '1W Bullish HH/HL',
        direction: 'Bullish',
        price: h2.price,
      });
      return {
        bias: 'Bullish',
        state: 'Passed',
        detail: `Weekly HH/HL intact above 50 EMA (${lastClose.toFixed(4)} > ${e50.toFixed(4)}).`,
        events,
      };
    }

    if (lowerHighs && lowerLows && lastClose <= e50) {
      events.push({
        time: l2.time,
        timeframe: '1W',
        label: '1W Bearish LH/LL',
        direction: 'Bearish',
        price: l2.price,
      });
      return {
        bias: 'Bearish',
        state: 'Passed',
        detail: `Weekly LH/LL intact below 50 EMA (${lastClose.toFixed(4)} < ${e50.toFixed(4)}).`,
        events,
      };
    }

    // Check BOS by recent close above/below last major swing
    if (lastClose > h2.price && e20 > e50) {
      events.push({
        time: weekly[weekly.length - 1].time,
        timeframe: '1W',
        label: '1W Bullish BOS',
        direction: 'Bullish',
        price: h2.price,
      });
      return {
        bias: 'Bullish',
        state: 'Passed',
        detail: `Weekly close broke above prior swing high (${h2.price.toFixed(4)}) with bullish EMA alignment.`,
        events,
      };
    }

    if (lastClose < l2.price && e20 < e50) {
      events.push({
        time: weekly[weekly.length - 1].time,
        timeframe: '1W',
        label: '1W Bearish BOS',
        direction: 'Bearish',
        price: l2.price,
      });
      return {
        bias: 'Bearish',
        state: 'Passed',
        detail: `Weekly close broke below prior swing low (${l2.price.toFixed(4)}) with bearish EMA alignment.`,
        events,
      };
    }
  }

  // Fallback EMA slope comparison if swing structure is transitional
  if (lastClose > e20 && e20 > e50) {
    return {
      bias: 'Bullish',
      state: 'Waiting',
      detail: 'Weekly EMA stack is bullish, awaiting cleaner HH/HL swing confirmation.',
      events,
    };
  }
  if (lastClose < e20 && e20 < e50) {
    return {
      bias: 'Bearish',
      state: 'Waiting',
      detail: 'Weekly EMA stack is bearish, awaiting cleaner LH/LL swing confirmation.',
      events,
    };
  }

  return {
    bias: 'Neutral',
    state: 'Failed',
    detail: 'Weekly market structure is ranging/mixed with no clear directional bias.',
    events,
  };
}

function detectDailyAois(
  daily: Candle[],
  weekly: Candle[],
  currentPrice: number,
  pipSize: number,
  bias: AoiBias,
): {
  zones: AoiZone[];
  state: ConditionState;
  detail: string;
  activeZone: AoiZone | null;
} {
  if (daily.length < 30) {
    return {
      zones: [],
      state: 'Not available',
      detail: 'Insufficient Daily candles to map Areas of Interest.',
      activeZone: null,
    };
  }

  const atr = computeAtr(daily, 14) || currentPrice * 0.008;
  const zones: AoiZone[] = [];
  const recentDaily = daily.slice(-120);

  // Identify Daily order-block / impulse origination zones
  for (let i = 2; i < recentDaily.length - 3; i++) {
    const c = recentDaily[i];
    const next1 = recentDaily[i + 1];
    const next2 = recentDaily[i + 2];
    const cBody = Math.abs(c.close - c.open);
    const impulseUp = next1.close - c.low > atr * 1.4 || next2.close - c.low > atr * 1.9;
    const impulseDown = c.high - next1.close > atr * 1.4 || c.high - next2.close > atr * 1.9;

    // Bullish AOI: last bearish candle before strong bullish displacement
    if (c.close < c.open && impulseUp && next1.close > c.high) {
      const high = Math.max(c.open, c.close + cBody * 0.25);
      const low = c.low;
      const midpoint = (high + low) / 2;
      const distPips =
        currentPrice >= low && currentPrice <= high
          ? 0
          : Math.min(Math.abs(currentPrice - high), Math.abs(currentPrice - low)) / pipSize;
      zones.push({
        id: `1D-BULL-${c.time}`,
        timeframe: '1D',
        type: 'Bullish AOI',
        high,
        low,
        midpoint,
        strength: next2.close - c.low > atr * 2.2 ? 3 : 2,
        createdTime: c.time,
        distancePips: Number(distPips.toFixed(1)),
        priceInside: currentPrice >= low - atr * 0.2 && currentPrice <= high + atr * 0.2,
      });
    }

    // Bearish AOI: last bullish candle before strong bearish displacement
    if (c.close > c.open && impulseDown && next1.close < c.low) {
      const high = c.high;
      const low = Math.min(c.open, c.close - cBody * 0.25);
      const midpoint = (high + low) / 2;
      const distPips =
        currentPrice >= low && currentPrice <= high
          ? 0
          : Math.min(Math.abs(currentPrice - high), Math.abs(currentPrice - low)) / pipSize;
      zones.push({
        id: `1D-BEAR-${c.time}`,
        timeframe: '1D',
        type: 'Bearish AOI',
        high,
        low,
        midpoint,
        strength: c.high - next2.close > atr * 2.2 ? 3 : 2,
        createdTime: c.time,
        distancePips: Number(distPips.toFixed(1)),
        priceInside: currentPrice >= low - atr * 0.2 && currentPrice <= high + atr * 0.2,
      });
    }
  }

  // Also include recent Daily S/R swing flip zones if few impulse OBs found
  const swings = findSwingPoints(recentDaily, 3);
  for (const s of swings.slice(-6)) {
    const halfBand = atr * 0.28;
    const high = s.price + halfBand;
    const low = s.price - halfBand;
    const type = s.kind === 'low' ? 'Bullish AOI' : 'Bearish AOI';
    const distPips =
      currentPrice >= low && currentPrice <= high
        ? 0
        : Math.min(Math.abs(currentPrice - high), Math.abs(currentPrice - low)) / pipSize;
    zones.push({
      id: `1D-SWING-${s.time}`,
      timeframe: '1D',
      type,
      high,
      low,
      midpoint: s.price,
      strength: 2,
      createdTime: s.time,
      distancePips: Number(distPips.toFixed(1)),
      priceInside: currentPrice >= low - atr * 0.15 && currentPrice <= high + atr * 0.15,
    });
  }

  // Add Weekly structural AOI anchor if available
  if (weekly.length >= 10) {
    const wSwings = findSwingPoints(weekly.slice(-40), 2);
    const wAtr = computeAtr(weekly, 10) || atr * 2;
    for (const ws of wSwings.slice(-2)) {
      const high = ws.price + wAtr * 0.22;
      const low = ws.price - wAtr * 0.22;
      const distPips =
        currentPrice >= low && currentPrice <= high
          ? 0
          : Math.min(Math.abs(currentPrice - high), Math.abs(currentPrice - low)) / pipSize;
      zones.push({
        id: `1W-ANCHOR-${ws.time}`,
        timeframe: '1W',
        type: ws.kind === 'low' ? 'Bullish AOI' : 'Bearish AOI',
        high,
        low,
        midpoint: ws.price,
        strength: 3,
        createdTime: ws.time,
        distancePips: Number(distPips.toFixed(1)),
        priceInside: currentPrice >= low && currentPrice <= high,
      });
    }
  }

  // Deduplicate overlapping zones keeping strongest/closest
  const sortedZones = zones
    .sort((a, b) => a.distancePips - b.distancePips)
    .filter((z, idx, arr) => {
      return !arr.slice(0, idx).some((prev) => Math.abs(prev.midpoint - z.midpoint) < atr * 0.6);
    })
    .slice(0, 6);

  if (bias === 'Neutral' || bias === 'Unavailable') {
    return {
      zones: sortedZones,
      state: bias === 'Unavailable' ? 'Not available' : 'Waiting',
      detail: 'Daily AOIs mapped, waiting for Weekly directional bias alignment.',
      activeZone: sortedZones[0] ?? null,
    };
  }

  const targetType = bias === 'Bullish' ? 'Bullish AOI' : 'Bearish AOI';
  const alignedZones = sortedZones.filter((z) => z.type === targetType);
  const insideAligned = alignedZones.find((z) => z.priceInside);

  if (insideAligned) {
    return {
      zones: sortedZones,
      state: 'Passed',
      detail: `Price has pulled back into ${insideAligned.timeframe} ${insideAligned.type} (${insideAligned.low.toFixed(4)}–${insideAligned.high.toFixed(4)}).`,
      activeZone: insideAligned,
    };
  }

  if (alignedZones.length > 0) {
    const nearest = alignedZones[0];
    return {
      zones: sortedZones,
      state: 'Waiting',
      detail: `Nearest ${nearest.type} sits ${nearest.distancePips.toFixed(1)} pips away (${nearest.low.toFixed(4)}–${nearest.high.toFixed(4)}).`,
      activeZone: nearest,
    };
  }

  return {
    zones: sortedZones,
    state: 'Failed',
    detail: `No clean ${targetType} identified near current price.`,
    activeZone: null,
  };
}

function detectLiquiditySweep(
  fourHour: Candle[],
  daily: Candle[],
  bias: AoiBias,
): {
  levels: LiquidityLevel[];
  state: ConditionState;
  detail: string;
} {
  if (fourHour.length < 24 || daily.length < 10) {
    return {
      levels: [],
      state: 'Not available',
      detail: 'Insufficient 4H/Daily candles to verify liquidity sweeps.',
    };
  }

  const levels: LiquidityLevel[] = [];
  const dSwings = findSwingPoints(daily.slice(-45), 2);
  const h4Swings = findSwingPoints(fourHour.slice(-60), 2);

  for (const s of dSwings.slice(-4)) {
    levels.push({
      id: `1D-LIQ-${s.time}`,
      timeframe: '1D',
      side: s.kind === 'low' ? 'Sell-Side Liquidity' : 'Buy-Side Liquidity',
      price: s.price,
      swept: false,
      time: s.time,
    });
  }
  for (const s of h4Swings.slice(-4)) {
    levels.push({
      id: `4H-LIQ-${s.time}`,
      timeframe: '4H',
      side: s.kind === 'low' ? 'Sell-Side Liquidity' : 'Buy-Side Liquidity',
      price: s.price,
      swept: false,
      time: s.time,
    });
  }

  if (bias !== 'Bullish' && bias !== 'Bearish') {
    return {
      levels,
      state: 'Waiting',
      detail: 'Liquidity pools mapped; awaiting Weekly directional bias.',
    };
  }

  const recentBars = fourHour.slice(-16);
  const targetSide = bias === 'Bullish' ? 'Sell-Side Liquidity' : 'Buy-Side Liquidity';
  const relevantPools = levels.filter((l) => l.side === targetSide);

  let sweptLevel: LiquidityLevel | null = null;
  for (const pool of relevantPools) {
    for (const bar of recentBars) {
      if (bar.time <= pool.time) continue;
      if (bias === 'Bullish' && bar.low < pool.price && bar.close > pool.price) {
        pool.swept = true;
        sweptLevel = pool;
        break;
      }
      if (bias === 'Bearish' && bar.high > pool.price && bar.close < pool.price) {
        pool.swept = true;
        sweptLevel = pool;
        break;
      }
    }
  }

  if (sweptLevel) {
    return {
      levels,
      state: 'Passed',
      detail: `${sweptLevel.timeframe} ${sweptLevel.side} at ${sweptLevel.price.toFixed(4)} swept with wick rejection.`,
    };
  }

  return {
    levels,
    state: 'Waiting',
    detail: `Waiting for ${targetSide} sweep & rejection on 4H/Daily levels.`,
  };
}

function detect4hStructureAndEma(
  fourHour: Candle[],
  bias: AoiBias,
): {
  structureState: ConditionState;
  structureDetail: string;
  emaState: ConditionState;
  emaDetail: string;
  reversalState: ConditionState;
  reversalDetail: string;
  events: StructureEvent[];
} {
  if (fourHour.length < 55) {
    return {
      structureState: 'Not available',
      structureDetail: 'Insufficient 4H bars (need >= 55 candles).',
      emaState: 'Not available',
      emaDetail: 'Insufficient 4H bars for 20/50 EMA evaluation.',
      reversalState: 'Not available',
      reversalDetail: 'Insufficient 4H bars for reversal candle evaluation.',
      events: [],
    };
  }

  if (bias !== 'Bullish' && bias !== 'Bearish') {
    return {
      structureState: 'Waiting',
      structureDetail: 'Awaiting clear Weekly bias before qualifying 4H execution zone.',
      emaState: 'Waiting',
      emaDetail: 'Awaiting clear Weekly bias for 4H EMA rejection.',
      reversalState: 'Waiting',
      reversalDetail: 'Awaiting Weekly bias & AOI arrival.',
      events: [],
    };
  }

  const closes = fourHour.map((c) => c.close);
  const ema20 = computeEma(closes, 20);
  const ema50 = computeEma(closes, 50);
  const atr = computeAtr(fourHour, 14) || closes[closes.length - 1] * 0.004;
  const events: StructureEvent[] = [];

  // Consolidation + Breakout/Retest detection on last 28 4H bars
  const window = fourHour.slice(-28);
  const consolidationSlice = window.slice(0, 16);
  const consHigh = Math.max(...consolidationSlice.map((c) => c.high));
  const consLow = Math.min(...consolidationSlice.map((c) => c.low));
  const consRange = consHigh - consLow;
  const recentAction = window.slice(16);

  let structureState: ConditionState = 'Waiting';
  let structureDetail = 'Monitoring 4H consolidation box for breakout and retest.';

  const tightEnough = consRange <= atr * 4.5;
  if (bias === 'Bullish') {
    const brokeOut = recentAction.some((c) => c.close > consHigh);
    const retested =
      brokeOut &&
      recentAction.slice(-6).some((c) => c.low <= consHigh + atr * 0.35 && c.close >= consHigh - atr * 0.25);
    if (tightEnough && retested) {
      structureState = 'Passed';
      structureDetail = `4H consolidation breakout above ${consHigh.toFixed(4)} followed by valid retest.`;
      events.push({
        time: recentAction[recentAction.length - 1].time,
        timeframe: '4H',
        label: '4H Breakout/Retest',
        direction: 'Bullish',
        price: consHigh,
      });
    } else if (brokeOut) {
      structureState = 'Waiting';
      structureDetail = `4H breakout above ${consHigh.toFixed(4)} printed; waiting for retest pullback.`;
    }
  } else {
    const brokeOut = recentAction.some((c) => c.close < consLow);
    const retested =
      brokeOut &&
      recentAction.slice(-6).some((c) => c.high >= consLow - atr * 0.35 && c.close <= consLow + atr * 0.25);
    if (tightEnough && retested) {
      structureState = 'Passed';
      structureDetail = `4H consolidation breakdown below ${consLow.toFixed(4)} followed by valid retest.`;
      events.push({
        time: recentAction[recentAction.length - 1].time,
        timeframe: '4H',
        label: '4H Breakdown/Retest',
        direction: 'Bearish',
        price: consLow,
      });
    } else if (brokeOut) {
      structureState = 'Waiting';
      structureDetail = `4H breakdown below ${consLow.toFixed(4)} printed; waiting for retest rally.`;
    }
  }

  // EMA Rejection check on last 5 4H candles
  const last5 = fourHour.slice(-5);
  let emaState: ConditionState = 'Waiting';
  let emaDetail = 'Price has not yet rejected off 4H 20/50 EMA zone.';

  for (let idx = fourHour.length - 5; idx < fourHour.length; idx++) {
    const c = fourHour[idx];
    const e20 = ema20[idx];
    const e50 = ema50[idx];
    const emaUpper = Math.max(e20, e50) + atr * 0.2;
    const emaLower = Math.min(e20, e50) - atr * 0.2;

    if (bias === 'Bullish') {
      if (c.low <= emaUpper && c.close > Math.min(e20, e50)) {
        emaState = 'Passed';
        emaDetail = `4H bullish rejection off EMA zone (${e20.toFixed(4)} / ${e50.toFixed(4)}).`;
        break;
      }
    } else {
      if (c.high >= emaLower && c.close < Math.max(e20, e50)) {
        emaState = 'Passed';
        emaDetail = `4H bearish rejection off EMA zone (${e20.toFixed(4)} / ${e50.toFixed(4)}).`;
        break;
      }
    }
  }

  // Reversal candle check on last 3 4H candles (Pin bar or Engulfing)
  let reversalState: ConditionState = 'Waiting';
  let reversalDetail = 'Waiting for 4H reversal candle (pin bar or engulfing) confirmation.';
  for (let i = Math.max(1, last5.length - 3); i < last5.length; i++) {
    const prev = last5[i - 1];
    const curr = last5[i];
    const body = Math.abs(curr.close - curr.open);
    const range = Math.max(curr.high - curr.low, 1e-9);
    const lowerWick = Math.min(curr.open, curr.close) - curr.low;
    const upperWick = curr.high - Math.max(curr.open, curr.close);

    if (bias === 'Bullish') {
      const isPinBar = lowerWick >= body * 1.8 && lowerWick / range >= 0.45 && curr.close >= curr.open;
      const isEngulfing =
        prev.close < prev.open &&
        curr.close > curr.open &&
        curr.close > prev.open &&
        curr.open <= prev.close;
      if (isPinBar || isEngulfing) {
        reversalState = 'Passed';
        reversalDetail = isEngulfing
          ? '4H bullish engulfing reversal candle confirmed.'
          : '4H bullish pin bar rejection candle confirmed.';
        break;
      }
    } else {
      const isPinBar = upperWick >= body * 1.8 && upperWick / range >= 0.45 && curr.close <= curr.open;
      const isEngulfing =
        prev.close > prev.open &&
        curr.close < curr.open &&
        curr.close < prev.open &&
        curr.open >= prev.close;
      if (isPinBar || isEngulfing) {
        reversalState = 'Passed';
        reversalDetail = isEngulfing
          ? '4H bearish engulfing reversal candle confirmed.'
          : '4H bearish pin bar rejection candle confirmed.';
        break;
      }
    }
  }

  return {
    structureState,
    structureDetail,
    emaState,
    emaDetail,
    reversalState,
    reversalDetail,
    events,
  };
}

function detect30mBos(
  thirtyMin: Candle[],
  bias: AoiBias,
): {
  state: ConditionState;
  detail: string;
  events: StructureEvent[];
} {
  if (thirtyMin.length < 30) {
    return {
      state: 'Not available',
      detail: 'Insufficient 30M candles to confirm Break of Structure.',
      events: [],
    };
  }

  if (bias !== 'Bullish' && bias !== 'Bearish') {
    return {
      state: 'Waiting',
      detail: '30M BOS confirmation gated by Weekly directional bias.',
      events: [],
    };
  }

  const recent = thirtyMin.slice(-48);
  const swings = findSwingPoints(recent.slice(0, -2), 2);
  const latestBars = recent.slice(-8);
  const events: StructureEvent[] = [];

  if (bias === 'Bullish') {
    const swingHighs = swings.filter((s) => s.kind === 'high');
    const targetSwing = swingHighs[swingHighs.length - 1];
    if (!targetSwing) {
      return {
        state: 'Waiting',
        detail: 'No clear 30M swing high available to break.',
        events,
      };
    }
    const bosBar = latestBars.find((b) => b.time > targetSwing.time && b.close > targetSwing.price);
    if (bosBar) {
      events.push({
        time: bosBar.time,
        timeframe: '30M',
        label: '30M Bullish BOS',
        direction: 'Bullish',
        price: targetSwing.price,
      });
      return {
        state: 'Passed',
        detail: `30M candle closed above swing high ${targetSwing.price.toFixed(4)} confirming bullish BOS.`,
        events,
      };
    }
    return {
      state: 'Waiting',
      detail: `Waiting for 30M close above ${targetSwing.price.toFixed(4)} to confirm BOS.`,
      events,
    };
  } else {
    const swingLows = swings.filter((s) => s.kind === 'low');
    const targetSwing = swingLows[swingLows.length - 1];
    if (!targetSwing) {
      return {
        state: 'Waiting',
        detail: 'No clear 30M swing low available to break.',
        events,
      };
    }
    const bosBar = latestBars.find((b) => b.time > targetSwing.time && b.close < targetSwing.price);
    if (bosBar) {
      events.push({
        time: bosBar.time,
        timeframe: '30M',
        label: '30M Bearish BOS',
        direction: 'Bearish',
        price: targetSwing.price,
      });
      return {
        state: 'Passed',
        detail: `30M candle closed below swing low ${targetSwing.price.toFixed(4)} confirming bearish BOS.`,
        events,
      };
    }
    return {
      state: 'Waiting',
      detail: `Waiting for 30M close below ${targetSwing.price.toFixed(4)} to confirm BOS.`,
      events,
    };
  }
}

function buildTradePlan(
  bias: AoiBias,
  currentPrice: number,
  pipSize: number,
  precision: number,
  activeZone: AoiZone | null,
  daily: Candle[],
  fourHour: Candle[],
): AoiTradePlan | null {
  if ((bias !== 'Bullish' && bias !== 'Bearish') || fourHour.length < 10 || daily.length < 10) {
    return null;
  }

  const h4Atr = computeAtr(fourHour, 14) || currentPrice * 0.004;
  const recentLow = Math.min(...fourHour.slice(-12).map((c) => c.low));
  const recentHigh = Math.max(...fourHour.slice(-12).map((c) => c.high));

  const round = (n: number) => Number(n.toFixed(precision));

  if (bias === 'Bullish') {
    const entry = round(currentPrice);
    const zoneFloor = activeZone ? Math.min(activeZone.low, recentLow) : recentLow;
    const stopLoss = round(Math.min(zoneFloor - h4Atr * 0.35, entry - h4Atr * 1.2));
    const risk = Math.max(entry - stopLoss, pipSize * 5);
    const takeProfit1 = round(entry + risk * 2.0);
    const opposingHigh = Math.max(...daily.slice(-30).map((c) => c.high));
    const takeProfit2 = round(Math.max(entry + risk * 3.2, opposingHigh));
    const stopDistancePips = Number((risk / pipSize).toFixed(1));
    return {
      direction: 'Buy',
      entry,
      stopLoss,
      takeProfit1,
      takeProfit2,
      stopDistancePips,
      riskReward1: Number(((takeProfit1 - entry) / risk).toFixed(2)),
      riskReward2: Number(((takeProfit2 - entry) / risk).toFixed(2)),
    };
  } else {
    const entry = round(currentPrice);
    const zoneCeiling = activeZone ? Math.max(activeZone.high, recentHigh) : recentHigh;
    const stopLoss = round(Math.max(zoneCeiling + h4Atr * 0.35, entry + h4Atr * 1.2));
    const risk = Math.max(stopLoss - entry, pipSize * 5);
    const takeProfit1 = round(entry - risk * 2.0);
    const opposingLow = Math.min(...daily.slice(-30).map((c) => c.low));
    const takeProfit2 = round(Math.min(entry - risk * 3.2, opposingLow));
    const stopDistancePips = Number((risk / pipSize).toFixed(1));
    return {
      direction: 'Sell',
      entry,
      stopLoss,
      takeProfit1,
      takeProfit2,
      stopDistancePips,
      riskReward1: Number(((entry - takeProfit1) / risk).toFixed(2)),
      riskReward2: Number(((entry - takeProfit2) / risk).toFixed(2)),
    };
  }
}

export interface MultiTimeframeInput {
  symbol: string;
  weekly: Candle[];
  daily: Candle[];
  fourHour: Candle[];
  thirtyMin: Candle[];
  dataStatus: FeedStatus;
  unavailableReason?: string;
}

export function analyzeAoiSetup(input: MultiTimeframeInput): AoiAnalysisResult {
  const inst = getInstrument(input.symbol);
  const pipSize = inst?.pipSize ?? 0.0001;
  const precision = inst?.pricePrecision ?? 5;
  const nowIso = new Date().toISOString();

  if (input.dataStatus === 'unavailable' || input.daily.length === 0) {
    const naConditions: AoiConditionResult[] = [
      { key: 'weeklyTrend', label: 'Weekly trend alignment', timeframe: '1W', mandatory: true, state: 'Not available', detail: 'Market feed unavailable.' },
      { key: 'dailyAoi', label: 'Daily AOI validity & pullback', timeframe: '1D', mandatory: true, state: 'Not available', detail: 'Market feed unavailable.' },
      { key: 'liquiditySweep', label: 'Liquidity grab / level rejection', timeframe: '4H', mandatory: true, state: 'Not available', detail: 'Market feed unavailable.' },
      { key: 'fourHourStructure', label: '4H consolidation & breakout/retest', timeframe: '4H', mandatory: true, state: 'Not available', detail: 'Market feed unavailable.' },
      { key: 'emaConfirmation', label: '4H EMA rejection', timeframe: '4H', mandatory: true, state: 'Not available', detail: 'Market feed unavailable.' },
      { key: 'reversalCandle', label: '4H reversal candle', timeframe: '4H', mandatory: true, state: 'Not available', detail: 'Market feed unavailable.' },
      { key: 'thirtyMinBos', label: '30M Break of Structure (BOS)', timeframe: '30M', mandatory: true, state: 'Not available', detail: 'Market feed unavailable.' },
    ];
    return {
      symbol: input.symbol,
      evaluatedAt: nowIso,
      dataStatus: 'unavailable',
      unavailableReason: input.unavailableReason ?? 'Upstream market data unavailable.',
      bias: 'Unavailable',
      classification: 'Data Unavailable',
      score: 0,
      scoreCappedByGate: true,
      currentPrice: null,
      conditions: naConditions,
      zones: [],
      liquidityLevels: [],
      structureEvents: [],
      tradePlan: null,
      summary: input.unavailableReason ?? 'Cannot evaluate AOI setup without live or delayed historical candles.',
    };
  }

  const latestCandle =
    input.thirtyMin[input.thirtyMin.length - 1] ??
    input.fourHour[input.fourHour.length - 1] ??
    input.daily[input.daily.length - 1];
  const currentPrice = latestCandle.close;

  const weeklyRes = detectWeeklyBias(input.weekly);
  const dailyRes = detectDailyAois(input.daily, input.weekly, currentPrice, pipSize, weeklyRes.bias);
  const liqRes = detectLiquiditySweep(input.fourHour, input.daily, weeklyRes.bias);
  const h4Res = detect4hStructureAndEma(input.fourHour, weeklyRes.bias);
  const m30Res = detect30mBos(input.thirtyMin, weeklyRes.bias);

  const conditions: AoiConditionResult[] = [
    {
      key: 'weeklyTrend',
      label: 'Weekly trend alignment',
      timeframe: '1W',
      mandatory: true,
      state: weeklyRes.state,
      detail: weeklyRes.detail,
    },
    {
      key: 'dailyAoi',
      label: 'Daily AOI validity & pullback',
      timeframe: '1D',
      mandatory: true,
      state: dailyRes.state,
      detail: dailyRes.detail,
    },
    {
      key: 'liquiditySweep',
      label: 'Liquidity grab / level rejection',
      timeframe: '4H',
      mandatory: true,
      state: liqRes.state,
      detail: liqRes.detail,
    },
    {
      key: 'fourHourStructure',
      label: '4H consolidation & breakout/retest',
      timeframe: '4H',
      mandatory: true,
      state: h4Res.structureState,
      detail: h4Res.structureDetail,
    },
    {
      key: 'emaConfirmation',
      label: '4H EMA rejection',
      timeframe: '4H',
      mandatory: true,
      state: h4Res.emaState,
      detail: h4Res.emaDetail,
    },
    {
      key: 'reversalCandle',
      label: '4H reversal candle',
      timeframe: '4H',
      mandatory: true,
      state: h4Res.reversalState,
      detail: h4Res.reversalDetail,
    },
    {
      key: 'thirtyMinBos',
      label: '30M Break of Structure (BOS)',
      timeframe: '30M',
      mandatory: true,
      state: m30Res.state,
      detail: m30Res.detail,
    },
  ];

  const weights: Record<AoiConditionResult['key'], number> = {
    weeklyTrend: 20,
    dailyAoi: 20,
    liquiditySweep: 15,
    fourHourStructure: 15,
    emaConfirmation: 10,
    reversalCandle: 10,
    thirtyMinBos: 10,
  };

  let rawScore = 0;
  for (const c of conditions) {
    if (c.state === 'Passed') rawScore += weights[c.key];
    else if (c.state === 'Waiting') rawScore += Math.round(weights[c.key] * 0.25);
  }

  const allPassed = conditions.every((c) => c.state === 'Passed');
  const anyFailed = conditions.some((c) => c.state === 'Failed');
  const anyNotAvailable = conditions.some((c) => c.state === 'Not available');
  const passedCount = conditions.filter((c) => c.state === 'Passed').length;

  // Mandatory Condition Gate: NEVER mark Confirmed unless ALL 7 conditions Passed
  let classification: SetupClassification;
  let scoreCappedByGate = false;

  if (allPassed) {
    classification = 'Confirmed';
  } else if (anyFailed || anyNotAvailable || passedCount < 3) {
    classification = 'Incomplete';
    if (rawScore >= 75) {
      rawScore = 74;
      scoreCappedByGate = true;
    }
  } else {
    classification = 'Developing';
    if (rawScore >= 85) {
      rawScore = 84;
      scoreCappedByGate = true;
    }
  }

  const tradePlan = buildTradePlan(
    weeklyRes.bias,
    currentPrice,
    pipSize,
    precision,
    dailyRes.activeZone,
    input.daily,
    input.fourHour,
  );

  const missingLabels = conditions.filter((c) => c.state !== 'Passed').map((c) => c.label);
  const summary = allPassed
    ? `All 7 mandatory AOI swing conditions passed for ${weeklyRes.bias} execution.`
    : `${passedCount}/7 mandatory conditions passed. Missing or waiting: ${missingLabels.join(', ')}.`;

  return {
    symbol: input.symbol,
    evaluatedAt: nowIso,
    dataStatus: input.dataStatus,
    bias: weeklyRes.bias,
    classification,
    score: rawScore,
    scoreCappedByGate,
    currentPrice,
    conditions,
    zones: dailyRes.zones,
    liquidityLevels: liqRes.levels,
    structureEvents: [...weeklyRes.events, ...h4Res.events, ...m30Res.events],
    tradePlan,
    summary,
  };
}
