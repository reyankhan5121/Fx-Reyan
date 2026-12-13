import { evaluateTradeSetupWinChance } from './setupEvaluator';
import type {
  AoiAnalysisResult,
  ChartDrawing,
  SetupWinEvaluation,
  TradeRecord,
} from './types';

export interface HighProbabilityTradeCandidate {
  analysis: AoiAnalysisResult;
  evaluation: SetupWinEvaluation;
  passedCount: number;
}

export function selectTopHighProbabilityTrades(
  scanResults: AoiAnalysisResult[],
  drawings: ChartDrawing[],
  historicalTrades: TradeRecord[],
  minWinChance = 80,
  limit = 3,
): HighProbabilityTradeCandidate[] {
  const candidates: HighProbabilityTradeCandidate[] = [];

  for (const analysis of scanResults) {
    if (
      analysis.dataStatus === 'unavailable' ||
      !analysis.tradePlan ||
      (analysis.bias !== 'Bullish' && analysis.bias !== 'Bearish')
    ) {
      continue;
    }

    const evaluation = evaluateTradeSetupWinChance({
      symbol: analysis.symbol,
      direction: analysis.tradePlan.direction,
      entry: analysis.tradePlan.entry,
      stopLoss: analysis.tradePlan.stopLoss,
      takeProfit: analysis.tradePlan.takeProfit1,
      aoiAnalysis: analysis,
      drawings,
      historicalTrades,
    });

    if (evaluation.winChancePercent >= minWinChance) {
      candidates.push({
        analysis,
        evaluation,
        passedCount: analysis.conditions.filter((c) => c.state === 'Passed').length,
      });
    }
  }

  return candidates
    .sort((a, b) => {
      if (a.analysis.classification === 'Confirmed' && b.analysis.classification !== 'Confirmed') {
        return -1;
      }
      if (b.analysis.classification === 'Confirmed' && a.analysis.classification !== 'Confirmed') {
        return 1;
      }
      if (b.evaluation.winChancePercent !== a.evaluation.winChancePercent) {
        return b.evaluation.winChancePercent - a.evaluation.winChancePercent;
      }
      if (b.analysis.score !== a.analysis.score) {
        return b.analysis.score - a.analysis.score;
      }
      return b.passedCount - a.passedCount;
    })
    .slice(0, limit);
}
