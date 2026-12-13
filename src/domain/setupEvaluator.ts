import { getInstrument } from './instruments';
import type {
  AoiAnalysisResult,
  ChartDrawing,
  SetupWinEvaluation,
  SetupWinFactor,
  TradeDirection,
  TradeRecord,
} from './types';

export interface EvaluateSetupInput {
  symbol: string;
  direction: TradeDirection;
  entry: number;
  stopLoss: number;
  takeProfit: number;
  aoiAnalysis: AoiAnalysisResult | null;
  drawings: ChartDrawing[];
  historicalTrades: TradeRecord[];
}

export function evaluateTradeSetupWinChance(input: EvaluateSetupInput): SetupWinEvaluation {
  const { symbol, direction, entry, stopLoss, takeProfit, aoiAnalysis, drawings, historicalTrades } =
    input;
  const inst = getInstrument(symbol);
  const pipSize = inst?.pipSize ?? 0.0001;

  const riskDist = Math.abs(entry - stopLoss);
  const rewardDist = Math.abs(takeProfit - entry);
  const plannedRR = riskDist > 0 ? Number((rewardDist / riskDist).toFixed(2)) : 0;

  if (!aoiAnalysis || aoiAnalysis.dataStatus === 'unavailable') {
    return {
      winChancePercent: 0,
      verdict: 'Feed Unavailable',
      recommendation: 'Skip Trade',
      plannedRR,
      alignedWithWeekly: false,
      insideDrawingZone: false,
      historicalSampleSize: 0,
      historicalWinRate: null,
      factors: [
        {
          label: 'Market Data Feed',
          impact: 'Negative',
          detail: 'Cannot evaluate AOI alignment while multi-timeframe market feed is unavailable.',
        },
      ],
    };
  }

  const factors: SetupWinFactor[] = [];
  let prob = 42; // Base probability before AOI confluence

  // 1. Weekly Directional Alignment
  const expectedDir: TradeDirection | null =
    aoiAnalysis.bias === 'Bullish'
      ? 'Buy'
      : aoiAnalysis.bias === 'Bearish'
        ? 'Sell'
        : null;
  const alignedWithWeekly = expectedDir === direction;

  if (alignedWithWeekly) {
    prob += 15;
    factors.push({
      label: 'Weekly Bias Alignment',
      impact: 'Positive',
      detail: `${direction} aligns directly with Weekly ${aoiAnalysis.bias} directional structure.`,
    });
  } else if (expectedDir === null) {
    prob -= 10;
    factors.push({
      label: 'Weekly Bias Neutral',
      impact: 'Negative',
      detail: 'Weekly timeframe shows no clean directional bias; AOI swing edge is reduced.',
    });
  } else {
    prob -= 20;
    factors.push({
      label: 'Counter-Trend Risk',
      impact: 'Negative',
      detail: `${direction} opposes the Weekly ${aoiAnalysis.bias} trend. Counter-trend setups have lower follow-through.`,
    });
  }

  // 2. AOI Mandatory Conditions & 30M BOS
  const passedCount = aoiAnalysis.conditions.filter((c) => c.state === 'Passed').length;
  const anyFailed = aoiAnalysis.conditions.some((c) => c.state === 'Failed');
  const bosPassed = aoiAnalysis.conditions.find((c) => c.key === 'thirtyMinBos')?.state === 'Passed';
  const aoiPassed = aoiAnalysis.conditions.find((c) => c.key === 'dailyAoi')?.state === 'Passed';

  if (aoiAnalysis.classification === 'Confirmed' && alignedWithWeekly) {
    prob += 24;
    factors.push({
      label: '7/7 AOI Gate Passed',
      impact: 'Positive',
      detail: 'All mandatory Weekly, Daily AOI, Liquidity, 4H EMA/Reversal, and 30M BOS checks passed.',
    });
  } else {
    prob += Math.round((passedCount / 7) * 21);
    if (passedCount < 5) {
      prob -= 4;
    }
    factors.push({
      label: `AOI Gate (${passedCount}/7 Passed)`,
      impact: passedCount >= 5 && !anyFailed ? 'Positive' : aoiPassed ? 'Neutral' : 'Negative',
      detail: bosPassed
        ? `${passedCount}/7 conditions met; monitor remaining 4H/Daily filters.`
        : '30M Break of Structure (BOS) has not confirmed entry trigger yet.',
    });
  }

  // 3. Chart Drawing Zone Confluence (Rectangles, AOI boxes, Horizontal S/R, Fibonacci)
  const symbolDrawings = drawings.filter((d) => d.symbol === symbol);
  const tolerance = Math.max(riskDist * 0.25, pipSize * 12);
  let insideDrawingZone = false;

  for (const d of symbolDrawings) {
    if (d.type === 'rectangle' || d.type === 'aoi_box' || d.type === 'fibonacci') {
      const low = Math.min(d.price1, d.price2 ?? d.price1);
      const high = Math.max(d.price1, d.price2 ?? d.price1);
      if (entry >= low - tolerance * 0.25 && entry <= high + tolerance * 0.25) {
        insideDrawingZone = true;
        break;
      }
    } else if (d.type === 'horizontal') {
      if (Math.abs(entry - d.price1) <= tolerance) {
        insideDrawingZone = true;
        break;
      }
    }
  }

  if (insideDrawingZone) {
    prob += 6;
    factors.push({
      label: 'Chart Markup Confluence',
      impact: 'Positive',
      detail: 'Planned entry sits directly inside or on one of your marked chart AOI/S&R drawings.',
    });
  } else if (symbolDrawings.length === 0) {
    factors.push({
      label: 'Chart Markup Confluence',
      impact: 'Neutral',
      detail: 'No personal chart zones drawn on this symbol yet; relying on automated AOI zones.',
    });
  }

  // 4. Risk-to-Reward Profile
  if (plannedRR >= 2.0 && plannedRR <= 4.0) {
    prob += 4;
    factors.push({
      label: `Risk-to-Reward (${plannedRR}:1)`,
      impact: 'Positive',
      detail: 'Meets the 1:2 minimum AOI swing expectancy standard without overextending target.',
    });
  } else if (plannedRR < 1.5) {
    prob -= 6;
    factors.push({
      label: `Compressed R:R (${plannedRR}:1)`,
      impact: 'Negative',
      detail: 'Target is below 1.5R; requires higher win rate to maintain positive expectancy.',
    });
  } else if (plannedRR > 4.5) {
    prob -= 6;
    factors.push({
      label: `Extended Target (${plannedRR}:1)`,
      impact: 'Negative',
      detail: 'Wide take-profit distances (>4.5R) statistically reduce hit probability.',
    });
  }

  // 5. Personal Historical Journal Edge
  const closedTrades = historicalTrades.filter((t) => t.result !== 'Open');
  const relevantTrades = closedTrades.filter((t) => t.market === symbol || t.direction === direction);
  const samplePool = relevantTrades.length >= 3 ? relevantTrades : closedTrades;
  const historicalSampleSize = samplePool.length;
  let historicalWinRate: number | null = null;

  if (historicalSampleSize > 0) {
    const wins = samplePool.filter((t) => t.result === 'Win').length;
    const decisive = samplePool.filter((t) => t.result === 'Win' || t.result === 'Loss').length;
    historicalWinRate = decisive > 0 ? Number(((wins / decisive) * 100).toFixed(1)) : 0;

    if (historicalSampleSize >= 4 && historicalWinRate >= 55) {
      prob += 5;
    } else if (historicalSampleSize >= 4 && historicalWinRate < 40) {
      prob -= 6;
    }

    factors.push({
      label: 'Your Journal Track Record',
      impact: historicalWinRate >= 55 ? 'Positive' : historicalWinRate >= 40 ? 'Neutral' : 'Negative',
      detail: `${historicalWinRate}% historical win rate across ${historicalSampleSize} recorded ${
        relevantTrades.length >= 3 ? `${symbol}/${direction}` : 'portfolio'
      } trades.`,
    });
  }

  // Honest gating: never claim >92% certainty, strictly cap counter-trend & incomplete setups
  let winChancePercent = Math.max(15, Math.min(92, Math.round(prob)));
  if (!alignedWithWeekly) {
    winChancePercent = Math.min(winChancePercent, 42);
  } else if (aoiAnalysis.classification === 'Incomplete' || anyFailed || passedCount < 5) {
    winChancePercent = Math.min(winChancePercent, 74);
  } else if (aoiAnalysis.classification !== 'Confirmed') {
    winChancePercent = Math.min(winChancePercent, 84);
  }

  let verdict: SetupWinEvaluation['verdict'];
  let recommendation: SetupWinEvaluation['recommendation'];

  if (alignedWithWeekly && aoiAnalysis.classification === 'Confirmed' && plannedRR >= 1.5) {
    verdict = 'High-Conviction AOI Alignment';
    recommendation = 'Take Setup';
  } else if (alignedWithWeekly && passedCount >= 3) {
    verdict =
      winChancePercent >= 80
        ? 'High-Probability Developing Setup'
        : 'Developing — Wait for Confirmation';
    recommendation = 'Wait for Trigger';
  } else {
    verdict = 'Low Probability / Counter-Setup';
    recommendation = 'Skip Trade';
  }

  return {
    winChancePercent,
    verdict,
    recommendation,
    plannedRR,
    alignedWithWeekly,
    insideDrawingZone,
    historicalSampleSize,
    historicalWinRate,
    factors,
  };
}
