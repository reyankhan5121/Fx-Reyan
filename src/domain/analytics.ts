import type { PsychologyLog, TradeRecord } from './types';

export interface EquityPoint {
  index: number;
  date: string;
  label: string;
  cumulativeR: number;
  cumulativePnl: number;
  drawdownR: number;
}

export interface BreakdownRow {
  key: string;
  trades: number;
  wins: number;
  losses: number;
  breakevens: number;
  winRate: number;
  netR: number;
  netPnl: number;
  profitFactor: number;
  avgR: number;
}

export interface CalendarDay {
  date: string; // YYYY-MM-DD
  trades: number;
  netR: number;
  netPnl: number;
}

export interface PortfolioAnalytics {
  totalTrades: number;
  closedTrades: number;
  openTrades: number;
  winningTrades: number;
  losingTrades: number;
  breakevenTrades: number;
  winRate: number;
  averagePlannedRR: number;
  averageRealizedRR: number;
  profitFactor: number;
  netR: number;
  netPnl: number;
  maxDrawdownR: number;
  maxDrawdownPercent: number;
  averageWinR: number;
  averageLossR: number;
  expectancyR: number;
  longStats: BreakdownRow;
  shortStats: BreakdownRow;
  equityCurve: EquityPoint[];
  monthlyPerformance: BreakdownRow[];
  marketPerformance: BreakdownRow[];
  strategyPerformance: BreakdownRow[];
  rDistribution: { bucket: string; count: number; positive: boolean }[];
  calendarHeatmap: CalendarDay[];
}

function buildBreakdownRow(key: string, trades: TradeRecord[]): BreakdownRow {
  const closed = trades.filter((t) => t.result !== 'Open');
  const wins = closed.filter((t) => t.result === 'Win');
  const losses = closed.filter((t) => t.result === 'Loss');
  const breakevens = closed.filter((t) => t.result === 'Breakeven');

  const grossWinR = wins.reduce((s, t) => s + Math.max(0, t.rMultiple), 0);
  const grossLossR = Math.abs(losses.reduce((s, t) => s + Math.min(0, t.rMultiple), 0));
  const netR = closed.reduce((s, t) => s + t.rMultiple, 0);
  const netPnl = closed.reduce((s, t) => s + t.pnlMonetary, 0);
  const decisive = wins.length + losses.length;

  return {
    key,
    trades: closed.length,
    wins: wins.length,
    losses: losses.length,
    breakevens: breakevens.length,
    winRate: decisive > 0 ? Number(((wins.length / decisive) * 100).toFixed(1)) : 0,
    netR: Number(netR.toFixed(2)),
    netPnl: Number(netPnl.toFixed(2)),
    profitFactor:
      grossLossR > 0
        ? Number((grossWinR / grossLossR).toFixed(2))
        : grossWinR > 0
          ? 99.9
          : 0,
    avgR: closed.length > 0 ? Number((netR / closed.length).toFixed(2)) : 0,
  };
}

