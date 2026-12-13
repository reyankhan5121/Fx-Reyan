import { CheckCircle2, FlaskConical, Lock, Plus, Trash2, XCircle } from 'lucide-react';
import { useState } from 'react';
import { AOI_STRATEGY_VERSIONS } from '../domain/seedData';
import type { ExperimentalStrategy } from '../domain/types';

interface StrategyLibraryViewProps {
  experimentalStrategies: ExperimentalStrategy[];
  onAddExperimental: (s: ExperimentalStrategy) => void;
  onDeleteExperimental: (id: string) => void;
}

export function StrategyLibraryView({
  experimentalStrategies,
  onAddExperimental,
  onDeleteExperimental,
}: StrategyLibraryViewProps) {
  const [tab, setTab] = useState<'core' | 'experimental'>('core');
  const [name, setName] = useState('');
  const [hypothesis, setHypothesis] = useState('');
  const [entryRules, setEntryRules] = useState('');
  const [exitRules, setExitRules] = useState('');

  const handleCreateExp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !hypothesis.trim()) return;
    onAddExperimental({
      id: `exp-${Date.now()}`,
      name: name.trim(),
      status: 'Sandbox',
      hypothesis: hypothesis.trim(),
      entryRules: entryRules.trim() || 'Pending backtest definition',
      exitRules: exitRules.trim() || 'Pending backtest definition',
      sampleSize: 0,
      notes: 'Experimental only — never mix with AOI Swing v1.4 live capital.',
      createdAt: new Date().toISOString(),
    });
    setName('');
    setHypothesis('');
    setEntryRules('');
    setExitRules('');
  };

  return (
    <div className="space-y-6">
      {/* Header & Core vs Experimental Isolation Switch */}
      <div className="p-5 rounded-xl bg-[#0D1118] border border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-white">
            Institutional Strategy Playbook
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Primary AOI Swing v1.4 rules are locked against emotional edits. Experimental ideas remain strictly isolated.
          </p>
        </div>

        <div className="inline-flex rounded-lg bg-[#070A0F] p-1 border border-white/[0.08]">
          <button
            type="button"
            onClick={() => setTab('core')}
            className={`px-4 py-1.5 rounded text-xs font-semibold cursor-pointer ${
              tab === 'core' ? 'bg-[#D4AF37] text-[#07090D]' : 'text-slate-400 hover:text-white'
            }`}
          >
            AOI Swing v1.4 (Primary)
          </button>
          <button
            type="button"
            onClick={() => setTab('experimental')}
            className={`px-4 py-1.5 rounded text-xs font-semibold cursor-pointer ${
              tab === 'experimental' ? 'bg-[#D4AF37] text-[#07090D]' : 'text-slate-400 hover:text-white'
            }`}
          >
            Experimental Sandbox ({experimentalStrategies.length})
          </button>
        </div>
      </div>

      {tab === 'core' ? (
        <div className="space-y-6">
          {/* Timeframe Hierarchy & Immutable Entry Checklist */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 p-5 rounded-xl bg-[#0D1118] border border-white/[0.08] space-y-4">
              <h3 className="font-display text-base font-semibold text-white">
                01. Multi-Timeframe Entry Checklist (All 7 Mandatory)
              </h3>
              <ol className="space-y-3 text-xs">
                {[
                  { tf: '1W', rule: 'Weekly Market Structure', desc: 'Identify clear HH/HL (Bullish) or LH/LL (Bearish) directional bias above/below 50 EMA.' },
                  { tf: '1D', rule: 'Daily Area of Interest (AOI)', desc: 'Mark significant Daily order block / supply-demand zone aligned with Weekly bias; wait for pullback inside AOI.' },
                  { tf: '1W/1D', rule: 'Liquidity Grab / Sweep', desc: 'Price must sweep opposing buy-side or sell-side resting liquidity and reject back inside the level.' },
                  { tf: '4H', rule: 'Consolidation & Breakout/Retest', desc: '4H execution zone forms tight accumulation/distribution followed by impulsive break & retest.' },
                  { tf: '4H', rule: '20/50 EMA Rejection', desc: 'Dynamic EMA zone rejects price cleanly in the direction of the Weekly bias.' },
                  { tf: '4H', rule: 'Reversal Candle Confirmation', desc: 'Confirmed bullish/bearish pin bar or engulfing candle closing in trend direction.' },
                  { tf: '30M', rule: 'Lower-Timeframe Break of Structure (BOS)', desc: '30M candle body closes beyond the opposing micro-swing structure. Never front-run!' },
                ].map((item, idx) => (
                  <li key={item.rule} className="p-3 rounded-lg bg-[#080B10] border border-white/[0.06] flex gap-3">
                    <span className="font-mono text-[#D4AF37] font-bold shrink-0">0{idx + 1}</span>
                    <div>
                      <div className="font-semibold text-white">
                        {item.tf} · {item.rule}
                      </div>
                      <p className="text-slate-400 mt-0.5">{item.desc}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            {/* Exit & Risk Management + Immutable Rules */}
            <section className="lg:col-span-5 space-y-6">
              <div className="p-5 rounded-xl bg-[#0D1118] border border-white/[0.08] space-y-3">
                <h3 className="font-display text-base font-semibold text-white">
                  02. Exit & Risk Management Protocol
                </h3>
                <ul className="space-y-2 text-xs text-slate-300">
                  <li>• Standard risk per setup: 0.50% to 1.00% of account equity (max 2.00% combined correlated exposure).</li>
                  <li>• Stop Loss: Placed strictly beyond the 4H liquidity sweep wick + ATR buffer. Never widen a stop once placed.</li>
                  <li>• Take Profit 1: Minimum 2.0R at nearest opposing 4H liquidity pool (move SL to breakeven at +1.2R structural shift).</li>
                  <li>• Take Profit 2: Weekly / Daily structural opposing AOI (3.0R+).</li>
                </ul>
              </div>

              <div className="p-5 rounded-xl bg-[#0D1118] border border-red-500/25 space-y-3">
                <div className="flex items-center gap-2 text-red-400">
                  <Lock className="w-4 h-4" />
                  <h3 className="font-display text-sm font-semibold">
                    Rules Never Changed Without 50+ New Backtested Trades
                  </h3>
                </div>
                <ul className="space-y-1.5 text-xs text-slate-300">
                  <li>1. Never counter-trade the Weekly structural trend.</li>
                  <li>2. Never enter an AOI without waiting for 30M BOS candle close.</li>
                  <li>3. Never risk more than 1.0% on a single position or move SL further away.</li>
                  <li>4. Never trade during high-impact central bank rate releases (CPI/FOMC) within 30m.</li>
                </ul>
              </div>
            </section>
          </div>

          {/* Valid vs Invalid Setup Visual Schematics */}
          <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="p-5 rounded-xl bg-[#0D1118] border border-emerald-500/25 space-y-3">
              <div className="flex items-center gap-2 text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
                <h3 className="font-display text-sm font-semibold">Valid A+ Bullish AOI Setup</h3>
              </div>
              <svg viewBox="0 0 360 150" className="w-full h-36 bg-[#070A0F] rounded-lg border border-white/[0.06]">
                <rect x="20" y="95" width="320" height="32" fill="rgba(16,185,129,0.12)" stroke="rgba(16,185,129,0.45)" strokeDasharray="4 4" />
                <text x="28" y="114" fill="#10B981" fontSize="10" fontFamily="monospace">1D BULLISH AOI</text>
                <polyline points="20,40 85,75 110,60 145,122 175,98 205,105 245,62 275,78 335,25" fill="none" stroke="#10B981" strokeWidth="2.5" />
                <circle cx="145" cy="122" r="4" fill="#D4AF37" />
                <text x="118" y="138" fill="#D4AF37" fontSize="9" fontFamily="monospace">Liq Sweep</text>
                <line x1="185" y1="78" x2="260" y2="78" stroke="#60A5FA" strokeDasharray="3 3" />
                <text x="190" y="72" fill="#60A5FA" fontSize="9" fontFamily="monospace">30M BOS</text>
              </svg>
              <p className="text-xs text-slate-400">
                Price pulls back into Daily AOI, sweeps prior low (liquidity grab), prints 4H rejection, and closes above 30M swing high before entry on retest.
              </p>
            </div>

            <div className="p-5 rounded-xl bg-[#0D1118] border border-red-500/25 space-y-3">
              <div className="flex items-center gap-2 text-red-400">
                <XCircle className="w-4 h-4" />
                <h3 className="font-display text-sm font-semibold">Invalid Setup (Missing 30M BOS / Mid-Range)</h3>
              </div>
              <svg viewBox="0 0 360 150" className="w-full h-36 bg-[#070A0F] rounded-lg border border-white/[0.06]">
                <rect x="20" y="105" width="320" height="28" fill="rgba(16,185,129,0.08)" stroke="rgba(255,255,255,0.2)" strokeDasharray="4 4" />
                <text x="28" y="123" fill="#94A3B8" fontSize="10" fontFamily="monospace">1D AOI UNTOUCHED</text>
                <polyline points="20,30 90,72 135,55 180,82 225,68 280,126" fill="none" stroke="#EF4444" strokeWidth="2.5" />
                <circle cx="180" cy="82" r="4" fill="#EF4444" />
                <text x="150" y="96" fill="#EF4444" fontSize="9" fontFamily="monospace">FOMO Entry (No AOI / No BOS)</text>
              </svg>
              <p className="text-xs text-slate-400">
                Entering mid-range before price reaches the Daily AOI or without a 30M BOS close violates mandatory rules and triggers immediate liquidity stop-out.
              </p>
            </div>
          </section>

          {/* Strategy Version History */}
          <section className="p-5 rounded-xl bg-[#0D1118] border border-white/[0.08]">
            <h3 className="font-display text-base font-semibold text-white mb-3">
              Strategy Version History
            </h3>
            <div className="divide-y divide-white/[0.06] text-xs">
              {AOI_STRATEGY_VERSIONS.map((v) => (
                <div key={v.version} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="font-mono font-semibold text-[#F3E3AD]">
                      {v.version} <span className="text-slate-500 font-normal">· {v.date}</span>
                    </div>
                    <div className="text-white mt-0.5">{v.summary}</div>
                    <div className="text-slate-400 mt-0.5">{v.changes}</div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-5 p-5 rounded-xl bg-[#0D1118] border border-white/[0.08]">
            <div className="flex items-center gap-2 mb-4">
              <FlaskConical className="w-4 h-4 text-[#D4AF37]" />
              <h3 className="font-display text-base font-semibold text-white">
                Add Experimental Hypothesis
              </h3>
            </div>
            <form onSubmit={handleCreateExp} className="space-y-3 text-xs">
              <div>
                <label htmlFor="exp-name" className="block text-slate-400 mb-1">Experiment Name</label>
                <input
                  id="exp-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white"
                />
              </div>
              <div>
                <label htmlFor="exp-hyp" className="block text-slate-400 mb-1">Hypothesis</label>
                <textarea
                  id="exp-hyp"
                  rows={2}
                  required
                  value={hypothesis}
                  onChange={(e) => setHypothesis(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white"
                />
              </div>
              <div>
                <label htmlFor="exp-entry" className="block text-slate-400 mb-1">Proposed Entry Rules</label>
                <input
                  id="exp-entry"
                  type="text"
                  value={entryRules}
                  onChange={(e) => setEntryRules(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white"
                />
              </div>
              <div>
                <label htmlFor="exp-exit" className="block text-slate-400 mb-1">Proposed Exit Rules</label>
                <input
                  id="exp-exit"
                  type="text"
                  value={exitRules}
                  onChange={(e) => setExitRules(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white"
                />
              </div>
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-[#D4AF37] text-[#07090D] font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Save to Sandbox</span>
              </button>
            </form>
          </section>

          <section className="lg:col-span-7 space-y-3">
            {experimentalStrategies.map((s) => (
              <div key={s.id} className="p-5 rounded-xl bg-[#0D1118] border border-white/[0.08] space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-display text-sm font-semibold text-white">{s.name}</h4>
                    <span className="text-[11px] font-mono text-[#D4AF37]">
                      Status: {s.status} · Sample: {s.sampleSize} trades
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteExperimental(s.id)}
                    aria-label={`Delete ${s.name}`}
                    className="p-1.5 text-red-400 hover:bg-red-500/10 rounded cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-xs text-slate-300">{s.hypothesis}</p>
                <div className="text-[11px] text-slate-400">
                  <strong className="text-slate-300">Entry:</strong> {s.entryRules} ·{' '}
                  <strong className="text-slate-300">Exit:</strong> {s.exitRules}
                </div>
              </div>
            ))}
          </section>
        </div>
      )}
    </div>
  );
}
