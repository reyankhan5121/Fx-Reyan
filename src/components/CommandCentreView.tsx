import {
  ArrowRight,
  CheckCircle2,
  Crosshair,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { PortfolioAnalytics } from '../domain/analytics';
import { selectTopHighProbabilityTrades } from '../domain/highProbability';
import { getInstrument } from '../domain/instruments';
import { calculatePositionRisk } from '../domain/riskCalculator';
import { evaluateTradeSetupWinChance } from '../domain/setupEvaluator';
import type {
  AoiAnalysisResult,
  Candle,
  ChartDrawing,
  ChartSettings,
  MarketQuote,
  Timeframe,
  TradeDirection,
  TradeRecord,
  WatchlistEntry,
} from '../domain/types';
import { FeedStatusText } from './FeedStatusText';
import { LightweightChartCanvas } from './LightweightChartCanvas';
import type { NavSection } from './Sidebar';

interface CommandCentreViewProps {
  selectedSymbol: string;
  onSelectSymbol: (symbol: string) => void;
  quotes: Record<string, MarketQuote>;
  candles: Candle[];
  candlesStatus: 'live' | 'delayed' | 'unavailable';
  candlesProvider?: string;
  candlesDelayNote?: string;
  candlesError?: string;
  candlesLoading: boolean;
  aoiAnalysis: AoiAnalysisResult | null;
  aoiLoading: boolean;
  chartSettings: ChartSettings;
  onUpdateChartSettings: (patch: Partial<ChartSettings>) => void;
  drawings: ChartDrawing[];
  analytics: PortfolioAnalytics;
  accountBalance: number;
  accountCurrency: 'USD' | 'EUR' | 'GBP';
  defaultRiskPercent: number;
  watchlist: WatchlistEntry[];
  trades: TradeRecord[];
  scanResults: AoiAnalysisResult[];
  scanning: boolean;
  onRescanMarkets: () => void;
  onLogTicketTrade: (trade: TradeRecord) => void;
  onNavigate: (section: NavSection, subTab?: string) => void;
}

const TICKER_BAR_SYMBOLS = [
  'EURUSD',
  'XAUUSD',
  'GBPUSD',
  'USDJPY',
  'BTCUSD',
  'ETHUSD',
  'SPX500',
  'NAS100',
  'USOIL',
];

const HERO_TIMEFRAMES: Timeframe[] = ['30M', '1H', '4H', '1D', '1W'];

export function CommandCentreView({
  selectedSymbol,
  onSelectSymbol,
  quotes,
  candles,
  candlesStatus,
  candlesProvider,
  candlesDelayNote,
  candlesError,
  candlesLoading,
  aoiAnalysis,
  aoiLoading,
  chartSettings,
  onUpdateChartSettings,
  drawings,
  analytics,
  accountBalance,
  accountCurrency,
  defaultRiskPercent,
  watchlist,
  trades,
  scanResults,
  scanning,
  onRescanMarkets,
  onLogTicketTrade,
  onNavigate,
}: CommandCentreViewProps) {
  const inst = getInstrument(selectedSymbol);
  const quote = quotes[selectedSymbol];
  const precision = inst?.pricePrecision ?? 5;
  const pipSize = inst?.pipSize ?? 0.0001;

  // Institutional AOI Sizing Desk state (no Buy/Sell broker execution buttons on dashboard)
  const [orderMode, setOrderMode] = useState<'Market' | 'AOI Limit'>('Market');
  const [riskPercent, setRiskPercent] = useState<number>(defaultRiskPercent);
  const [customStopPips, setCustomStopPips] = useState<number>(35);
  const [targetRR, setTargetRR] = useState<number>(2.5);
  const [ticketSavedMsg, setTicketSavedMsg] = useState<string | null>(null);

  const livePrice =
    quote?.price ?? (candles.length > 0 ? candles[candles.length - 1].close : null);

  // Direction derived purely from live AOI Engine bias (defaults to Buy if neutral for level math)
  const derivedDirection: TradeDirection =
    aoiAnalysis?.bias === 'Bearish' ? 'Sell' : 'Buy';

  const ticketPrices = useMemo(() => {
    if (!livePrice) return null;
    const plan = aoiAnalysis?.tradePlan;
    if (orderMode === 'AOI Limit' && plan) {
      return {
        entry: plan.entry,
        sl: plan.stopLoss,
        tp: plan.takeProfit1,
      };
    }
    const stopDist = customStopPips * pipSize;
    const entry = Number(livePrice.toFixed(precision));
    const sl =
      derivedDirection === 'Buy'
        ? Number((entry - stopDist).toFixed(precision))
        : Number((entry + stopDist).toFixed(precision));
    const tp =
      derivedDirection === 'Buy'
        ? Number((entry + stopDist * targetRR).toFixed(precision))
        : Number((entry - stopDist * targetRR).toFixed(precision));
    return { entry, sl, tp };
  }, [
    livePrice,
    aoiAnalysis,
    orderMode,
    derivedDirection,
    customStopPips,
    pipSize,
    precision,
    targetRR,
  ]);

  const riskCalc = useMemo(() => {
    if (!ticketPrices) return null;
    return calculatePositionRisk({
      accountBalance,
      riskPercent,
      entryPrice: ticketPrices.entry,
      stopLossPrice: ticketPrices.sl,
      takeProfitPrice: ticketPrices.tp,
      symbol: selectedSymbol,
      accountCurrency,
    });
  }, [accountBalance, riskPercent, ticketPrices, selectedSymbol, accountCurrency]);

  const setupWinEval = useMemo(() => {
    if (!ticketPrices) return null;
    return evaluateTradeSetupWinChance({
      symbol: selectedSymbol,
      direction: derivedDirection,
      entry: ticketPrices.entry,
      stopLoss: ticketPrices.sl,
      takeProfit: ticketPrices.tp,
      aoiAnalysis,
      drawings,
      historicalTrades: trades,
    });
  }, [selectedSymbol, derivedDirection, ticketPrices, aoiAnalysis, drawings, trades]);

  const handleRecordSetup = () => {
    if (!ticketPrices || !riskCalc || !riskCalc.valid) return;
    const nowIso = new Date().toISOString();
    const newTrade: TradeRecord = {
      id: `tr-${Date.now()}`,
      market: selectedSymbol,
      direction: derivedDirection,
      entryPrice: ticketPrices.entry,
      stopLoss: ticketPrices.sl,
      takeProfit: ticketPrices.tp,
      exitPrice: null,
      entryDate: nowIso,
      exitDate: null,
      timeframe: chartSettings.timeframe,
      strategy: 'AOI Swing v1.4',
      riskPercent,
      accountBalanceAtEntry: accountBalance,
      riskRewardPlanned: riskCalc.riskRewardRatio ?? targetRR,
      result: 'Open',
      rMultiple: 0,
      pnlMonetary: 0,
      setupQuality: aoiAnalysis?.classification === 'Confirmed' ? 'A+' : 'A',
      executionMistakes: [],
      psychologyNotes: `Recorded from Command Centre AOI Desk (${orderMode} · ${aoiAnalysis?.bias ?? 'Neutral'} bias).`,
      createdAt: nowIso,
    };
    onLogTicketTrade(newTrade);
    setTicketSavedMsg(`${selectedSymbol} ${derivedDirection} setup recorded in journal`);
    setTimeout(() => setTicketSavedMsg(null), 3500);
  };

  const changePositive = (quote?.changePercent ?? 0) >= 0;
  const passedCount = aoiAnalysis?.conditions.filter((c) => c.state === 'Passed').length ?? 0;

  const topHighProbSetups = useMemo(
    () => selectTopHighProbabilityTrades(scanResults, drawings, trades, 80, 3),
    [scanResults, drawings, trades],
  );

  return (
    <div className="space-y-6">
      {/* SIGNATURE STARTING DASHBOARD: Institutional HUD Terminal matching reference */}
      <section
        aria-label="Primary Execution Terminal"
        className="relative overflow-hidden rounded-xl border border-white/[0.08] bg-[#05080E]"
        style={{
          backgroundImage:
            'radial-gradient(circle at 72% 45%, rgba(30, 64, 175, 0.10), transparent 55%), linear-gradient(to right, rgba(255,255,255,0.028) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.028) 1px, transparent 1px)',
          backgroundSize: '100% 100%, 44px 44px, 44px 44px',
        }}
      >
        {/* Architectural HUD Corners */}
        <span className="pointer-events-none absolute top-2.5 left-2.5 w-3 h-3 border-t border-l border-[#D4AF37]/50" aria-hidden="true" />
        <span className="pointer-events-none absolute top-2.5 right-2.5 w-3 h-3 border-t border-r border-[#D4AF37]/50" aria-hidden="true" />
        <span className="pointer-events-none absolute bottom-12 left-2.5 w-3 h-3 border-b border-l border-[#D4AF37]/35" aria-hidden="true" />
        <span className="pointer-events-none absolute bottom-12 right-2.5 w-3 h-3 border-b border-r border-[#D4AF37]/35" aria-hidden="true" />

        {/* Top Row: Left Instrument + Live Price | Right Precision Statement + Timeframe */}
        <div className="px-6 pt-5 pb-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-white/[0.06]">
          <div className="flex flex-wrap items-center gap-4">
            <div className="w-11 h-11 rounded-xl bg-[#0C121D] border border-[#D4AF37]/40 flex items-center justify-center font-display font-bold text-[#F3E3AD] text-sm shrink-0">
              {selectedSymbol.slice(0, 2)}
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <span className="font-display text-lg font-bold tracking-wide text-white">
                  {selectedSymbol}
                </span>
                <span className="text-xs text-slate-400">{inst?.name}</span>
              </div>
              <div className="mt-0.5">
                <FeedStatusText
                  status={quote?.status ?? candlesStatus}
                  provider={quote?.provider ?? candlesProvider}
                  delayNote={quote?.delayNote ?? candlesDelayNote}
                  error={quote?.error ?? candlesError}
                />
              </div>
            </div>

            <div className="hidden sm:block h-10 w-px bg-white/10 mx-1" aria-hidden="true" />

            <div>
              <div className="font-mono text-2xl sm:text-3xl font-bold text-white tabular-nums tracking-tight">
                {livePrice !== null ? livePrice.toFixed(precision) : 'Unavailable'}
              </div>
              {quote?.change !== null && quote?.changePercent !== null && quote ? (
                <div
                  className={`text-xs font-mono tabular-nums flex items-center gap-1 ${
                    changePositive ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  <span>{changePositive ? '▲' : '▼'}</span>
                  <span>
                    {quote.change >= 0 ? '+' : ''}
                    {quote.change.toFixed(precision)} ({quote.changePercent >= 0 ? '+' : ''}
                    {quote.changePercent.toFixed(2)}%) today
                  </span>
                </div>
              ) : (
                <div className="text-xs text-slate-500">Awaiting real-time quote</div>
              )}
            </div>
          </div>

          <div className="flex flex-col lg:items-end gap-2">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Trade With <span className="text-[#D4AF37]">Precision.</span>
            </h2>
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-[#0B101A] border border-white/[0.08]">
                {HERO_TIMEFRAMES.map((tf) => (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => onUpdateChartSettings({ timeframe: tf })}
                    className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      chartSettings.timeframe === tf
                        ? 'bg-[#D4AF37] text-[#07090D]'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {tf}
                  </button>
                ))}
              </div>
              <span className="text-[11px] font-mono text-slate-400">
                AOI Swing Structure · Institutional Sizing
              </span>
            </div>
          </div>
        </div>

        {/* Center Canvas: TradingView Candlestick Chart + Floating AOI Setup Sizing Card */}
        <div className="relative min-h-[430px]">
          <div className="w-full lg:pl-[284px]">
            {candlesLoading ? (
              <div className="h-[430px] flex flex-col items-center justify-center gap-3 text-slate-400">
                <div className="w-8 h-8 rounded-full border-2 border-[#D4AF37]/30 border-t-[#D4AF37] animate-spin" />
                <span className="text-xs font-mono">Loading {selectedSymbol} candles...</span>
              </div>
            ) : candles.length === 0 ? (
              <div className="h-[430px] flex flex-col items-center justify-center px-6 text-center">
                <p className="text-sm font-medium text-red-400">
                  Market Data Unavailable for {selectedSymbol}
                </p>
                <p className="text-xs text-slate-400 mt-1 max-w-md">
                  {candlesError ??
                    'Upstream data provider did not return OHLCV bars. Prices are never fabricated.'}
                </p>
              </div>
            ) : (
              <LightweightChartCanvas
                candles={candles}
                precision={precision}
                height={430}
                backgroundColor="#05080E"
                settings={{
                  ...chartSettings,
                  showLiquidity: false,
                  showBosMarkers: false,
                  showTradeLevels: aoiAnalysis?.classification === 'Confirmed',
                }}
                zones={aoiAnalysis?.zones ?? []}
                tradePlan={aoiAnalysis?.tradePlan ?? null}
                drawings={drawings.filter((d) => d.symbol === selectedSymbol)}
                testId="command-centre-chart"
              />
            )}
          </div>

          {/* Floating Glassmorphic AOI Risk & Setup Desk (Zero Buy/Sell buttons) */}
          <div className="lg:absolute lg:top-5 lg:left-5 lg:w-[276px] p-4 lg:rounded-xl bg-[#0B1019]/92 backdrop-blur-md border-t lg:border border-white/12 shadow-2xl z-10">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
              <div>
                <div className="text-xs font-display font-semibold text-white">AOI Setup Desk</div>
                <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                  Bias:{' '}
                  <span
                    className={
                      aoiAnalysis?.bias === 'Bullish'
                        ? 'text-emerald-400 font-semibold'
                        : aoiAnalysis?.bias === 'Bearish'
                          ? 'text-red-400 font-semibold'
                          : 'text-[#D4AF37] font-semibold'
                    }
                  >
                    {aoiAnalysis?.bias ?? 'Evaluating'}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setOrderMode(orderMode === 'Market' ? 'AOI Limit' : 'Market')}
                className="text-[11px] font-mono text-[#D4AF37] hover:text-[#F3E3AD] px-2 py-1 rounded bg-[#D4AF37]/10 border border-[#D4AF37]/25 whitespace-nowrap cursor-pointer"
              >
                {orderMode}
              </button>
            </div>

            <div className="mt-3 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="ticket-risk" className="text-slate-400">
                  Risk %
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    id="ticket-risk"
                    type="number"
                    min="0.1"
                    max="5"
                    step="0.25"
                    value={riskPercent}
                    onChange={(e) => setRiskPercent(Math.max(0.1, Number(e.target.value) || 0.5))}
                    className="w-16 text-right font-mono text-white bg-white/[0.05] border border-white/10 rounded px-2 py-1 focus:outline-none focus:border-[#D4AF37]"
                  />
                  <span className="font-mono text-slate-400 tabular-nums">
                    (${((accountBalance * riskPercent) / 100).toFixed(0)})
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <label htmlFor="ticket-stop-pips" className="text-slate-400">
                  Stop (pips)
                </label>
                <input
                  id="ticket-stop-pips"
                  type="number"
                  min="2"
                  max="1000"
                  step="1"
                  value={customStopPips}
                  onChange={(e) => setCustomStopPips(Math.max(2, Number(e.target.value) || 20))}
                  className="w-20 text-right font-mono text-white bg-white/[0.05] border border-white/10 rounded px-2 py-1 focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <label htmlFor="ticket-rr" className="text-slate-400">
                  Target R:R
                </label>
                <input
                  id="ticket-rr"
                  type="number"
                  min="1"
                  max="10"
                  step="0.5"
                  value={targetRR}
                  onChange={(e) => setTargetRR(Math.max(1, Number(e.target.value) || 2))}
                  className="w-20 text-right font-mono text-white bg-white/[0.05] border border-white/10 rounded px-2 py-1 focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div className="pt-2 border-t border-white/[0.08] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Planned Entry</span>
                  <span className="font-mono text-white tabular-nums">
                    {ticketPrices ? ticketPrices.entry.toFixed(precision) : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Stop Loss</span>
                  <span className="font-mono text-red-400 tabular-nums">
                    {ticketPrices ? ticketPrices.sl.toFixed(precision) : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Take Profit</span>
                  <span className="font-mono text-emerald-400 tabular-nums">
                    {ticketPrices ? ticketPrices.tp.toFixed(precision) : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Position Size</span>
                  <span className="font-mono font-semibold text-[#F3E3AD] tabular-nums">
                    {riskCalc?.valid ? `${riskCalc.positionLots.toFixed(2)} lots` : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">AOI Gate</span>
                  <span className="font-mono text-slate-200 tabular-nums">
                    {aoiAnalysis ? `${passedCount}/7 · ${aoiAnalysis.classification}` : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Setup Win Chance</span>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      (setupWinEval?.winChancePercent ?? 0) >= 60
                        ? 'text-emerald-400'
                        : (setupWinEval?.winChancePercent ?? 0) >= 45
                          ? 'text-[#D4AF37]'
                          : 'text-red-400'
                    }`}
                  >
                    {setupWinEval && setupWinEval.winChancePercent > 0
                      ? `${setupWinEval.winChancePercent}% · ${setupWinEval.recommendation}`
                      : '—'}
                  </span>
                </div>
              </div>

              <button
                type="button"
                disabled={!riskCalc?.valid}
                onClick={handleRecordSetup}
                className="w-full mt-2 py-2.5 px-3 rounded-lg bg-[#D4AF37] hover:bg-[#E1BE4C] text-[#07090D] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>
                  {riskCalc?.valid
                    ? `Record Setup · ${riskCalc.positionLots.toFixed(2)} lots`
                    : 'Awaiting Market Feed'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('markets', 'terminal')}
                className="w-full py-1 text-[11px] text-slate-400 hover:text-white flex items-center justify-center gap-1 cursor-pointer transition-colors"
              >
                <span>Open Full Chart Terminal</span>
                <ArrowRight className="w-3 h-3" />
              </button>

              {ticketSavedMsg && (
                <div className="flex items-center gap-1.5 text-[11px] text-emerald-400 pt-1">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{ticketSavedMsg}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Market Ticker Strip (clickable real quotes) */}
        <div className="border-t border-white/[0.08] bg-[#04060A] px-4 py-2.5 overflow-x-auto">
          <div className="flex items-center gap-6 min-w-max">
            {TICKER_BAR_SYMBOLS.map((sym) => {
              const q = quotes[sym];
              const spec = getInstrument(sym);
              const active = sym === selectedSymbol;
              const up = (q?.changePercent ?? 0) >= 0;
              return (
                <button
                  key={sym}
                  type="button"
                  onClick={() => onSelectSymbol(sym)}
                  className={`flex items-center gap-2 text-xs font-mono transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? 'text-[#D4AF37]' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <span className="font-semibold">{sym}</span>
                  <span className="tabular-nums text-slate-200">
                    {q?.price !== null && q?.price !== undefined
                      ? q.price.toFixed(spec?.pricePrecision ?? 4)
                      : 'N/A'}
                  </span>
                  {q?.changePercent !== null && q?.changePercent !== undefined && (
                    <span className={`tabular-nums ${up ? 'text-emerald-400' : 'text-red-400'}`}>
                      {up ? '▲' : '▼'}
                      {Math.abs(q.changePercent).toFixed(2)}%
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Top 3 High-Probability Trades (>= 80% Win Chance) */}
      <section
        aria-label="Top High-Probability Setups"
        data-testid="high-probability-setups-panel"
        className="p-5 rounded-xl bg-[#0D1118] border border-[#D4AF37]/25 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/[0.06]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37]">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-white">
                Top 3 High-Probability Trades (80%+)
              </h3>
              <p className="text-xs text-slate-400">
                Live multi-market AOI scan ranked strictly by Weekly trend alignment, condition gate, R:R, and setup win probability.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={scanning}
              onClick={onRescanMarkets}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-xs text-slate-200 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#D4AF37] ${scanning ? 'animate-spin' : ''}`} />
              <span>{scanning ? 'Scanning Markets...' : 'Rescan Markets'}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('scanner', 'scan')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#D4AF37] hover:text-[#F3E3AD] cursor-pointer"
            >
              <span>Full Scanner</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {scanning && scanResults.length === 0 ? (
          <div className="py-8 text-center text-xs font-mono text-slate-400">
            Scanning 18 global markets for ≥80% probability AOI setups...
          </div>
        ) : topHighProbSetups.length === 0 ? (
          <div className="p-4 rounded-lg bg-[#080B10] border border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-400">
              No scanned markets currently meet the strict <span className="text-[#F3E3AD] font-semibold">80%+ institutional AOI threshold</span> ({scanResults.length} markets checked). Use the AOI Scanner to monitor developing pairs without forcing low-odds setups.
            </div>
            <button
              type="button"
              onClick={() => onNavigate('scanner', 'scan')}
              className="px-3 py-1.5 rounded-lg bg-[#D4AF37] text-[#07090D] text-xs font-semibold cursor-pointer shrink-0"
            >
              View All Developing Setups
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {topHighProbSetups.map(({ analysis, evaluation, passedCount: pCount }) => {
              const spec = getInstrument(analysis.symbol);
              const prec = spec?.pricePrecision ?? 5;
              const plan = analysis.tradePlan;
              const isBuy = plan?.direction === 'Buy';
              return (
                <div
                  key={analysis.symbol}
                  className="p-4 rounded-xl bg-[#080B10] border border-white/[0.08] hover:border-[#D4AF37]/40 transition-colors flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-display text-base font-bold text-white">
                          {analysis.symbol}
                        </span>
                        <span
                          className={`text-[11px] font-mono font-semibold ${
                            isBuy ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          {plan?.direction ?? analysis.bias}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {spec?.name ?? analysis.symbol} · {pCount}/7 AOI ({analysis.classification})
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-mono text-xl font-bold text-emerald-400 tabular-nums">
                        {evaluation.winChancePercent}%
                      </div>
                      <div className="text-[10px] font-mono text-[#D4AF37]">Win Chance</div>
                    </div>
                  </div>

                  {plan && (
                    <div className="grid grid-cols-3 gap-2 p-2.5 rounded-lg bg-[#0C1018] border border-white/[0.05] text-[11px] font-mono tabular-nums">
                      <div>
                        <div className="text-slate-500">Entry</div>
                        <div className="text-white font-semibold">{plan.entry.toFixed(prec)}</div>
                      </div>
                      <div>
                        <div className="text-slate-500">Stop Loss</div>
                        <div className="text-red-400 font-semibold">{plan.stopLoss.toFixed(prec)}</div>
                      </div>
                      <div>
                        <div className="text-slate-500">TP ({plan.riskReward1}R)</div>
                        <div className="text-emerald-400 font-semibold">
                          {plan.takeProfit1.toFixed(prec)}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onSelectSymbol(analysis.symbol)}
                      className="flex-1 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-xs text-slate-200 font-medium cursor-pointer transition-colors"
                    >
                      Load Terminal
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectSymbol(analysis.symbol);
                        onNavigate('markets', 'terminal');
                      }}
                      className="flex-1 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#E1BE4C] text-xs text-[#07090D] font-semibold cursor-pointer transition-colors"
                    >
                      Open Chart
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Executive Performance KPI Strip (computed strictly from actual recorded trades) */}
      <section aria-label="Portfolio Key Metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-[#0D1118] border border-white/[0.08]">
          <div className="text-xs text-slate-400">Net R-Multiple</div>
          <div
            className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
              analytics.netR >= 0 ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {analytics.netR >= 0 ? '+' : ''}
            {analytics.netR.toFixed(2)}R
          </div>
          <div className="mt-1 text-xs font-mono text-slate-500 tabular-nums">
            {analytics.netPnl >= 0 ? '+' : ''}${analytics.netPnl.toLocaleString()} realized
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#0D1118] border border-white/[0.08]">
          <div className="text-xs text-slate-400">Win Rate</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-white tabular-nums">
            {analytics.winRate.toFixed(1)}%
          </div>
          <div className="mt-1 text-xs font-mono text-slate-500 tabular-nums">
            {analytics.winningTrades}W · {analytics.losingTrades}L · {analytics.breakevenTrades}BE
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#0D1118] border border-white/[0.08]">
          <div className="text-xs text-slate-400">Profit Factor</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-[#F3E3AD] tabular-nums">
            {analytics.profitFactor.toFixed(2)}
          </div>
          <div className="mt-1 text-xs font-mono text-slate-500 tabular-nums">
            Avg R: {analytics.expectancyR >= 0 ? '+' : ''}
            {analytics.expectancyR.toFixed(2)}R / trade
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#0D1118] border border-white/[0.08]">
          <div className="text-xs text-slate-400">Max Drawdown</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-red-400 tabular-nums">
            -{analytics.maxDrawdownR.toFixed(2)}R
          </div>
          <div className="mt-1 text-xs font-mono text-slate-500 tabular-nums">
            -{analytics.maxDrawdownPercent.toFixed(2)}% peak-to-trough
          </div>
        </div>
      </section>

      {/* Split Grid: AOI Swing Engine Snapshot + Active Watchlist & Recent Journal */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* AOI Strategy Live Engine Card */}
        <section className="xl:col-span-7 p-5 rounded-xl bg-[#0D1118] border border-white/[0.08] flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.06]">
              <div>
                <div className="flex items-center gap-2">
                  <Crosshair className="w-4 h-4 text-[#D4AF37]" />
                  <h3 className="font-display text-base font-semibold text-white">
                    AOI Strategy Engine · {selectedSymbol}
                  </h3>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  Weekly bias → Daily AOI → Liquidity sweep → 4H structure & EMA → 30M BOS
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('scanner', 'scan')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D4AF37] hover:text-[#F3E3AD] whitespace-nowrap cursor-pointer"
              >
                <span>Open Scanner</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {aoiLoading ? (
              <div className="py-12 text-center text-xs font-mono text-slate-400">
                Evaluating multi-timeframe AOI structure...
              </div>
            ) : !aoiAnalysis ? (
              <div className="py-12 text-center text-xs text-slate-400">
                Select an instrument to inspect AOI conditions.
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg bg-[#080B10] border border-white/[0.06]">
                  <div className="flex items-center gap-3">
                    {aoiAnalysis.bias === 'Bullish' ? (
                      <TrendingUp className="w-5 h-5 text-emerald-400" />
                    ) : aoiAnalysis.bias === 'Bearish' ? (
                      <TrendingDown className="w-5 h-5 text-red-400" />
                    ) : (
                      <Crosshair className="w-5 h-5 text-slate-400" />
                    )}
                    <div>
                      <div className="text-xs text-slate-400">
                        Weekly Bias: <span className="text-white font-semibold">{aoiAnalysis.bias}</span>
                        <span className="mx-2 text-slate-600">·</span>
                        Classification:{' '}
                        <span
                          className={`font-semibold ${
                            aoiAnalysis.classification === 'Confirmed'
                              ? 'text-emerald-400'
                              : aoiAnalysis.classification === 'Developing'
                                ? 'text-[#D4AF37]'
                                : 'text-red-400'
                          }`}
                        >
                          {aoiAnalysis.classification}
                        </span>
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5">{aoiAnalysis.summary}</div>
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="font-mono text-xl font-bold text-white tabular-nums">
                      {aoiAnalysis.score}/100
                    </div>
                    {aoiAnalysis.scoreCappedByGate && (
                      <div className="text-[11px] text-[#D4AF37]">Gated by mandatory rule</div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {aoiAnalysis.conditions.map((cond) => (
                    <div
                      key={cond.key}
                      className="p-3 rounded-lg bg-white/[0.02] border border-white/[0.06] flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-white truncate">
                          {cond.timeframe} · {cond.label}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">
                          {cond.detail}
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-mono font-semibold shrink-0 whitespace-nowrap ${
                          cond.state === 'Passed'
                            ? 'text-emerald-400'
                            : cond.state === 'Failed'
                              ? 'text-red-400'
                              : cond.state === 'Waiting'
                                ? 'text-[#D4AF37]'
                                : 'text-slate-500'
                        }`}
                      >
                        {cond.state}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Right Column: Watchlist Pulse & Recent Journal */}
        <section className="xl:col-span-5 space-y-6">
          <div className="p-5 rounded-xl bg-[#0D1118] border border-white/[0.08]">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.06]">
              <h3 className="font-display text-base font-semibold text-white">Watchlist Focus</h3>
              <button
                type="button"
                onClick={() => onNavigate('markets', 'alerts')}
                className="text-xs text-[#D4AF37] hover:text-[#F3E3AD] cursor-pointer"
              >
                Manage Watchlist
              </button>
            </div>
            <div className="mt-3 divide-y divide-white/[0.06]">
              {watchlist.slice(0, 5).map((item) => {
                const q = quotes[item.symbol];
                const spec = getInstrument(item.symbol);
                const pct = q?.changePercent ?? null;
                return (
                  <button
                    key={item.symbol}
                    type="button"
                    onClick={() => onSelectSymbol(item.symbol)}
                    className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.02] px-1 rounded transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-mono font-semibold text-white">
                        {item.symbol}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate max-w-[210px]">
                        {item.keyLevels || spec?.name}
                      </div>
                    </div>
                    <div className="text-right font-mono shrink-0">
                      <div className="text-sm text-white tabular-nums">
                        {q?.price !== null && q?.price !== undefined
                          ? q.price.toFixed(spec?.pricePrecision ?? 4)
                          : 'Unavailable'}
                      </div>
                      {pct !== null && (
                        <div
                          className={`text-[11px] tabular-nums ${
                            pct >= 0 ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          {pct >= 0 ? '+' : ''}
                          {pct.toFixed(2)}%
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-5 rounded-xl bg-[#0D1118] border border-white/[0.08]">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.06]">
              <h3 className="font-display text-base font-semibold text-white">Recent Executions</h3>
              <button
                type="button"
                onClick={() => onNavigate('journal', 'log')}
                className="text-xs text-[#D4AF37] hover:text-[#F3E3AD] cursor-pointer"
              >
                Full Journal
              </button>
            </div>
            {trades.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                No trades recorded yet. Use the AOI Desk above or Log Trade to add your first entry.
              </div>
            ) : (
              <div className="mt-3 divide-y divide-white/[0.06]">
                {trades.slice(0, 4).map((t) => (
                  <div key={t.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-mono font-semibold text-white">
                        {t.market}{' '}
                        <span className={t.direction === 'Buy' ? 'text-emerald-400' : 'text-red-400'}>
                          {t.direction}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {t.entryDate.slice(0, 10)} · {t.timeframe} · Quality {t.setupQuality}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div
                        className={`text-xs font-semibold ${
                          t.result === 'Win'
                            ? 'text-emerald-400'
                            : t.result === 'Loss'
                              ? 'text-red-400'
                              : t.result === 'Open'
                                ? 'text-[#D4AF37]'
                                : 'text-slate-300'
                        }`}
                      >
                        {t.result === 'Open'
                          ? 'Open'
                          : `${t.rMultiple >= 0 ? '+' : ''}${t.rMultiple.toFixed(2)}R`}
                      </div>
                      <div className="text-[11px] text-slate-500">{t.result}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