export function computePortfolioAnalytics(trades: TradeRecord[]): PortfolioAnalytics {
  const sorted = [...trades].sort((a, b) => a.entryDate.localeCompare(b.entryDate));
  const closed = sorted.filter((t) => t.result !== 'Open');
  const open = sorted.filter((t) => t.result === 'Open');

  const wins = closed.filter((t) => t.result === 'Win');
  const losses = closed.filter((t) => t.result === 'Loss');
  const breakevens = closed.filter((t) => t.result === 'Breakeven');

  const decisiveCount = wins.length + losses.length;
  const winRate = decisiveCount > 0 ? Number(((wins.length / decisiveCount) * 100).toFixed(1)) : 0;

  const grossWinR = wins.reduce((s, t) => s + Math.max(0, t.rMultiple), 0);
  const grossLossR = Math.abs(losses.reduce((s, t) => s + Math.min(0, t.rMultiple), 0));
  const netR = closed.reduce((s, t) => s + t.rMultiple, 0);
  const netPnl = closed.reduce((s, t) => s + t.pnlMonetary, 0);

  const profitFactor =
    grossLossR > 0 ? Number((grossWinR / grossLossR).toFixed(2)) : grossWinR > 0 ? 99.9 : 0;

  const averageWinR = wins.length > 0 ? Number((grossWinR / wins.length).toFixed(2)) : 0;
  const averageLossR = losses.length > 0 ? Number((grossLossR / losses.length).toFixed(2)) : 0;
  const expectancyR = closed.length > 0 ? Number((netR / closed.length).toFixed(2)) : 0;

  const averagePlannedRR =
    sorted.length > 0
      ? Number((sorted.reduce((s, t) => s + t.riskRewardPlanned, 0) / sorted.length).toFixed(2))
      : 0;
  const averageRealizedRR = expectancyR;

  // Equity curve & Max Drawdown
  let cumR = 0;
  let cumPnl = 0;
  let peakR = 0;
  let maxDrawdownR = 0;
  let peakEquity = closed[0]?.accountBalanceAtEntry ?? 100000;
  let currentEquity = peakEquity;
  let maxDrawdownPercent = 0;

  const equityCurve: EquityPoint[] = closed.map((t, idx) => {
    cumR = Number((cumR + t.rMultiple).toFixed(2));
    cumPnl = Number((cumPnl + t.pnlMonetary).toFixed(2));
    currentEquity += t.pnlMonetary;
    if (cumR > peakR) peakR = cumR;
    if (currentEquity > peakEquity) peakEquity = currentEquity;
    const ddR = Number((peakR - cumR).toFixed(2));
    if (ddR > maxDrawdownR) maxDrawdownR = ddR;
    const ddPct = peakEquity > 0 ? ((peakEquity - currentEquity) / peakEquity) * 100 : 0;
    if (ddPct > maxDrawdownPercent) maxDrawdownPercent = ddPct;
    return {
      index: idx + 1,
      date: (t.exitDate ?? t.entryDate).slice(0, 10),
      label: `${t.market} (${t.rMultiple >= 0 ? '+' : ''}${t.rMultiple.toFixed(2)}R)`,
      cumulativeR: cumR,
      cumulativePnl: cumPnl,
      drawdownR: ddR,
    };
  });

  // Groupings
  const byMonth = new Map<string, TradeRecord[]>();
  const byMarket = new Map<string, TradeRecord[]>();
  const byStrategy = new Map<string, TradeRecord[]>();
  const byDay = new Map<string, TradeRecord[]>();

  for (const t of closed) {
    const dayKey = (t.exitDate ?? t.entryDate).slice(0, 10);
    const monthKey = dayKey.slice(0, 7);
    byMonth.set(monthKey, [...(byMonth.get(monthKey) ?? []), t]);
    byMarket.set(t.market, [...(byMarket.get(t.market) ?? []), t]);
    byStrategy.set(t.strategy, [...(byStrategy.get(t.strategy) ?? []), t]);
    byDay.set(dayKey, [...(byDay.get(dayKey) ?? []), t]);
  }

  const monthlyPerformance = Array.from(byMonth.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, list]) => buildBreakdownRow(k, list));

  const marketPerformance = Array.from(byMarket.entries())
    .map(([k, list]) => buildBreakdownRow(k, list))
    .sort((a, b) => b.netR - a.netR);

  const strategyPerformance = Array.from(byStrategy.entries())
    .map(([k, list]) => buildBreakdownRow(k, list))
    .sort((a, b) => b.netR - a.netR);

  const calendarHeatmap: CalendarDay[] = Array.from(byDay.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, list]) => ({
      date,
      trades: list.length,
      netR: Number(list.reduce((s, t) => s + t.rMultiple, 0).toFixed(2)),
      netPnl: Number(list.reduce((s, t) => s + t.pnlMonetary, 0).toFixed(2)),
    }));

  const buckets = [
    { bucket: '< -1R', min: -Infinity, max: -1.01, positive: false },
    { bucket: '-1R', min: -1.01, max: -0.25, positive: false },
    { bucket: 'BE (0R)', min: -0.25, max: 0.25, positive: true },
    { bucket: '+0.3–1.5R', min: 0.25, max: 1.5, positive: true },
    { bucket: '+1.5–2.5R', min: 1.5, max: 2.5, positive: true },
    { bucket: '+2.5R+', min: 2.5, max: Infinity, positive: true },
  ];

  const rDistribution = buckets.map((b) => ({
    bucket: b.bucket,
    positive: b.positive,
    count: closed.filter((t) => t.rMultiple >= b.min && t.rMultiple < b.max).length,
  }));

  return {
    totalTrades: sorted.length,
    closedTrades: closed.length,
    openTrades: open.length,
    winningTrades: wins.length,
    losingTrades: losses.length,
    breakevenTrades: breakevens.length,
    winRate,
    averagePlannedRR,
    averageRealizedRR,
    profitFactor,
    netR: Number(netR.toFixed(2)),
    netPnl: Number(netPnl.toFixed(2)),
    maxDrawdownR: Number(maxDrawdownR.toFixed(2)),
    maxDrawdownPercent: Number(maxDrawdownPercent.toFixed(2)),
    averageWinR,
    averageLossR,
    expectancyR,
    longStats: buildBreakdownRow('Long', closed.filter((t) => t.direction === 'Buy')),
    shortStats: buildBreakdownRow('Short', closed.filter((t) => t.direction === 'Sell')),
    equityCurve,
    monthlyPerformance,
    marketPerformance,
    strategyPerformance,
    rDistribution,
    calendarHeatmap,
  };
}

