import { Bell, BellRing, Plus, Star, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { getInstrument, INSTRUMENTS } from '../domain/instruments';
import type {
  AlertEvent,
  AlertRule,
  AlertType,
  AoiAnalysisResult,
  MarketQuote,
  WatchlistEntry,
} from '../domain/types';

interface AlertsWatchlistViewProps {
  watchlist: WatchlistEntry[];
  quotes: Record<string, MarketQuote>;
  aoiCache: Record<string, AoiAnalysisResult>;
  onUpsertWatchlist: (entry: WatchlistEntry) => void;
  onRemoveWatchlist: (symbol: string) => void;
  onSelectSymbolForChart: (symbol: string) => void;
  alertRules: AlertRule[];
  alertEvents: AlertEvent[];
  onAddAlertRule: (rule: AlertRule) => void;
  onToggleAlertRule: (id: string) => void;
  onDeleteAlertRule: (id: string) => void;
  onMarkAllRead: () => void;
}

export function AlertsWatchlistView({
  watchlist,
  quotes,
  aoiCache,
  onUpsertWatchlist,
  onRemoveWatchlist,
  onSelectSymbolForChart,
  alertRules,
  alertEvents,
  onAddAlertRule,
  onToggleAlertRule,
  onDeleteAlertRule,
  onMarkAllRead,
}: AlertsWatchlistViewProps) {
  const [sortBy, setSortBy] = useState<'symbol' | 'favorite' | 'score'>('favorite');
  const [onlyFavorites, setOnlyFavorites] = useState(false);

  // Add to watchlist state
  const [newWatchSym, setNewWatchSym] = useState('EURJPY');
  const [newKeyLevels, setNewKeyLevels] = useState('');
  const [newNotes, setNewNotes] = useState('');

  // Add alert state
  const [alertSym, setAlertSym] = useState('EURUSD');
  const [alertType, setAlertType] = useState<AlertType>('COMPLETE_SETUP');
  const [targetPrice, setTargetPrice] = useState('');
  const [direction, setDirection] = useState<'Above' | 'Below'>('Above');
  const [browserNotify, setBrowserNotify] = useState(true);
  const [notifStatus, setNotifStatus] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
  );

  const requestBrowserNotifications = async () => {
    if (typeof Notification === 'undefined') {
      setNotifStatus('unsupported');
      return;
    }
    const perm = await Notification.requestPermission();
    setNotifStatus(perm);
  };

  const sortedWatchlist = useMemo(() => {
    const filtered = watchlist.filter((w) => (!onlyFavorites ? true : w.favorite));
    return [...filtered].sort((a, b) => {
      if (sortBy === 'favorite') {
        if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
        return a.symbol.localeCompare(b.symbol);
      }
      if (sortBy === 'score') {
        const sa = aoiCache[a.symbol]?.score ?? -1;
        const sb = aoiCache[b.symbol]?.score ?? -1;
        return sb - sa;
      }
      return a.symbol.localeCompare(b.symbol);
    });
  }, [watchlist, onlyFavorites, sortBy, aoiCache]);

  const handleAddWatch = (e: React.FormEvent) => {
    e.preventDefault();
    onUpsertWatchlist({
      symbol: newWatchSym,
      favorite: true,
      keyLevels: newKeyLevels.trim() || 'Key AOI pending',
      personalNotes: newNotes.trim(),
      updatedAt: new Date().toISOString(),
    });
    setNewKeyLevels('');
    setNewNotes('');
  };

  const handleCreateAlert = (e: React.FormEvent) => {
    e.preventDefault();
    const labelMap: Record<AlertType, string> = {
      AOI_ZONE: 'Price taps Daily AOI zone',
      WEEKLY_TREND_CHANGE: 'Weekly bias shifts directional state',
      LIQUIDITY_GRAB: '4H / Daily liquidity sweep detected',
      BOS_CONFIRMATION: '30M Break of Structure confirmed',
      COMPLETE_SETUP: 'All 7 AOI conditions Passed',
      PRICE_LEVEL: `Price crosses ${direction} ${targetPrice || 'target'}`,
    };
    onAddAlertRule({
      id: `al-${Date.now()}`,
      symbol: alertSym,
      type: alertType,
      conditionLabel: labelMap[alertType],
      targetPrice: alertType === 'PRICE_LEVEL' && targetPrice ? Number(targetPrice) : undefined,
      direction: alertType === 'PRICE_LEVEL' ? direction : undefined,
      enabled: true,
      browserNotify,
      createdAt: new Date().toISOString(),
    });
    setTargetPrice('');
  };

  return (
    <div className="space-y-6">
      {/* Custom Watchlist Section */}
      <section className="rounded-xl bg-[#0D1118] border border-white/[0.08] overflow-hidden">
        <div className="p-5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-white">Custom Market Watchlist</h2>
            <p className="text-xs text-slate-400">
              Track favorite instruments, Weekly trend, Daily AOI proximity, setup status, and personal observations.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setOnlyFavorites((v) => !v)}
              className={`px-3 py-1.5 rounded-lg border cursor-pointer ${
                onlyFavorites
                  ? 'bg-[#D4AF37]/15 border-[#D4AF37]/40 text-[#F3E3AD]'
                  : 'bg-[#070A0F] border-white/10 text-slate-300'
              }`}
            >
              Favorites Only
            </button>
            <select
              aria-label="Sort watchlist"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'symbol' | 'favorite' | 'score')}
              className="px-3 py-1.5 rounded-lg bg-[#070A0F] border border-white/10 text-white"
            >
              <option value="favorite">Sort: Favorites</option>
              <option value="score">Sort: AOI Score</option>
              <option value="symbol">Sort: Symbol</option>
            </select>
          </div>
        </div>

        <form onSubmit={handleAddWatch} className="px-5 py-3 bg-[#080B10] border-b border-white/[0.06] grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
          <select
            aria-label="Select symbol for watchlist"
            value={newWatchSym}
            onChange={(e) => setNewWatchSym(e.target.value)}
            className="px-3 py-2 rounded-lg bg-[#0D1118] border border-white/10 text-white font-mono"
          >
            {INSTRUMENTS.map((i) => <option key={i.symbol} value={i.symbol}>{i.symbol}</option>)}
          </select>
          <input
            type="text"
            value={newKeyLevels}
            onChange={(e) => setNewKeyLevels(e.target.value)}
            placeholder="Important levels (e.g. 1.0720 AOI)"
            className="px-3 py-2 rounded-lg bg-[#0D1118] border border-white/10 text-white"
          />
          <input
            type="text"
            value={newNotes}
            onChange={(e) => setNewNotes(e.target.value)}
            placeholder="Personal observation"
            className="px-3 py-2 rounded-lg bg-[#0D1118] border border-white/10 text-white"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4AF37] text-[#07090D] font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add / Update</span>
          </button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/[0.06] bg-[#080B10] font-mono text-slate-400">
                <th className="py-2.5 px-4">Fav</th>
                <th className="py-2.5 px-3">Market</th>
                <th className="py-2.5 px-3 text-right">Price</th>
                <th className="py-2.5 px-3">Weekly Bias</th>
                <th className="py-2.5 px-3">Daily AOI</th>
                <th className="py-2.5 px-3">Setup Status</th>
                <th className="py-2.5 px-3">Levels & Observations</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {sortedWatchlist.map((w) => {
                const q = quotes[w.symbol];
                const spec = getInstrument(w.symbol);
                const aoi = aoiCache[w.symbol];
                const dailyCond = aoi?.conditions.find((c) => c.key === 'dailyAoi')?.state ?? 'Scan pending';
                return (
                  <tr key={w.symbol} className="hover:bg-white/[0.02]">
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => onUpsertWatchlist({ ...w, favorite: !w.favorite })}
                        aria-label={`Toggle favorite ${w.symbol}`}
                        className="cursor-pointer"
                      >
                        <Star
                          className={`w-4 h-4 ${
                            w.favorite ? 'fill-[#D4AF37] text-[#D4AF37]' : 'text-slate-600'
                          }`}
                        />
                      </button>
                    </td>
                    <td className="py-3 px-3">
                      <button
                        type="button"
                        onClick={() => onSelectSymbolForChart(w.symbol)}
                        className="font-mono font-semibold text-white hover:text-[#D4AF37] cursor-pointer"
                      >
                        {w.symbol}
                      </button>
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-slate-200 tabular-nums">
                      {q?.price !== null && q?.price !== undefined
                        ? q.price.toFixed(spec?.pricePrecision ?? 4)
                        : 'Unavailable'}
                    </td>
                    <td className="py-3 px-3 font-mono">
                      <span
                        className={
                          aoi?.bias === 'Bullish'
                            ? 'text-emerald-400'
                            : aoi?.bias === 'Bearish'
                              ? 'text-red-400'
                              : 'text-slate-400'
                        }
                      >
                        {aoi?.bias ?? 'Not scanned'}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-300">{dailyCond}</td>
                    <td className="py-3 px-3 font-mono">
                      <span
                        className={
                          aoi?.classification === 'Confirmed'
                            ? 'text-emerald-400'
                            : aoi?.classification === 'Developing'
                              ? 'text-[#D4AF37]'
                              : 'text-slate-400'
                        }
                      >
                        {aoi ? `${aoi.classification} (${aoi.score})` : 'Not scanned'}
                      </span>
                    </td>
                    <td className="py-3 px-3 max-w-xs">
                      <div className="text-slate-200 truncate">{w.keyLevels}</div>
                      {w.personalNotes && (
                        <div className="text-[11px] text-slate-500 truncate">{w.personalNotes}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onRemoveWatchlist(w.symbol)}
                        aria-label={`Remove ${w.symbol} from watchlist`}
                        className="text-red-400 hover:text-red-300 p-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Alert Configuration & Notification Log */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 p-5 rounded-xl bg-[#0D1118] border border-white/[0.08] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#D4AF37]" />
              <h2 className="font-display text-base font-semibold text-white">Alert Rules</h2>
            </div>
            <button
              type="button"
              onClick={requestBrowserNotifications}
              className="text-xs font-mono text-[#D4AF37] hover:text-[#F3E3AD] cursor-pointer"
            >
              Browser Alerts: {notifStatus}
            </button>
          </div>

          <form onSubmit={handleCreateAlert} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <select
              aria-label="Alert symbol"
              value={alertSym}
              onChange={(e) => setAlertSym(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white font-mono"
            >
              {INSTRUMENTS.map((i) => <option key={i.symbol} value={i.symbol}>{i.symbol}</option>)}
            </select>
            <select
              aria-label="Alert trigger type"
              value={alertType}
              onChange={(e) => setAlertType(e.target.value as AlertType)}
              className="px-3 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white"
            >
              <option value="COMPLETE_SETUP">Complete AOI Setup (7/7)</option>
              <option value="AOI_ZONE">Daily AOI Zone Entry</option>
              <option value="WEEKLY_TREND_CHANGE">Weekly Trend Bias</option>
              <option value="LIQUIDITY_GRAB">Liquidity Grab Detected</option>
              <option value="BOS_CONFIRMATION">30M BOS Confirmation</option>
              <option value="PRICE_LEVEL">Watchlist Price Level</option>
            </select>

            {alertType === 'PRICE_LEVEL' && (
              <>
                <select
                  aria-label="Price direction"
                  value={direction}
                  onChange={(e) => setDirection(e.target.value as 'Above' | 'Below')}
                  className="px-3 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white"
                >
                  <option value="Above">Crosses Above</option>
                  <option value="Below">Crosses Below</option>
                </select>
                <input
                  type="number"
                  step="any"
                  required
                  value={targetPrice}
                  onChange={(e) => setTargetPrice(e.target.value)}
                  placeholder="Target price"
                  className="px-3 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white font-mono"
                />
              </>
            )}

            <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={browserNotify}
                onChange={(e) => setBrowserNotify(e.target.checked)}
                className="accent-[#10B981]"
              />
              <span>Send browser notification</span>
            </label>

            <button
              type="submit"
              className="py-2 rounded-lg bg-[#D4AF37] text-[#07090D] font-semibold cursor-pointer"
            >
              Create Alert Rule
            </button>
          </form>

          <div className="divide-y divide-white/[0.06] text-xs">
            {alertRules.map((r) => (
              <div key={r.id} className="py-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-mono font-semibold text-white">
                    {r.symbol} · {r.type.replace(/_/g, ' ')}
                  </div>
                  <div className="text-[11px] text-slate-400">{r.conditionLabel}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleAlertRule(r.id)}
                    className={`px-2.5 py-1 rounded font-mono text-[11px] cursor-pointer ${
                      r.enabled
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : 'bg-white/[0.05] text-slate-500'
                    }`}
                  >
                    {r.enabled ? 'Active' : 'Paused'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteAlertRule(r.id)}
                    aria-label={`Delete alert ${r.symbol}`}
                    className="text-red-400 hover:text-red-300 p-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-6 p-5 rounded-xl bg-[#0D1118] border border-white/[0.08] space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
            <div className="flex items-center gap-2">
              <BellRing className="w-4 h-4 text-emerald-400" />
              <h2 className="font-display text-base font-semibold text-white">
                Triggered Notifications ({alertEvents.length})
              </h2>
            </div>
            {alertEvents.length > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="text-xs text-[#D4AF37] hover:text-[#F3E3AD] cursor-pointer"
              >
                Mark all read
              </button>
            )}
          </div>
          <p className="text-[11px] text-slate-400">
            Alerts evaluate strictly against verified live or delayed market feeds. Missing or unavailable data never triggers false alerts.
          </p>
          {alertEvents.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No alert conditions have triggered yet during this session. Run an AOI Scan or monitor watchlist markets.
            </div>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {alertEvents.map((ev) => (
                <div
                  key={ev.id}
                  className={`p-3 rounded-lg border text-xs ${
                    ev.read
                      ? 'bg-[#080B10] border-white/[0.05]'
                      : 'bg-emerald-500/10 border-emerald-500/30'
                  }`}
                >
                  <div className="flex items-center justify-between font-mono">
                    <span className="font-semibold text-white">{ev.symbol}</span>
                    <span className="text-[11px] text-slate-400">
                      {new Date(ev.triggeredAt).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="text-slate-300 mt-1">{ev.message}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
