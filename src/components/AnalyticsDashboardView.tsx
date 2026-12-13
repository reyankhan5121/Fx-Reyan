import { useMemo, useState } from 'react';
import type { PortfolioAnalytics } from '../domain/analytics';

interface AnalyticsDashboardViewProps {
  analytics: PortfolioAnalytics;
}

export function AnalyticsDashboardView({ analytics }: AnalyticsDashboardViewProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [curveMode, setCurveMode] = useState<'R' | 'USD'>('R');

  const chartPoints = useMemo(() => {
    const pts = analytics.equityCurve;
    if (pts.length === 0) return null;
    const width = 760;
    const height = 240;
    const padX = 44;
    const padY = 24;

    const values = pts.map((p) => (curveMode === 'R' ? p.cumulativeR : p.cumulativePnl));
    const minVal = Math.min(0, ...values);
    const maxVal = Math.max(1, ...values);
    const span = Math.max(1e-6, maxVal - minVal);

    const coords = pts.map((p, i) => {
      const x =
        pts.length === 1
          ? width / 2
          : padX + (i / (pts.length - 1)) * (width - padX * 2);
      const val = curveMode === 'R' ? p.cumulativeR : p.cumulativePnl;
      const y = height - padY - ((val - minVal) / span) * (height - padY * 2);
      return { x, y, val, point: p };
    });

    const zeroY = height - padY - ((0 - minVal) / span) * (height - padY * 2);
    const pathD = coords.map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x} ${c.y}`).join(' ');
    const areaD = `${pathD} L ${coords[coords.length - 1].x} ${zeroY} L ${coords[0].x} ${zeroY} Z`;

    return { width, height, padX, padY, coords, zeroY, pathD, areaD, minVal, maxVal };
  }, [analytics.equityCurve, curveMode]);

  const activePoint = hoveredIdx !== null ? chartPoints?.coords[hoveredIdx] : null;

  return (
    <div className="space-y-6">
      {/* Top 10 Core Metrics Grid */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        {[
          { label: 'Total Trades', value: `${analytics.totalTrades}`, sub: `${analytics.openTrades} open`, tone: 'text-white' },
          { label: 'Win / Loss / BE', value: `${analytics.winningTrades} / ${analytics.losingTrades} / ${analytics.breakevenTrades}`, sub: `${analytics.winRate.toFixed(1)}% win rate`, tone: 'text-emerald-400' },
          { label: 'Profit Factor', value: analytics.profitFactor.toFixed(2), sub: `Expectancy ${analytics.expectancyR >= 0 ? '+' : ''}${analytics.expectancyR.toFixed(2)}R`, tone: 'text-[#F3E3AD]' },
          { label: 'Net Performance', value: `${analytics.netR >= 0 ? '+' : ''}${analytics.netR.toFixed(2)}R`, sub: `${analytics.netPnl >= 0 ? '+' : ''}$${analytics.netPnl.toLocaleString()}`, tone: analytics.netR >= 0 ? 'text-emerald-400' : 'text-red-400' },
          { label: 'Max Drawdown', value: `-${analytics.maxDrawdownR.toFixed(2)}R`, sub: `-${analytics.maxDrawdownPercent.toFixed(2)}% equity`, tone: 'text-red-400' },
          { label: 'Avg Planned R:R', value: `1 : ${analytics.averagePlannedRR.toFixed(2)}`, sub: 'Planned risk ratio', tone: 'text-white' },
          { label: 'Avg Winning Trade', value: `+${analytics.averageWinR.toFixed(2)}R`, sub: 'Mean winner', tone: 'text-emerald-400' },
          { label: 'Avg Losing Trade', value: `-${analytics.averageLossR.toFixed(2)}R`, sub: 'Mean loser', tone: 'text-red-400' },
          { label: 'Long Performance', value: `${analytics.longStats.netR >= 0 ? '+' : ''}${analytics.longStats.netR.toFixed(2)}R`, sub: `${analytics.longStats.trades} trades · ${analytics.longStats.winRate}% WR`, tone: analytics.longStats.netR >= 0 ? 'text-emerald-400' : 'text-red-400' },
          { label: 'Short Performance', value: `${analytics.shortStats.netR >= 0 ? '+' : ''}${analytics.shortStats.netR.toFixed(2)}R`, sub: `${analytics.shortStats.trades} trades · ${analytics.shortStats.winRate}% WR`, tone: analytics.shortStats.netR >= 0 ? 'text-emerald-400' : 'text-red-400' },
        ].map((card) => (
          <div key={card.label} className="p-4 rounded-xl bg-[#0D1118] border border-white/[0.08]">
            <div className="text-[11px] text-slate-400">{card.label}</div>
            <div className={`mt-1 font-mono text-lg font-bold tabular-nums ${card.tone}`}>
              {card.value}
            </div>
            <div className="mt-1 text-[11px] font-mono text-slate-500 tabular-nums">{card.sub}</div>
          </div>
        ))}
      </section>

      {/* Interactive Equity Curve + Win/Loss R Distribution */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-8 p-5 rounded-xl bg-[#0D1118] border border-white/[0.08]">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-white">Interactive Equity Curve</h2>
              <p className="text-xs text-slate-400">
                {activePoint
                  ? `Trade #${activePoint.point.index} (${activePoint.point.date}): ${activePoint.point.label} · Cum: ${
                      curveMode === 'R'
                        ? `${activePoint.val >= 0 ? '+' : ''}${activePoint.val.toFixed(2)}R`
                        : `$${activePoint.val.toLocaleString()}`
                    }`
                  : 'Calculated strictly from closed trades in your Trade Journal.'}
              </p>
            </div>
            <div className="inline-flex rounded-lg bg-[#070A0F] p-1 border border-white/[0.08]">
              <button
                type="button"
                onClick={() => setCurveMode('R')}
                className={`px-3 py-1 rounded text-xs font-mono cursor-pointer ${
                  curveMode === 'R' ? 'bg-[#D4AF37] text-[#07090D] font-semibold' : 'text-slate-400'
                }`}
              >
                Net R
              </button>
              <button
                type="button"
                onClick={() => setCurveMode('USD')}
                className={`px-3 py-1 rounded text-xs font-mono cursor-pointer ${
                  curveMode === 'USD' ? 'bg-[#D4AF37] text-[#07090D] font-semibold' : 'text-slate-400'
                }`}
              >
                USD ($)
              </button>
            </div>
          </div>

          {!chartPoints ? (
            <div className="h-[240px] flex items-center justify-center text-xs text-slate-500">
              No closed trades recorded yet. Log closed trades to generate your equity curve.
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${chartPoints.width} ${chartPoints.height}`}
                className="w-full h-[240px]"
                role="img"
                aria-label="Portfolio Equity Curve"
              >
                <defs>
                  <linearGradient id="eqFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10B981" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#10B981" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                <line
                  x1={chartPoints.padX}
                  x2={chartPoints.width - chartPoints.padX}
                  y1={chartPoints.zeroY}
                  y2={chartPoints.zeroY}
                  stroke="rgba(255,255,255,0.12)"
                  strokeDasharray="4 4"
                />
                <path d={chartPoints.areaD} fill="url(#eqFill)" />
                <path d={chartPoints.pathD} fill="none" stroke="#10B981" strokeWidth="2.5" />
                {chartPoints.coords.map((c, idx) => (
                  <g key={c.point.index}>
                    <circle
                      cx={c.x}
                      cy={c.y}
                      r={hoveredIdx === idx ? 6 : 4}
                      fill={c.point.cumulativeR >= 0 ? '#10B981' : '#EF4444'}
                      stroke="#070A0F"
                      strokeWidth="2"
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredIdx(idx)}
                      onMouseLeave={() => setHoveredIdx(null)}
                    />
                  </g>
                ))}
              </svg>
            </div>
          )}
        </section>

        {/* R-Multiple Distribution */}
        <section className="xl:col-span-4 p-5 rounded-xl bg-[#0D1118] border border-white/[0.08]">
          <h2 className="font-display text-base font-semibold text-white">Win / Loss Distribution</h2>
          <p className="text-xs text-slate-400 mt-0.5 mb-4">Closed trade count by realized R-multiple</p>
          <div className="space-y-3">
            {analytics.rDistribution.map((b) => {
              const maxCount = Math.max(1, ...analytics.rDistribution.map((x) => x.count));
              const pct = (b.count / maxCount) * 100;
              return (
                <div key={b.bucket} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-slate-300">{b.bucket}</span>
                    <span className="text-white tabular-nums">{b.count}</span>
                  </div>
                  <div className="h-2 rounded-full bg-white/[0.05] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${b.positive ? 'bg-emerald-500' : 'bg-red-500'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Monthly Performance + Calendar Heatmap */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="p-5 rounded-xl bg-[#0D1118] border border-white/[0.08]">
          <h2 className="font-display text-base font-semibold text-white mb-4">Monthly Performance</h2>
          {analytics.monthlyPerformance.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">No monthly data yet.</div>
          ) : (
            <div className="space-y-3">
              {analytics.monthlyPerformance.map((m) => {
                const maxAbs = Math.max(
                  1,
                  ...analytics.monthlyPerformance.map((x) => Math.abs(x.netR)),
                );
                const barWidth = (Math.abs(m.netR) / maxAbs) * 100;
                return (
                  <div key={m.key} className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="text-white">{m.key}</span>
                      <span className="text-slate-400">
                        {m.trades} trades · {m.winRate}% WR
                      </span>
                      <span className={m.netR >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                        {m.netR >= 0 ? '+' : ''}
                        {m.netR.toFixed(2)}R
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-white/[0.05] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${m.netR >= 0 ? 'bg-emerald-500' : 'bg-red-500'}`}
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="p-5 rounded-xl bg-[#0D1118] border border-white/[0.08]">
          <h2 className="font-display text-base font-semibold text-white mb-4">
            Daily Execution Calendar Heatmap
          </h2>
          {analytics.calendarHeatmap.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">No closed trading days yet.</div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {analytics.calendarHeatmap.map((d) => (
                <div
                  key={d.date}
                  className={`p-3 rounded-lg border ${
                    d.netR > 0
                      ? 'bg-emerald-500/12 border-emerald-500/30'
                      : d.netR < 0
                        ? 'bg-red-500/12 border-red-500/30'
                        : 'bg-white/[0.03] border-white/[0.08]'
                  }`}
                >
                  <div className="text-[11px] font-mono text-slate-400">{d.date}</div>
                  <div
                    className={`mt-1 font-mono text-sm font-bold tabular-nums ${
                      d.netR > 0 ? 'text-emerald-400' : d.netR < 0 ? 'text-red-400' : 'text-slate-300'
                    }`}
                  >
                    {d.netR >= 0 ? '+' : ''}
                    {d.netR.toFixed(2)}R
                  </div>
                  <div className="text-[10px] font-mono text-slate-500">
                    {d.trades} trade{d.trades > 1 ? 's' : ''}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Market-wise & Strategy-wise Performance Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {[
          { title: 'Performance by Currency Pair / Market', rows: analytics.marketPerformance },
          { title: 'Performance by Strategy', rows: analytics.strategyPerformance },
        ].map((panel) => (
          <section
            key={panel.title}
            className="rounded-xl bg-[#0D1118] border border-white/[0.08] overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-white/[0.08]">
              <h2 className="font-display text-base font-semibold text-white">{panel.title}</h2>
            </div>
            {panel.rows.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">No closed trades yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.06] bg-[#080B10] font-mono text-slate-400">
                      <th className="py-2.5 px-4">Name</th>
                      <th className="py-2.5 px-3 text-right">Trades</th>
                      <th className="py-2.5 px-3 text-right">Win %</th>
                      <th className="py-2.5 px-3 text-right">PF</th>
                      <th className="py-2.5 px-4 text-right">Net R</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
                    {panel.rows.map((r) => (
                      <tr key={r.key} className="hover:bg-white/[0.02]">
                        <td className="py-2.5 px-4 font-semibold text-white">{r.key}</td>
                        <td className="py-2.5 px-3 text-right text-slate-300">{r.trades}</td>
                        <td className="py-2.5 px-3 text-right text-slate-300">{r.winRate}%</td>
                        <td className="py-2.5 px-3 text-right text-[#F3E3AD]">{r.profitFactor}</td>
                        <td
                          className={`py-2.5 px-4 text-right font-semibold ${
                            r.netR >= 0 ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          {r.netR >= 0 ? '+' : ''}
                          {r.netR.toFixed(2)}R
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