export interface ReviewReportSummary {
  periodLabel: string;
  tradesRecorded: number;
  winRate: number;
  netR: number;
  netPnl: number;
  maxDrawdownR: number;
  bestTrade: TradeRecord | null;
  worstTrade: TradeRecord | null;
  ruleViolations: number;
  averageAdherence: number;
  topMistakes: { mistake: string; count: number }[];
  instrumentBreakdown: BreakdownRow[];
  strategyBreakdown: BreakdownRow[];
  improvementNotes: string[];
}

export function generatePeriodReport(
  period: 'daily' | 'weekly' | 'monthly',
  trades: TradeRecord[],
  psychLogs: PsychologyLog[],
  referenceDate: Date = new Date(),
): ReviewReportSummary {
  const refTime = referenceDate.getTime();
  const windowDays = period === 'daily' ? 1 : period === 'weekly' ? 7 : 30;
  const cutoff = refTime - windowDays * 24 * 60 * 60 * 1000;

  const filteredTrades = trades.filter((t) => {
    const ts = new Date(t.entryDate).getTime();
    return Number.isFinite(ts) && ts >= cutoff;
  });

  const filteredPsych = psychLogs.filter((p) => {
    const ts = new Date(p.date).getTime();
    return Number.isFinite(ts) && ts >= cutoff;
  });

  const analytics = computePortfolioAnalytics(filteredTrades);
  const closed = filteredTrades.filter((t) => t.result !== 'Open');

  let bestTrade: TradeRecord | null = null;
  let worstTrade: TradeRecord | null = null;
  for (const t of closed) {
    if (!bestTrade || t.rMultiple > bestTrade.rMultiple) bestTrade = t;
    if (!worstTrade || t.rMultiple < worstTrade.rMultiple) worstTrade = t;
  }

  const mistakeMap = new Map<string, number>();
  for (const t of filteredTrades) {
    for (const m of t.executionMistakes) {
      if (m.trim()) mistakeMap.set(m, (mistakeMap.get(m) ?? 0) + 1);
    }
  }

  const ruleViolations = filteredPsych.reduce((sum, p) => {
    const f = p.flags;
    return (
      sum +
      (f.earlyEntry ? 1 : 0) +
      (f.revengeTrading ? 1 : 0) +
      (f.overtrading ? 1 : 0) +
      (f.fomo ? 1 : 0) +
      (f.ruleViolation ? 1 : 0) +
      (f.emotionalDecision ? 1 : 0)
    );
  }, 0);

  const averageAdherence =
    filteredPsych.length > 0
      ? Number(
          (
            filteredPsych.reduce((s, p) => s + p.adherenceScore, 0) / filteredPsych.length
          ).toFixed(1),
        )
      : 0;

  const topMistakes = Array.from(mistakeMap.entries())
    .map(([mistake, count]) => ({ mistake, count }))
    .sort((a, b) => b.count - a.count);

  const improvementNotes: string[] = [];
  if (filteredTrades.length === 0) {
    improvementNotes.push(`No trades recorded in the last ${windowDays} day(s). Maintain patience for A+ AOI setups.`);
  } else {
    if (analytics.winRate < 45) {
      improvementNotes.push('Win rate is below 45%; verify 30M BOS and 4H liquidity sweep before execution.');
    }
    if (ruleViolations > 0) {
      improvementNotes.push(`${ruleViolations} discipline flag(s) logged. Review pre-trade checklist before order entry.`);
    }
    if (topMistakes.length > 0) {
      improvementNotes.push(`Most frequent execution leak: "${topMistakes[0].mistake}" (${topMistakes[0].count}x).`);
    }
    if (improvementNotes.length === 0) {
      improvementNotes.push('Execution discipline and risk expectancy are aligned with AOI swing rules.');
    }
  }

  const periodLabel =
    period === 'daily'
      ? `Daily Review (Last 24h)`
      : period === 'weekly'
        ? `Weekly Review (Last 7 Days)`
        : `Monthly Review (Last 30 Days)`;

  return {
    periodLabel,
    tradesRecorded: filteredTrades.length,
    winRate: analytics.winRate,
    netR: analytics.netR,
    netPnl: analytics.netPnl,
    maxDrawdownR: analytics.maxDrawdownR,
    bestTrade,
    worstTrade,
    ruleViolations,
    averageAdherence,
    topMistakes,
    instrumentBreakdown: analytics.marketPerformance,
    strategyBreakdown: analytics.strategyPerformance,
    improvementNotes,
  };
}
