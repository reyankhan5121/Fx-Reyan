import { AlertTriangle, CheckCircle2, Clock, Crosshair, Play, RefreshCw } from 'lucide-react';
import { Fragment, useState } from 'react';
import { getInstrument } from '../domain/instruments';
import type { AoiAnalysisResult } from '../domain/types';

interface AoiScannerViewProps {
  results: AoiAnalysisResult[];
  scanning: boolean;
  lastScanTime: string | null;
  onRunScan: (symbols: string[]) => void;
  onInspectSymbol: (symbol: string) => void;
}

const SCAN_PRESETS: { id: string; label: string; symbols: string[] }[] = [
  {
    id: 'core',
    label: 'Core Portfolio (10)',
    symbols: ['EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'USDCAD', 'XAUUSD', 'GBPJPY', 'BTCUSD', 'NAS100', 'USOIL'],
  },
  {
    id: 'majors',
    label: 'Forex Majors (7)',
    symbols: ['EURUSD', 'GBPUSD', 'USDJPY', 'USDCHF', 'AUDUSD', 'USDCAD', 'NZDUSD'],
  },
  {
    id: 'minors',
    label: 'Forex Minors (8)',
    symbols: ['EURGBP', 'EURJPY', 'EURAUD', 'GBPJPY', 'GBPAUD', 'AUDJPY', 'CADJPY', 'CHFJPY'],
  },
  {
    id: 'macro',
    label: 'Metals, Indices & Crypto (8)',
    symbols: ['XAUUSD', 'XAGUSD', 'SPX500', 'NAS100', 'BTCUSD', 'ETHUSD', 'USOIL', 'UKOIL'],
  },
];

export function AoiScannerView({
  results,
  scanning,
  lastScanTime,
  onRunScan,
  onInspectSymbol,
}: AoiScannerViewProps) {
  const [selectedPreset, setSelectedPreset] = useState<string>('core');
  const [expandedSymbol, setExpandedSymbol] = useState<string | null>(null);

  const confirmed = results.filter((r) => r.classification === 'Confirmed');
  const developing = results.filter((r) => r.classification === 'Developing');
  const incomplete = results.filter((r) => r.classification === 'Incomplete');
  const unavailable = results.filter((r) => r.classification === 'Data Unavailable');

  const activePreset = SCAN_PRESETS.find((p) => p.id === selectedPreset) ?? SCAN_PRESETS[0];

  const renderConditionCell = (state: string) => {
    if (state === 'Passed') return <span className="text-emerald-400 font-mono text-xs">Passed</span>;
    if (state === 'Failed') return <span className="text-red-400 font-mono text-xs">Failed</span>;
    if (state === 'Waiting') return <span className="text-[#D4AF37] font-mono text-xs">Waiting</span>;
    return <span className="text-slate-500 font-mono text-xs">N/A</span>;
  };

  const renderSection = (
    title: string,
    subtitle: string,
    rows: AoiAnalysisResult[],
    emptyText: string,
    accentClass: string,
  ) => (
    <section className="rounded-xl bg-[#0D1118] border border-white/[0.08] overflow-hidden">
      <div className="px-5 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className={`font-display text-base font-semibold ${accentClass}`}>
            {title} ({rows.length})
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="px-5 py-8 text-center text-xs text-slate-500">{emptyText}</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.06] text-[11px] font-mono text-slate-400 bg-[#080B10]">
                <th className="py-2.5 px-4">Market</th>
                <th className="py-2.5 px-3">Bias</th>
                <th className="py-2.5 px-3">1W</th>
                <th className="py-2.5 px-3">1D AOI</th>
                <th className="py-2.5 px-3">Liq</th>
                <th className="py-2.5 px-3">4H Struct</th>
                <th className="py-2.5 px-3">EMA</th>
                <th className="py-2.5 px-3">Reversal</th>
                <th className="py-2.5 px-3">30M BOS</th>
                <th className="py-2.5 px-3 text-right">Score</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] text-xs">
              {rows.map((r) => {
                const inst = getInstrument(r.symbol);
                const isExpanded = expandedSymbol === r.symbol;
                const getCond = (k: string) =>
                  r.conditions.find((c) => c.key === k)?.state ?? 'Not available';
                return (
                  <Fragment key={r.symbol}>
                    <tr
                      className="hover:bg-white/[0.02] transition-colors"
                    >
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => setExpandedSymbol(isExpanded ? null : r.symbol)}
                          className="text-left cursor-pointer"
                        >
                          <div className="font-mono font-semibold text-white">{r.symbol}</div>
                          <div className="text-[11px] text-slate-500">
                            {r.currentPrice !== null
                              ? r.currentPrice.toFixed(inst?.pricePrecision ?? 4)
                              : 'No Price'}{' '}
                            · {r.dataStatus.toUpperCase()}
                          </div>
                        </button>
                      </td>
                      <td className="py-3 px-3 font-mono">
                        <span
                          className={
                            r.bias === 'Bullish'
                              ? 'text-emerald-400'
                              : r.bias === 'Bearish'
                                ? 'text-red-400'
                                : 'text-slate-400'
                          }
                        >
                          {r.bias}
                        </span>
                      </td>
                      <td className="py-3 px-3">{renderConditionCell(getCond('weeklyTrend'))}</td>
                      <td className="py-3 px-3">{renderConditionCell(getCond('dailyAoi'))}</td>
                      <td className="py-3 px-3">{renderConditionCell(getCond('liquiditySweep'))}</td>
                      <td className="py-3 px-3">{renderConditionCell(getCond('fourHourStructure'))}</td>
                      <td className="py-3 px-3">{renderConditionCell(getCond('emaConfirmation'))}</td>
                      <td className="py-3 px-3">{renderConditionCell(getCond('reversalCandle'))}</td>
                      <td className="py-3 px-3">{renderConditionCell(getCond('thirtyMinBos'))}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-white">
                        {r.score}/100
                        {r.scoreCappedByGate && (
                          <div className="text-[10px] text-[#D4AF37]">Gated</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onInspectSymbol(r.symbol)}
                          className="px-3 py-1 rounded-md bg-white/[0.06] hover:bg-[#D4AF37] hover:text-[#07090D] text-white text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
                        >
                          Chart
                        </button>
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr key={`${r.symbol}-detail`} className="bg-[#080B10]">
                        <td colSpan={11} className="px-5 py-4">
                          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                            {r.conditions.map((c) => (
                              <div
                                key={c.key}
                                className="p-2.5 rounded-lg border border-white/[0.06] bg-[#0D1118]"
                              >
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className="font-semibold text-white">
                                    {c.timeframe} · {c.label}
                                  </span>
                                  {renderConditionCell(c.state)}
                                </div>
                                <p className="text-[11px] text-slate-400 mt-1">{c.detail}</p>
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );

  return (
    <div className="space-y-6">
      {/* Scanner Control Header */}
      <section className="p-5 rounded-xl bg-[#0D1118] border border-white/[0.08] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Crosshair className="w-4 h-4 text-[#D4AF37]" />
            <h2 className="font-display text-lg font-semibold text-white">
              Automated AOI Swing Scanner
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Evaluates Weekly trend, Daily AOI pullback, Liquidity sweep, 4H breakout/retest + EMA + reversal candle, and 30M BOS. Never marks Confirmed if any mandatory condition is missing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#070A0F] border border-white/[0.08]">
            {SCAN_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedPreset(p.id)}
                className={`px-3 py-1.5 rounded text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  selectedPreset === p.id
                    ? 'bg-[#D4AF37] text-[#07090D] font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={scanning}
            onClick={() => onRunScan(activePreset.symbols)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#05140E] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            {scanning ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            <span>{scanning ? 'Scanning Markets...' : 'Run Multi-Timeframe Scan'}</span>
          </button>
        </div>
      </section>

      {/* Summary Counts */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-[#0D1118] border border-white/[0.08]">
          <div className="flex items-center gap-2 text-xs text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Confirmed (7/7 Passed)</span>
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-white tabular-nums">
            {confirmed.length}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-[#0D1118] border border-white/[0.08]">
          <div className="flex items-center gap-2 text-xs text-[#D4AF37]">
            <Clock className="w-3.5 h-3.5" />
            <span>Developing (Waiting LTF)</span>
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-white tabular-nums">
            {developing.length}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-[#0D1118] border border-white/[0.08]">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Crosshair className="w-3.5 h-3.5" />
            <span>Incomplete / No Bias</span>
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-white tabular-nums">
            {incomplete.length}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-[#0D1118] border border-white/[0.08]">
          <div className="flex items-center gap-2 text-xs text-red-400">
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Data Unavailable</span>
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-white tabular-nums">
            {unavailable.length}
          </div>
          {lastScanTime && (
            <div className="text-[10px] font-mono text-slate-500 mt-1">
              Last scan: {new Date(lastScanTime).toLocaleTimeString()}
            </div>
          )}
        </div>
      </div>

      {/* Separated Confirmed vs Developing vs Incomplete Tables */}
      {renderSection(
        'Confirmed AOI Setups',
        'All 7 mandatory Weekly, Daily, 4H, and 30M conditions passed.',
        confirmed,
        'No instrument currently satisfies all 7 mandatory AOI swing conditions. Discipline means waiting.',
        'text-emerald-400',
      )}

      {renderSection(
        'Developing & Watchlist Setups',
        'Higher-timeframe bias/AOI active; waiting on 4H trigger or 30M BOS confirmation.',
        developing,
        'No developing setups in the current scan.',
        'text-[#D4AF37]',
      )}

      {renderSection(
        'Incomplete & Unavailable',
        'Missing mandatory conditions, mixed Weekly structure, or unavailable upstream data.',
        [...incomplete, ...unavailable],
        'Run a scan above to inspect market structure across instruments.',
        'text-slate-300',
      )}
    </div>
  );
}
