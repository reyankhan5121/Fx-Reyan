import { Download, Edit3, Eye, Plus, Trash2, X } from 'lucide-react';
import { useMemo, useState, type ChangeEvent } from 'react';
import { INSTRUMENTS } from '../domain/instruments';
import type {
  SetupQuality,
  Timeframe,
  TradeDirection,
  TradeRecord,
  TradeResult,
} from '../domain/types';

interface TradeJournalViewProps {
  trades: TradeRecord[];
  accountBalance: number;
  onAddTrade: (trade: TradeRecord) => void;
  onUpdateTrade: (trade: TradeRecord) => void;
  onDeleteTrade: (id: string) => void;
  externalModalOpen?: boolean;
  onCloseExternalModal?: () => void;
}

export function TradeJournalView({
  trades,
  accountBalance,
  onAddTrade,
  onUpdateTrade,
  onDeleteTrade,
  externalModalOpen = false,
  onCloseExternalModal,
}: TradeJournalViewProps) {
  const [filterMarket, setFilterMarket] = useState('All');
  const [filterStrategy, setFilterStrategy] = useState('All');
  const [filterResult, setFilterResult] = useState<'All' | TradeResult>('All');
  const [filterTimeframe, setFilterTimeframe] = useState<'All' | Timeframe>('All');
  const [filterQuality, setFilterQuality] = useState<'All' | SetupQuality>('All');
  const [filterFromDate, setFilterFromDate] = useState('');

  const [editingTrade, setEditingTrade] = useState<TradeRecord | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [inspectTrade, setInspectTrade] = useState<TradeRecord | null>(null);

  // Form fields
  const [market, setMarket] = useState('EURUSD');
  const [direction, setDirection] = useState<TradeDirection>('Buy');
  const [entryPrice, setEntryPrice] = useState('1.0800');
  const [stopLoss, setStopLoss] = useState('1.0760');
  const [takeProfit, setTakeProfit] = useState('1.0900');
  const [exitPrice, setExitPrice] = useState('');
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 16));
  const [exitDate, setExitDate] = useState('');
  const [timeframe, setTimeframe] = useState<Timeframe>('4H');
  const [strategy, setStrategy] = useState('AOI Swing v1.4');
  const [riskPercent, setRiskPercent] = useState('1.0');
  const [result, setResult] = useState<TradeResult>('Win');
  const [setupQuality, setSetupQuality] = useState<SetupQuality>('A+');
  const [mistakesInput, setMistakesInput] = useState('');
  const [psychologyNotes, setPsychologyNotes] = useState('');
  const [entryScreenshot, setEntryScreenshot] = useState<string | undefined>(undefined);
  const [exitScreenshot, setExitScreenshot] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState<string | null>(null);

  const isModalVisible = modalOpen || externalModalOpen;

  const openCreateModal = () => {
    setEditingTrade(null);
    setMarket('EURUSD');
    setDirection('Buy');
    setEntryPrice('1.0800');
    setStopLoss('1.0760');
    setTakeProfit('1.0900');
    setExitPrice('1.0900');
    setEntryDate(new Date().toISOString().slice(0, 16));
    setExitDate(new Date().toISOString().slice(0, 16));
    setTimeframe('4H');
    setStrategy('AOI Swing v1.4');
    setRiskPercent('1.0');
    setResult('Win');
    setSetupQuality('A+');
    setMistakesInput('');
    setPsychologyNotes('');
    setEntryScreenshot(undefined);
    setExitScreenshot(undefined);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (t: TradeRecord) => {
    setEditingTrade(t);
    setMarket(t.market);
    setDirection(t.direction);
    setEntryPrice(String(t.entryPrice));
    setStopLoss(String(t.stopLoss));
    setTakeProfit(String(t.takeProfit));
    setExitPrice(t.exitPrice !== null ? String(t.exitPrice) : '');
    setEntryDate(t.entryDate.slice(0, 16));
    setExitDate(t.exitDate ? t.exitDate.slice(0, 16) : '');
    setTimeframe(t.timeframe);
    setStrategy(t.strategy);
    setRiskPercent(String(t.riskPercent));
    setResult(t.result);
    setSetupQuality(t.setupQuality);
    setMistakesInput(t.executionMistakes.join(', '));
    setPsychologyNotes(t.psychologyNotes);
    setEntryScreenshot(t.entryScreenshot);
    setExitScreenshot(t.exitScreenshot);
    setFormError(null);
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    onCloseExternalModal?.();
  };

  const handleFileUpload = (
    e: ChangeEvent<HTMLInputElement>,
    setter: (val: string | undefined) => void,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setter(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const ep = Number(entryPrice);
    const sl = Number(stopLoss);
    const tp = Number(takeProfit);
    const ex = exitPrice.trim() !== '' ? Number(exitPrice) : null;
    const rp = Number(riskPercent);

    if (!Number.isFinite(ep) || !Number.isFinite(sl) || !Number.isFinite(tp) || ep <= 0 || sl <= 0 || tp <= 0) {
      setFormError('Entry, Stop Loss, and Take Profit must be positive numbers.');
      return;
    }
    if (ep === sl) {
      setFormError('Stop Loss cannot equal Entry Price.');
      return;
    }
    if (!Number.isFinite(rp) || rp <= 0) {
      setFormError('Risk % must be greater than 0.');
      return;
    }

    const riskDist = Math.abs(ep - sl);
    const rewardDist = direction === 'Buy' ? tp - ep : ep - tp;
    const plannedRR = Number(Math.max(0, rewardDist / riskDist).toFixed(2));

    let rMultiple = 0;
    if (result !== 'Open') {
      if (ex !== null && Number.isFinite(ex)) {
        const realizedMove = direction === 'Buy' ? ex - ep : ep - ex;
        rMultiple = Number((realizedMove / riskDist).toFixed(2));
      } else if (result === 'Win') {
        rMultiple = plannedRR;
      } else if (result === 'Loss') {
        rMultiple = -1;
      } else {
        rMultiple = 0;
      }
    }

    const monetaryRisk = (accountBalance * rp) / 100;
    const pnlMonetary = result === 'Open' ? 0 : Number((monetaryRisk * rMultiple).toFixed(2));

    const record: TradeRecord = {
      id: editingTrade?.id ?? `tr-${Date.now()}`,
      market,
      direction,
      entryPrice: ep,
      stopLoss: sl,
      takeProfit: tp,
      exitPrice: ex,
      entryDate: new Date(entryDate).toISOString(),
      exitDate: result === 'Open' ? null : exitDate ? new Date(exitDate).toISOString() : new Date().toISOString(),
      timeframe,
      strategy: strategy.trim() || 'AOI Swing v1.4',
      riskPercent: rp,
      accountBalanceAtEntry: editingTrade?.accountBalanceAtEntry ?? accountBalance,
      riskRewardPlanned: plannedRR,
      result,
      rMultiple,
      pnlMonetary,
      setupQuality,
      executionMistakes: mistakesInput
        .split(',')
        .map((m) => m.trim())
        .filter(Boolean),
      psychologyNotes: psychologyNotes.trim(),
      entryScreenshot,
      exitScreenshot,
      createdAt: editingTrade?.createdAt ?? new Date().toISOString(),
    };

    if (editingTrade) onUpdateTrade(record);
    else onAddTrade(record);
    closeModal();
  };

  const uniqueMarkets = useMemo(
    () => ['All', ...Array.from(new Set(trades.map((t) => t.market)))],
    [trades],
  );
  const uniqueStrategies = useMemo(
    () => ['All', ...Array.from(new Set(trades.map((t) => t.strategy)))],
    [trades],
  );

  const filteredTrades = useMemo(() => {
    return trades.filter((t) => {
      if (filterMarket !== 'All' && t.market !== filterMarket) return false;
      if (filterStrategy !== 'All' && t.strategy !== filterStrategy) return false;
      if (filterResult !== 'All' && t.result !== filterResult) return false;
      if (filterTimeframe !== 'All' && t.timeframe !== filterTimeframe) return false;
      if (filterQuality !== 'All' && t.setupQuality !== filterQuality) return false;
      if (filterFromDate && t.entryDate.slice(0, 10) < filterFromDate) return false;
      return true;
    });
  }, [
    trades,
    filterMarket,
    filterStrategy,
    filterResult,
    filterTimeframe,
    filterQuality,
    filterFromDate,
  ]);

  const exportCsv = () => {
    const headers = [
      'ID',
      'Market',
      'Direction',
      'Timeframe',
      'Strategy',
      'Entry',
      'SL',
      'TP',
      'Exit',
      'Risk%',
      'PlannedRR',
      'Result',
      'R-Multiple',
      'PnL($)',
      'Quality',
      'EntryDate',
      'ExitDate',
      'Mistakes',
      'Notes',
    ];
    const rows = filteredTrades.map((t) =>
      [
        t.id,
        t.market,
        t.direction,
        t.timeframe,
        `"${t.strategy}"`,
        t.entryPrice,
        t.stopLoss,
        t.takeProfit,
        t.exitPrice ?? '',
        t.riskPercent,
        t.riskRewardPlanned,
        t.result,
        t.rMultiple,
        t.pnlMonetary,
        t.setupQuality,
        t.entryDate,
        t.exitDate ?? '',
        `"${t.executionMistakes.join('; ')}"`,
        `"${t.psychologyNotes.replace(/"/g, '""')}"`,
      ].join(','),
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fx-reyan-journal-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Filter & Actions Bar */}
      <section className="p-4 rounded-xl bg-[#0D1118] border border-white/[0.08] flex flex-wrap items-end justify-between gap-3">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 flex-1">
          <div>
            <label htmlFor="f-market" className="block text-[11px] text-slate-400 mb-1">Market</label>
            <select
              id="f-market"
              value={filterMarket}
              onChange={(e) => setFilterMarket(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#070A0F] border border-white/10 text-xs text-white"
            >
              {uniqueMarkets.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="f-strategy" className="block text-[11px] text-slate-400 mb-1">Strategy</label>
            <select
              id="f-strategy"
              value={filterStrategy}
              onChange={(e) => setFilterStrategy(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#070A0F] border border-white/10 text-xs text-white"
            >
              {uniqueStrategies.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="f-result" className="block text-[11px] text-slate-400 mb-1">Outcome</label>
            <select
              id="f-result"
              value={filterResult}
              onChange={(e) => setFilterResult(e.target.value as 'All' | TradeResult)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#070A0F] border border-white/10 text-xs text-white"
            >
              {(['All', 'Win', 'Loss', 'Breakeven', 'Open'] as const).map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="f-tf" className="block text-[11px] text-slate-400 mb-1">Timeframe</label>
            <select
              id="f-tf"
              value={filterTimeframe}
              onChange={(e) => setFilterTimeframe(e.target.value as 'All' | Timeframe)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#070A0F] border border-white/10 text-xs text-white"
            >
              {(['All', '30M', '1H', '4H', '1D', '1W'] as const).map((tf) => (
                <option key={tf} value={tf}>{tf}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="f-quality" className="block text-[11px] text-slate-400 mb-1">Quality</label>
            <select
              id="f-quality"
              value={filterQuality}
              onChange={(e) => setFilterQuality(e.target.value as 'All' | SetupQuality)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#070A0F] border border-white/10 text-xs text-white"
            >
              {(['All', 'A+', 'A', 'B', 'C'] as const).map((q) => (
                <option key={q} value={q}>{q}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="f-date" className="block text-[11px] text-slate-400 mb-1">From Date</label>
            <input
              id="f-date"
              type="date"
              value={filterFromDate}
              onChange={(e) => setFilterFromDate(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#070A0F] border border-white/10 text-xs text-white"
            />
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-white text-xs font-medium cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#E1BE4C] text-[#07090D] text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Trade</span>
          </button>
        </div>
      </section>

      {/* Trade Journal Table */}
      <section className="rounded-xl bg-[#0D1118] border border-white/[0.08] overflow-hidden">
        {filteredTrades.length === 0 ? (
          <div className="py-14 text-center space-y-2">
            <div className="text-sm font-medium text-white">No trade records match your filters</div>
            <p className="text-xs text-slate-400">Add a new trade entry or reset filters above.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/[0.06] bg-[#080B10] font-mono text-slate-400">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-3">Market</th>
                  <th className="py-3 px-3">Side</th>
                  <th className="py-3 px-3">TF</th>
                  <th className="py-3 px-3 text-right">Entry</th>
                  <th className="py-3 px-3 text-right">SL</th>
                  <th className="py-3 px-3 text-right">TP</th>
                  <th className="py-3 px-3 text-right">Risk %</th>
                  <th className="py-3 px-3">Grade</th>
                  <th className="py-3 px-3">Result</th>
                  <th className="py-3 px-3 text-right">Net R</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
                {filteredTrades.map((t) => (
                  <tr key={t.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 px-4 text-slate-400">{t.entryDate.slice(0, 10)}</td>
                    <td className="py-3 px-3 font-semibold text-white">{t.market}</td>
                    <td className={`py-3 px-3 ${t.direction === 'Buy' ? 'text-emerald-400' : 'text-red-400'}`}>
                      {t.direction}
                    </td>
                    <td className="py-3 px-3 text-slate-300">{t.timeframe}</td>
                    <td className="py-3 px-3 text-right text-slate-200">{t.entryPrice}</td>
                    <td className="py-3 px-3 text-right text-red-400">{t.stopLoss}</td>
                    <td className="py-3 px-3 text-right text-emerald-400">{t.takeProfit}</td>
                    <td className="py-3 px-3 text-right text-slate-300">{t.riskPercent}%</td>
                    <td className="py-3 px-3 text-[#F3E3AD]">{t.setupQuality}</td>
                    <td
                      className={`py-3 px-3 font-semibold ${
                        t.result === 'Win'
                          ? 'text-emerald-400'
                          : t.result === 'Loss'
                            ? 'text-red-400'
                            : t.result === 'Open'
                              ? 'text-[#D4AF37]'
                              : 'text-slate-400'
                      }`}
                    >
                      {t.result}
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-semibold ${
                        t.rMultiple > 0
                          ? 'text-emerald-400'
                          : t.rMultiple < 0
                            ? 'text-red-400'
                            : 'text-slate-400'
                      }`}
                    >
                      {t.result === 'Open' ? '—' : `${t.rMultiple >= 0 ? '+' : ''}${t.rMultiple.toFixed(2)}R`}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setInspectTrade(t)}
                          aria-label={`Inspect trade ${t.market} ${t.entryDate.slice(0, 10)}`}
                          className="p-1.5 rounded hover:bg-white/[0.08] text-slate-300 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(t)}
                          aria-label={`Edit trade ${t.market} ${t.entryDate.slice(0, 10)}`}
                          className="p-1.5 rounded hover:bg-white/[0.08] text-[#D4AF37] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTrade(t.id)}
                          aria-label={`Delete trade ${t.market} ${t.entryDate.slice(0, 10)}`}
                          className="p-1.5 rounded hover:bg-red-500/15 text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Add / Edit Trade Modal */}
      {isModalVisible && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="trade-modal-title"
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl bg-[#0D1118] border border-white/15 p-6 space-y-5"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h2 id="trade-modal-title" className="font-display text-lg font-bold text-white">
                {editingTrade ? `Edit Trade · ${editingTrade.market}` : 'Log Execution to Trade Journal'}
              </h2>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
                {formError}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="tj-market" className="block text-slate-400 mb-1">Market</label>
                  <select
                    id="tj-market"
                    value={market}
                    onChange={(e) => setMarket(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white"
                  >
                    {INSTRUMENTS.map((i) => (
                      <option key={i.symbol} value={i.symbol}>{i.symbol}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="tj-dir" className="block text-slate-400 mb-1">Direction</label>
                  <select
                    id="tj-dir"
                    value={direction}
                    onChange={(e) => setDirection(e.target.value as TradeDirection)}
                    className="w-full px-3 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white"
                  >
                    <option value="Buy">Buy (Long)</option>
                    <option value="Sell">Sell (Short)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="tj-tf" className="block text-slate-400 mb-1">Timeframe</label>
                  <select
                    id="tj-tf"
                    value={timeframe}
                    onChange={(e) => setTimeframe(e.target.value as Timeframe)}
                    className="w-full px-3 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white"
                  >
                    {(['30M', '1H', '4H', '1D', '1W'] as const).map((tf) => (
                      <option key={tf} value={tf}>{tf}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="tj-quality" className="block text-slate-400 mb-1">Setup Quality</label>
                  <select
                    id="tj-quality"
                    value={setupQuality}
                    onChange={(e) => setSetupQuality(e.target.value as SetupQuality)}
                    className="w-full px-3 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white"
                  >
                    <option value="A+">A+</option>
                    <option value="A">A</option>
                    <option value="B">B</option>
                    <option value="C">C</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="tj-entry" className="block text-slate-400 mb-1">Entry Price</label>
                  <input
                    id="tj-entry"
                    type="number"
                    step="any"
                    required
                    value={entryPrice}
                    onChange={(e) => setEntryPrice(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="tj-sl" className="block text-slate-400 mb-1">Stop Loss</label>
                  <input
                    id="tj-sl"
                    type="number"
                    step="any"
                    required
                    value={stopLoss}
                    onChange={(e) => setStopLoss(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="tj-tp" className="block text-slate-400 mb-1">Take Profit</label>
                  <input
                    id="tj-tp"
                    type="number"
                    step="any"
                    required
                    value={takeProfit}
                    onChange={(e) => setTakeProfit(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="tj-exit" className="block text-slate-400 mb-1">Exit Price</label>
                  <input
                    id="tj-exit"
                    type="number"
                    step="any"
                    value={exitPrice}
                    onChange={(e) => setExitPrice(e.target.value)}
                    placeholder="If closed"
                    className="w-full px-3 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="tj-risk" className="block text-slate-400 mb-1">Risk %</label>
                  <input
                    id="tj-risk"
                    type="number"
                    step="0.1"
                    min="0.1"
                    required
                    value={riskPercent}
                    onChange={(e) => setRiskPercent(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="tj-result" className="block text-slate-400 mb-1">Result</label>
                  <select
                    id="tj-result"
                    value={result}
                    onChange={(e) => setResult(e.target.value as TradeResult)}
                    className="w-full px-3 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white"
                  >
                    <option value="Win">Win</option>
                    <option value="Loss">Loss</option>
                    <option value="Breakeven">Breakeven</option>
                    <option value="Open">Open</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="tj-entry-date" className="block text-slate-400 mb-1">Entry Date</label>
                  <input
                    id="tj-entry-date"
                    type="datetime-local"
                    required
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="tj-exit-date" className="block text-slate-400 mb-1">Exit Date</label>
                  <input
                    id="tj-exit-date"
                    type="datetime-local"
                    value={exitDate}
                    onChange={(e) => setExitDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tj-strategy" className="block text-slate-400 mb-1">Strategy</label>
                  <input
                    id="tj-strategy"
                    type="text"
                    value={strategy}
                    onChange={(e) => setStrategy(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white"
                  />
                </div>
                <div>
                  <label htmlFor="tj-mistakes" className="block text-slate-400 mb-1">
                    Execution Mistakes (comma-separated)
                  </label>
                  <input
                    id="tj-mistakes"
                    type="text"
                    value={mistakesInput}
                    onChange={(e) => setMistakesInput(e.target.value)}
                    placeholder="e.g. Early entry, Moved SL"
                    className="w-full px-3 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="tj-notes" className="block text-slate-400 mb-1">Psychology & Execution Notes</label>
                <textarea
                  id="tj-notes"
                  rows={3}
                  value={psychologyNotes}
                  onChange={(e) => setPsychologyNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tj-entry-img" className="block text-slate-400 mb-1">Entry Screenshot</label>
                  <input
                    id="tj-entry-img"
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleFileUpload(e, setEntryScreenshot)}
                    className="w-full text-[11px] text-slate-400"
                  />
                </div>
                <div>
                  <label htmlFor="tj-exit-img" className="block text-slate-400 mb-1">Exit Screenshot</label>
                  <input
                    id="tj-exit-img"
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleFileUpload(e, setExitScreenshot)}
                    className="w-full text-[11px] text-slate-400"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-4 py-2 rounded-lg bg-white/[0.06] text-slate-300 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#E1BE4C] text-[#07090D] font-semibold cursor-pointer"
                >
                  {editingTrade ? 'Save Changes' : 'Save Trade'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Inspect Trade Detail Modal */}
      {inspectTrade && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-xl bg-[#0D1118] border border-white/15 p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h3 className="font-display text-lg font-bold text-white">
                {inspectTrade.market} · {inspectTrade.direction} ({inspectTrade.result})
              </h3>
              <button
                type="button"
                onClick={() => setInspectTrade(null)}
                aria-label="Close detail"
                className="p-1.5 rounded text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs font-mono">
              <div><span className="text-slate-400">Strategy:</span> {inspectTrade.strategy}</div>
              <div><span className="text-slate-400">Timeframe:</span> {inspectTrade.timeframe}</div>
              <div><span className="text-slate-400">Entry:</span> {inspectTrade.entryPrice}</div>
              <div><span className="text-slate-400">Stop Loss:</span> {inspectTrade.stopLoss}</div>
              <div><span className="text-slate-400">Take Profit:</span> {inspectTrade.takeProfit}</div>
              <div><span className="text-slate-400">Net R:</span> {inspectTrade.rMultiple}R</div>
            </div>
            <div className="text-xs text-slate-300">
              <div className="text-slate-400 mb-1">Psychology & Notes:</div>
              <p className="p-3 rounded-lg bg-[#080B10] border border-white/[0.06]">
                {inspectTrade.psychologyNotes || 'No notes recorded.'}
              </p>
            </div>
            {(inspectTrade.entryScreenshot || inspectTrade.exitScreenshot) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {inspectTrade.entryScreenshot && (
                  <img
                    src={inspectTrade.entryScreenshot}
                    alt="Trade entry chart"
                    className="rounded-lg border border-white/10 max-h-44 object-cover w-full"
                  />
                )}
                {inspectTrade.exitScreenshot && (
                  <img
                    src={inspectTrade.exitScreenshot}
                    alt="Trade exit chart"
                    className="rounded-lg border border-white/10 max-h-44 object-cover w-full"
                  />
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
