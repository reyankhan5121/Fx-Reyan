import { Activity, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { INSTRUMENTS } from '../domain/instruments';
import type { PsychologyLog } from '../domain/types';

interface PsychologyViewProps {
  logs: PsychologyLog[];
  onAddLog: (log: PsychologyLog) => void;
  onDeleteLog: (id: string) => void;
}

export function PsychologyView({ logs, onAddLog, onDeleteLog }: PsychologyViewProps) {
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [symbol, setSymbol] = useState('EURUSD');
  const [patienceScore, setPatienceScore] = useState(8);
  const [adherenceScore, setAdherenceScore] = useState(9);
  const [notes, setNotes] = useState('');

  const [flags, setFlags] = useState({
    earlyEntry: false,
    revengeTrading: false,
    overtrading: false,
    fomo: false,
    ruleViolation: false,
    emotionalDecision: false,
    missedSetup: false,
  });

  const [preTrade, setPreTrade] = useState({
    weeklyBiasConfirmed: true,
    insideDailyAoi: true,
    liquiditySwept: true,
    fourHourRetestValid: true,
    thirtyMinBosPrinted: true,
    riskWithinPlan: true,
    calmMentalState: true,
  });

  const [postTrade, setPostTrade] = useState({
    followedEntryRules: true,
    respectedStopLoss: true,
    managedTakeProfitPerPlan: true,
    journaledWithScreenshots: true,
  });

  const stats = useMemo(() => {
    if (logs.length === 0) {
      return {
        avgAdherence: 0,
        avgPatience: 0,
        cleanDays: 0,
        counts: {
          earlyEntry: 0,
          revengeTrading: 0,
          overtrading: 0,
          fomo: 0,
          ruleViolation: 0,
          emotionalDecision: 0,
          missedSetup: 0,
        },
      };
    }
    const avgAdherence = Number(
      (logs.reduce((s, l) => s + l.adherenceScore, 0) / logs.length).toFixed(1),
    );
    const avgPatience = Number(
      (logs.reduce((s, l) => s + l.patienceScore, 0) / logs.length).toFixed(1),
    );
    const counts = {
      earlyEntry: logs.filter((l) => l.flags.earlyEntry).length,
      revengeTrading: logs.filter((l) => l.flags.revengeTrading).length,
      overtrading: logs.filter((l) => l.flags.overtrading).length,
      fomo: logs.filter((l) => l.flags.fomo).length,
      ruleViolation: logs.filter((l) => l.flags.ruleViolation).length,
      emotionalDecision: logs.filter((l) => l.flags.emotionalDecision).length,
      missedSetup: logs.filter((l) => l.flags.missedSetup).length,
    };
    const cleanDays = logs.filter((l) => !Object.values(l.flags).some(Boolean)).length;
    return { avgAdherence, avgPatience, cleanDays, counts };
  }, [logs]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onAddLog({
      id: `psy-${Date.now()}`,
      date,
      symbol,
      patienceScore,
      adherenceScore,
      flags: { ...flags },
      preTradeChecklist: { ...preTrade },
      postTradeChecklist: { ...postTrade },
      notes: notes.trim(),
    });
    setNotes('');
    setFlags({
      earlyEntry: false,
      revengeTrading: false,
      overtrading: false,
      fomo: false,
      ruleViolation: false,
      emotionalDecision: false,
      missedSetup: false,
    });
  };

  return (
    <div className="space-y-6">
      {/* Discipline Overview Metrics */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-[#0D1118] border border-white/[0.08]">
          <div className="text-xs text-slate-400">Strategy Adherence</div>
          <div className="mt-1 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
            {stats.avgAdherence} / 10
          </div>
          <div className="text-[11px] text-slate-500 mt-1">{logs.length} sessions logged</div>
        </div>
        <div className="p-4 rounded-xl bg-[#0D1118] border border-white/[0.08]">
          <div className="text-xs text-slate-400">Patience Index</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#F3E3AD] tabular-nums">
            {stats.avgPatience} / 10
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Waiting for AOI & 30M BOS</div>
        </div>
        <div className="p-4 rounded-xl bg-[#0D1118] border border-white/[0.08]">
          <div className="text-xs text-slate-400">Zero-Violation Sessions</div>
          <div className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
            {stats.cleanDays} / {logs.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Flawless execution days</div>
        </div>
        <div className="p-4 rounded-xl bg-[#0D1118] border border-white/[0.08]">
          <div className="text-xs text-slate-400">Primary Leak</div>
          <div className="mt-1 font-mono text-base font-bold text-red-400">
            {(() => {
              const entries = Object.entries(stats.counts).sort((a, b) => b[1] - a[1]);
              return entries[0] && entries[0][1] > 0 ? `${entries[0][0]} (${entries[0][1]}x)` : 'None Logged';
            })()}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Behavioral frequency</div>
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Checklists & Logger Form */}
        <section className="xl:col-span-6 p-5 rounded-xl bg-[#0D1118] border border-white/[0.08]">
          <div className="flex items-center gap-2 pb-3 border-b border-white/[0.08] mb-4">
            <Activity className="w-4 h-4 text-[#D4AF37]" />
            <h2 className="font-display text-base font-semibold text-white">
              Pre-Trade & Post-Trade Discipline Check
            </h2>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label htmlFor="psy-date" className="block text-slate-400 mb-1">Date</label>
                <input
                  id="psy-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white font-mono"
                />
              </div>
              <div>
                <label htmlFor="psy-sym" className="block text-slate-400 mb-1">Market</label>
                <select
                  id="psy-sym"
                  value={symbol}
                  onChange={(e) => setSymbol(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white font-mono"
                >
                  {INSTRUMENTS.map((i) => <option key={i.symbol} value={i.symbol}>{i.symbol}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="psy-pat" className="block text-slate-400 mb-1">Patience (1-10)</label>
                <input
                  id="psy-pat"
                  type="number"
                  min="1"
                  max="10"
                  value={patienceScore}
                  onChange={(e) => setPatienceScore(Math.min(10, Math.max(1, Number(e.target.value) || 5)))}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white font-mono"
                />
              </div>
              <div>
                <label htmlFor="psy-adh" className="block text-slate-400 mb-1">Adherence (1-10)</label>
                <input
                  id="psy-adh"
                  type="number"
                  min="1"
                  max="10"
                  value={adherenceScore}
                  onChange={(e) => setAdherenceScore(Math.min(10, Math.max(1, Number(e.target.value) || 5)))}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-3 rounded-lg bg-[#080B10] border border-white/[0.06] space-y-2">
                <div className="font-semibold text-white">Pre-Trade Checklist</div>
                {(
                  [
                    ['weeklyBiasConfirmed', 'Weekly bias confirmed'],
                    ['insideDailyAoi', 'Price inside Daily AOI'],
                    ['liquiditySwept', 'Liquidity grab / rejection'],
                    ['fourHourRetestValid', '4H consolidation & retest'],
                    ['thirtyMinBosPrinted', '30M BOS confirmed'],
                    ['riskWithinPlan', 'Risk <= 1.0% plan'],
                    ['calmMentalState', 'Calm & objective mindset'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={preTrade[key]}
                      onChange={(e) => setPreTrade((p) => ({ ...p, [key]: e.target.checked }))}
                      className="accent-[#10B981]"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>

              <div className="space-y-4">
                <div className="p-3 rounded-lg bg-[#080B10] border border-white/[0.06] space-y-2">
                  <div className="font-semibold text-white">Post-Trade Checklist</div>
                  {(
                    [
                      ['followedEntryRules', 'Followed exact entry rules'],
                      ['respectedStopLoss', 'Respected hard stop loss'],
                      ['managedTakeProfitPerPlan', 'Managed TP per plan'],
                      ['journaledWithScreenshots', 'Journaled with screenshots'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex items-center gap-2 text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={postTrade[key]}
                        onChange={(e) => setPostTrade((p) => ({ ...p, [key]: e.target.checked }))}
                        className="accent-[#10B981]"
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>

                <div className="p-3 rounded-lg bg-[#080B10] border border-red-500/20 space-y-1.5">
                  <div className="font-semibold text-red-400">Behavioral Flags</div>
                  {(
                    [
                      ['earlyEntry', 'Early entry'],
                      ['revengeTrading', 'Revenge trading'],
                      ['overtrading', 'Overtrading'],
                      ['fomo', 'FOMO'],
                      ['ruleViolation', 'Rule violation'],
                      ['emotionalDecision', 'Emotional decision'],
                      ['missedSetup', 'Missed valid setup'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex items-center gap-2 text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={flags[key]}
                        onChange={(e) => setFlags((f) => ({ ...f, [key]: e.target.checked }))}
                        className="accent-[#EF4444]"
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label htmlFor="psy-notes" className="block text-slate-400 mb-1">Reflection Notes</label>
              <textarea
                id="psy-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Document mental triggers, hesitation, or patience wins..."
                className="w-full px-3 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white"
              />
            </div>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#E1BE4C] text-[#07090D] font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Save Discipline Session</span>
            </button>
          </form>
        </section>

        {/* Discipline Trend & History */}
        <section className="xl:col-span-6 space-y-5">
          <div className="p-5 rounded-xl bg-[#0D1118] border border-white/[0.08]">
            <h3 className="font-display text-base font-semibold text-white mb-3">
              Violation Breakdown Over Time
            </h3>
            <div className="space-y-2.5 text-xs font-mono">
              {Object.entries(stats.counts).map(([k, count]) => (
                <div key={k} className="flex items-center justify-between gap-3">
                  <span className="text-slate-300 w-36 capitalize">
                    {k.replace(/([A-Z])/g, ' $1')}
                  </span>
                  <div className="flex-1 h-2 rounded-full bg-white/[0.05] overflow-hidden">
                    <div
                      className="h-full bg-red-500 rounded-full"
                      style={{
                        width: `${logs.length > 0 ? Math.min(100, (count / logs.length) * 100) : 0}%`,
                      }}
                    />
                  </div>
                  <span className="text-white w-8 text-right tabular-nums">{count}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="p-5 rounded-xl bg-[#0D1118] border border-white/[0.08] space-y-3">
            <h3 className="font-display text-base font-semibold text-white">
              Recorded Discipline Logs ({logs.length})
            </h3>
            {logs.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">No discipline logs yet.</div>
            ) : (
              <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                {logs.map((l) => {
                  const activeFlags = Object.entries(l.flags)
                    .filter(([, v]) => v)
                    .map(([k]) => k.replace(/([A-Z])/g, ' $1'));
                  return (
                    <div key={l.id} className="p-3.5 rounded-lg bg-[#080B10] border border-white/[0.06] text-xs space-y-1.5">
                      <div className="flex items-center justify-between">
                        <div className="font-mono font-semibold text-white">
                          {l.date} · {l.symbol ?? 'Session'}
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-mono text-emerald-400">Adh {l.adherenceScore}/10</span>
                          <span className="font-mono text-[#F3E3AD]">Pat {l.patienceScore}/10</span>
                          <button
                            type="button"
                            onClick={() => onDeleteLog(l.id)}
                            aria-label={`Delete log ${l.date}`}
                            className="text-red-400 hover:text-red-300 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      {activeFlags.length > 0 && (
                        <div className="text-[11px] text-red-400">
                          Flags: {activeFlags.join(' · ')}
                        </div>
                      )}
                      {l.notes && <p className="text-slate-400">{l.notes}</p>}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
