import {
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  Bot,
  ChevronDown,
  Eraser,
  GitBranch,
  Layers,
  Lock,
  Minus,
  MousePointer,
  PanelRight,
  Search,
  SeparatorVertical,
  Square,
  Target,
  TrendingUp as TrendIcon,
  Undo2,
  Unlock,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  getActiveSessionsUtc,
  getInstrument,
  INSTRUMENTS,
  MARKET_CATEGORIES,
} from '../domain/instruments';
import { evaluateTradeSetupWinChance } from '../domain/setupEvaluator';
import type {
  AoiAnalysisResult,
  Candle,
  ChartDrawing,
  ChartSettings,
  MarketCategory,
  MarketQuote,
  Timeframe,
  TradeDirection,
  TradeRecord,
} from '../domain/types';
import { FeedStatusText } from './FeedStatusText';
import { LightweightChartCanvas, type ActiveCanvasTool } from './LightweightChartCanvas';

interface ChartTerminalViewProps {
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
  chartSettings: ChartSettings;
  onUpdateChartSettings: (patch: Partial<ChartSettings>) => void;
  drawings: ChartDrawing[];
  onAddDrawing: (drawing: ChartDrawing) => void;
  onDeleteDrawing: (id: string) => void;
  onClearDrawings: (symbol: string) => void;
  isInWatchlist: boolean;
  onToggleWatchlist: (symbol: string) => void;
  onPrefillRiskCalculator: (entry: number, sl: number, tp: number) => void;
  trades: TradeRecord[];
  onOpenAiAssistant?: (planned?: {
    direction: string;
    entry: number;
    stopLoss: number;
    takeProfit: number;
  }) => void;
  sectionTitle?: string;
}

const TIMEFRAMES: Timeframe[] = ['30M', '1H', '4H', '1D', '1W'];

const DRAW_COLORS = [
  { hex: '#D4AF37', label: 'Gold' },
  { hex: '#10B981', label: 'Emerald' },
  { hex: '#EF4444', label: 'Crimson' },
  { hex: '#60A5FA', label: 'Azure' },
  { hex: '#E2E8F0', label: 'Silver' },
];

const DRAWING_TOOLS: { id: ActiveCanvasTool; label: string; icon: typeof MousePointer }[] = [
  { id: 'cursor', label: 'Pointer / Crosshair', icon: MousePointer },
  { id: 'trendline', label: 'Trendline', icon: TrendIcon },
  { id: 'ray', label: 'Ray Line', icon: ArrowUpRight },
  { id: 'horizontal', label: 'Horizontal Line (S/R)', icon: Minus },
  { id: 'vertical', label: 'Vertical Time Line', icon: SeparatorVertical },
  { id: 'rectangle', label: 'Rectangle Zone', icon: Square },
  { id: 'fibonacci', label: 'Fib Retracement', icon: GitBranch },
  { id: 'aoi_box', label: 'Manual AOI Box', icon: Layers },
  { id: 'buy_setup', label: 'Long Position (Buy)', icon: Target },
  { id: 'sell_setup', label: 'Short Position (Sell)', icon: Target },
];

export function ChartTerminalView({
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
  chartSettings,
  onUpdateChartSettings,
  drawings,
  onAddDrawing,
  onDeleteDrawing,
  onClearDrawings,
  isInWatchlist,
  onToggleWatchlist,
  onPrefillRiskCalculator,
  trades,
  onOpenAiAssistant,
  sectionTitle,
}: ChartTerminalViewProps) {
  const [marketsOpen, setMarketsOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<MarketCategory | 'All'>('All');
  const [activeTool, setActiveTool] = useState<ActiveCanvasTool>('cursor');
  const [stayInDrawMode, setStayInDrawMode] = useState(false);
  const [activeColor, setActiveColor] = useState<string>('#D4AF37');
  const [pendingPoint, setPendingPoint] = useState<{ time: number; price: number } | null>(null);
  const [hoveredCandle, setHoveredCandle] = useState<Candle | null>(null);

  const inst = getInstrument(selectedSymbol);
  const quote = quotes[selectedSymbol];
  const precision = inst?.pricePrecision ?? 5;
  const pipSize = inst?.pipSize ?? 0.0001;

  const symbolDrawings = useMemo(
    () => drawings.filter((d) => d.symbol === selectedSymbol),
    [drawings, selectedSymbol],
  );

  const latestChartBracket = useMemo(
    () => [...symbolDrawings].reverse().find((d) => d.type === 'entry_sl_tp'),
    [symbolDrawings],
  );

  const liveMidPrice =
    quote?.price ?? (candles.length > 0 ? candles[candles.length - 1].close : 1);

  const [evalDirection, setEvalDirection] = useState<TradeDirection>('Buy');
  const [evalEntry, setEvalEntry] = useState<number>(liveMidPrice);
  const [evalSl, setEvalSl] = useState<number>(liveMidPrice - pipSize * 30);
  const [evalTp, setEvalTp] = useState<number>(liveMidPrice + pipSize * 60);

  useEffect(() => {
    setHoveredCandle(null);
  }, [selectedSymbol, chartSettings.timeframe]);

  useEffect(() => {
    if (latestChartBracket && latestChartBracket.stopLoss && latestChartBracket.takeProfit) {
      setEvalDirection(latestChartBracket.direction ?? 'Buy');
      setEvalEntry(Number(latestChartBracket.price1.toFixed(precision)));
      setEvalSl(Number(latestChartBracket.stopLoss.toFixed(precision)));
      setEvalTp(Number(latestChartBracket.takeProfit.toFixed(precision)));
    } else if (aoiAnalysis?.tradePlan) {
      setEvalDirection(aoiAnalysis.tradePlan.direction);
      setEvalEntry(Number(aoiAnalysis.tradePlan.entry.toFixed(precision)));
      setEvalSl(Number(aoiAnalysis.tradePlan.stopLoss.toFixed(precision)));
      setEvalTp(Number(aoiAnalysis.tradePlan.takeProfit1.toFixed(precision)));
    } else if (liveMidPrice) {
      const dir: TradeDirection = aoiAnalysis?.bias === 'Bearish' ? 'Sell' : 'Buy';
      setEvalDirection(dir);
      setEvalEntry(Number(liveMidPrice.toFixed(precision)));
      setEvalSl(
        Number(
          (dir === 'Buy' ? liveMidPrice - pipSize * 30 : liveMidPrice + pipSize * 30).toFixed(
            precision,
          ),
        ),
      );
      setEvalTp(
        Number(
          (dir === 'Buy' ? liveMidPrice + pipSize * 60 : liveMidPrice - pipSize * 60).toFixed(
            precision,
          ),
        ),
      );
    }
  }, [selectedSymbol, latestChartBracket, aoiAnalysis, liveMidPrice, pipSize, precision]);

  const winEvaluation = useMemo(
    () =>
      evaluateTradeSetupWinChance({
        symbol: selectedSymbol,
        direction: evalDirection,
        entry: evalEntry,
        stopLoss: evalSl,
        takeProfit: evalTp,
        aoiAnalysis,
        drawings: symbolDrawings,
        historicalTrades: trades,
      }),
    [selectedSymbol, evalDirection, evalEntry, evalSl, evalTp, aoiAnalysis, symbolDrawings, trades],
  );

  const filteredMarkets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return INSTRUMENTS.filter((item) => {
      const catMatch = categoryFilter === 'All' || item.category === categoryFilter;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        item.symbol.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, categoryFilter]);

  const sessions = getActiveSessionsUtc();
  const displayCandle = hoveredCandle ?? (candles.length > 0 ? candles[candles.length - 1] : null);

  const completeTwoPointDrawing = (
    tool: ActiveCanvasTool,
    p1: { time: number; price: number },
    p2: { time: number; price: number },
  ) => {
    const labelMap: Record<string, string> = {
      trendline: 'Trendline',
      ray: 'Ray Line',
      rectangle: 'Rect Zone',
      aoi_box: 'Manual AOI',
      fibonacci: 'Fib Retracement',
    };
    onAddDrawing({
      id: `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      symbol: selectedSymbol,
      type: tool as ChartDrawing['type'],
      label: labelMap[tool] ?? 'Drawing',
      color: activeColor,
      price1: Number(p1.price.toFixed(precision)),
      price2: Number(p2.price.toFixed(precision)),
      time1: p1.time,
      time2: p2.time,
    });
    setPendingPoint(null);
    if (!stayInDrawMode) {
      setActiveTool('cursor');
    }
  };

  const handleChartClick = (pt: { time: number; price: number }) => {
    const roundedPrice = Number(pt.price.toFixed(precision));
    if (activeTool === 'horizontal') {
      onAddDrawing({
        id: `drw-${Date.now()}`,
        symbol: selectedSymbol,
        type: 'horizontal',
        label: `S/R ${roundedPrice}`,
        color: activeColor,
        price1: roundedPrice,
      });
      if (!stayInDrawMode) setActiveTool('cursor');
      return;
    }

    if (activeTool === 'vertical') {
      onAddDrawing({
        id: `drw-${Date.now()}`,
        symbol: selectedSymbol,
        type: 'vertical',
        label: new Date(pt.time * 1000).toISOString().slice(5, 16).replace('T', ' '),
        color: activeColor,
        price1: roundedPrice,
        time1: pt.time,
      });
      if (!stayInDrawMode) setActiveTool('cursor');
      return;
    }

    if (activeTool === 'buy_setup' || activeTool === 'sell_setup') {
      const dir: TradeDirection = activeTool === 'buy_setup' ? 'Buy' : 'Sell';
      const slPrice = Number(
        (dir === 'Buy' ? roundedPrice - pipSize * 30 : roundedPrice + pipSize * 30).toFixed(
          precision,
        ),
      );
      const tpPrice = Number(
        (dir === 'Buy' ? roundedPrice + pipSize * 60 : roundedPrice - pipSize * 60).toFixed(
          precision,
        ),
      );
      onAddDrawing({
        id: `drw-${Date.now()}`,
        symbol: selectedSymbol,
        type: 'entry_sl_tp',
        label: `${dir} Setup`,
        color: dir === 'Buy' ? '#10B981' : '#EF4444',
        price1: roundedPrice,
        time1: pt.time,
        stopLoss: slPrice,
        takeProfit: tpPrice,
        direction: dir,
      });
      setEvalDirection(dir);
      setEvalEntry(roundedPrice);
      setEvalSl(slPrice);
      setEvalTp(tpPrice);
      if (!stayInDrawMode) setActiveTool('cursor');
      return;
    }

    if (
      activeTool === 'trendline' ||
      activeTool === 'ray' ||
      activeTool === 'rectangle' ||
      activeTool === 'aoi_box' ||
      activeTool === 'fibonacci'
    ) {
      if (!pendingPoint) {
        setPendingPoint({ time: pt.time, price: roundedPrice });
      } else {
        completeTwoPointDrawing(activeTool, pendingPoint, { time: pt.time, price: roundedPrice });
      }
    }
  };

  return (
    <div className="space-y-3">
      {sectionTitle && (
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
          <div>
            <h2 className="font-display text-lg font-bold text-white">{sectionTitle}</h2>
            <p className="text-xs text-slate-400">
              TradingView-style full canvas with left drawing rail, live market quotes, and trade setup win evaluator.
            </p>
          </div>
        </div>
      )}

      {/* Top TradingView Control Bar */}
      <div className="relative rounded-xl bg-chrome border border-white/[0.08] px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        {/* Left: Symbol Dropdown Trigger + Live Price + Timeframes */}
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={() => setMarketsOpen((v) => !v)}
            aria-label="Toggle Market Directory"
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-raised hover:bg-raised-hover border border-white/10 text-left cursor-pointer transition-colors"
          >
            <Search className="w-3.5 h-3.5 text-brass" />
            <span className="font-display font-bold text-sm text-white">{selectedSymbol}</span>
            <span className="hidden md:inline text-xs text-slate-400">{inst?.name}</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={() => onToggleWatchlist(selectedSymbol)}
            aria-label={isInWatchlist ? 'Remove from watchlist' : 'Add to watchlist'}
            className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-brass cursor-pointer"
          >
            {isInWatchlist ? (
              <BookmarkCheck className="w-4 h-4" />
            ) : (
              <Bookmark className="w-4 h-4" />
            )}
          </button>

          <div className="h-5 w-px bg-white/10 hidden sm:block" />

          {/* Timeframes */}
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-terminal border border-white/[0.08]">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => onUpdateChartSettings({ timeframe: tf })}
                className={`px-2 py-1 rounded text-xs font-mono font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  chartSettings.timeframe === tf
                    ? 'bg-brass text-ink'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>

          <div className="h-5 w-px bg-white/10 hidden lg:block" />

          {/* Indicators */}
          <div className="hidden lg:flex items-center gap-1 text-[11px]">
            {(
              [
                { key: 'showEma20', label: 'EMA 20' },
                { key: 'showEma50', label: 'EMA 50' },
                { key: 'showVolume', label: 'Vol' },
                { key: 'showAoiZones', label: 'AOI' },
                { key: 'showLiquidity', label: 'Liq' },
                { key: 'showBosMarkers', label: 'BOS' },
              ] as const
            ).map((ind) => {
              const on = chartSettings[ind.key];
              return (
                <button
                  key={ind.key}
                  type="button"
                  onClick={() => onUpdateChartSettings({ [ind.key]: !on })}
                  className={`px-2 py-1 rounded font-mono transition-colors cursor-pointer whitespace-nowrap ${
                    on
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'text-slate-500 hover:text-slate-300 border border-white/[0.06]'
                  }`}
                >
                  {ind.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Feed + Setup Win-Chance + AI + Inspector Toggle */}
        <div className="flex flex-wrap items-center gap-2">
          {candlesLoading ? (
            <span className="text-xs font-mono text-slate-400">Loading chart feed…</span>
          ) : (
            <FeedStatusText
              status={candlesStatus}
              provider={candlesProvider}
              delayNote={candlesDelayNote}
              error={candlesError}
            />
          )}

          <button
            type="button"
            onClick={() => setInspectorOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-mono font-semibold cursor-pointer transition-colors ${
              inspectorOpen
                ? 'bg-brass/15 border-brass/40 text-brass-soft'
                : 'bg-raised border-white/10 text-slate-300 hover:text-white'
            }`}
          >
            <PanelRight className="w-3.5 h-3.5" />
            <span>
              Win: {winEvaluation.winChancePercent}%
            </span>
          </button>

          {onOpenAiAssistant && (
            <button
              type="button"
              onClick={() =>
                onOpenAiAssistant({
                  direction: evalDirection,
                  entry: evalEntry,
                  stopLoss: evalSl,
                  takeProfit: evalTp,
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brass hover:bg-brass-hover text-ink text-xs font-semibold cursor-pointer transition-colors"
            >
              <Bot className="w-3.5 h-3.5" />
              <span>Ask AI</span>
            </button>
          )}
        </div>

        {/* Floating Market Directory Popover (42 instruments) */}
        {marketsOpen && (
          <div className="absolute left-3 top-[60px] z-40 w-[340px] max-w-[92vw] rounded-xl bg-panel border border-white/15 shadow-2xl overflow-hidden">
            <div className="p-3 border-b border-white/[0.08] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-display text-xs font-semibold text-white">
                  All Markets ({filteredMarkets.length})
                </span>
                <button
                  type="button"
                  onClick={() => setMarketsOpen(false)}
                  aria-label="Close market directory"
                  className="p-1 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search EURUSD, XAUUSD, BTC..."
                  aria-label="Search markets"
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-terminal border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-brass"
                />
              </div>
              <div className="flex flex-wrap gap-1">
                {(['All', ...MARKET_CATEGORIES] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-2 py-0.5 rounded text-[10px] font-medium cursor-pointer ${
                      categoryFilter === cat
                        ? 'bg-brass text-ink font-semibold'
                        : 'bg-white/[0.04] text-slate-400 hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="max-h-72 overflow-y-auto divide-y divide-white/[0.05]">
              {filteredMarkets.map((item) => {
                const q = quotes[item.symbol];
                const active = item.symbol === selectedSymbol;
                const pct = q?.changePercent ?? null;
                return (
                  <button
                    key={item.symbol}
                    type="button"
                    onClick={() => {
                      onSelectSymbol(item.symbol);
                      setMarketsOpen(false);
                    }}
                    className={`w-full px-3.5 py-2 flex items-center justify-between gap-2 text-left cursor-pointer ${
                      active ? 'bg-brass/12' : 'hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-semibold text-white">{item.symbol}</div>
                      <div className="text-[10px] text-slate-400 truncate max-w-[160px]">
                        {item.name}
                      </div>
                    </div>
                    <div className="text-right font-mono shrink-0">
                      <div className="text-xs text-slate-200 tabular-nums">
                        {q?.price !== null && q?.price !== undefined
                          ? q.price.toFixed(item.pricePrecision)
                          : '—'}
                      </div>
                      {pct !== null && (
                        <div
                          className={`text-[10px] tabular-nums ${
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
        )}
      </div>

      {/* TradingView Main Workspace: Left Vertical Drawing Rail + Wide Chart + Optional Right Inspector */}
      <div className="flex flex-col lg:flex-row gap-3 items-stretch">
        {/* Left Vertical Drawing Tools Rail (TradingView style) */}
        <aside
          aria-label="Chart Drawing Tools"
          className="w-full lg:w-12 rounded-xl bg-chrome border border-white/[0.08] p-1.5 flex lg:flex-col items-center gap-1 overflow-x-auto lg:overflow-visible shrink-0"
        >
          {DRAWING_TOOLS.map((tool) => {
            const Icon = tool.icon;
            const active = activeTool === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                title={tool.label}
                aria-label={tool.label}
                onClick={() => {
                  setActiveTool(tool.id);
                  setPendingPoint(null);
                }}
                className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-brass text-ink'
                    : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <Icon className="w-4 h-4" />
              </button>
            );
          })}

          <div className="w-px h-6 lg:w-7 lg:h-px bg-white/10 my-0.5 shrink-0" />

          {/* Stay in Drawing Mode Toggle */}
          <button
            type="button"
            title={stayInDrawMode ? 'Stay in Drawing Mode: ON' : 'Stay in Drawing Mode: OFF'}
            aria-label="Stay in Drawing Mode"
            aria-pressed={stayInDrawMode}
            onClick={() => setStayInDrawMode((v) => !v)}
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
              stayInDrawMode
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            {stayInDrawMode ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
          </button>

          <div className="w-px h-6 lg:w-7 lg:h-px bg-white/10 my-0.5 shrink-0" />

          {/* Color Dots */}
          <div className="flex lg:flex-col items-center gap-1.5 py-1 shrink-0">
            {DRAW_COLORS.map((c) => (
              <button
                key={c.hex}
                type="button"
                title={`Color: ${c.label}`}
                aria-label={`Drawing color ${c.label}`}
                onClick={() => setActiveColor(c.hex)}
                className={`w-4 h-4 rounded-full cursor-pointer border transition-transform ${
                  activeColor === c.hex ? 'border-white scale-120' : 'border-white/20'
                }`}
                style={{ backgroundColor: c.hex }}
              />
            ))}
          </div>

          {symbolDrawings.length > 0 && (
            <>
              <div className="w-px h-6 lg:w-7 lg:h-px bg-white/10 my-0.5 shrink-0" />
              <button
                type="button"
                title="Undo Last Drawing"
                aria-label="Undo Last Drawing"
                onClick={() => {
                  const last = symbolDrawings[symbolDrawings.length - 1];
                  if (last) onDeleteDrawing(last.id);
                }}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.06] shrink-0 cursor-pointer"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                title={`Clear All (${symbolDrawings.length})`}
                aria-label="Clear All Drawings"
                onClick={() => onClearDrawings(selectedSymbol)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-red-400 hover:bg-red-500/15 shrink-0 cursor-pointer"
              >
                <Eraser className="w-4 h-4" />
              </button>
            </>
          )}
        </aside>

        {/* Center Expansive Vertical TradingView Chart Surface */}
        <section className="flex-1 min-w-0 flex flex-col gap-3">
          <div className="rounded-xl bg-terminal border border-white/[0.08] overflow-hidden relative flex flex-col h-[520px] lg:h-[calc(100vh-146px)] lg:min-h-[680px]">
            {/* Active Tool Guidance Banner */}
            {activeTool !== 'cursor' && (
              <div className="shrink-0 px-4 py-1.5 bg-brass/12 border-b border-brass/25 text-[11px] font-mono text-brass-soft flex items-center justify-between gap-2">
                <span>
                  {activeTool === 'horizontal' && 'H-Line: Click anywhere on the chart to place level.'}
                  {activeTool === 'vertical' && 'V-Line: Click anywhere on the chart to mark time line.'}
                  {(activeTool === 'buy_setup' || activeTool === 'sell_setup') &&
                    `Click on the chart to place a ${
                      activeTool === 'buy_setup' ? 'Buy' : 'Sell'
                    } Position Box & evaluate win probability.`}
                  {(activeTool === 'trendline' ||
                    activeTool === 'ray' ||
                    activeTool === 'rectangle' ||
                    activeTool === 'aoi_box' ||
                    activeTool === 'fibonacci') &&
                    (pendingPoint
                      ? `Anchor 1 locked at ${pendingPoint.price}. Move mouse and click Anchor 2 to complete.`
                      : `Drag across the chart OR click two points to draw ${
                          DRAWING_TOOLS.find((t) => t.id === activeTool)?.label
                        }.`)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTool('cursor');
                    setPendingPoint(null);
                  }}
                  className="text-slate-300 hover:text-white underline cursor-pointer shrink-0"
                >
                  Cancel
                </button>
              </div>
            )}

            {/* Floating TradingView OHLC Readout Legend */}
            {displayCandle && (
              <div className="shrink-0 pointer-events-none px-4 pt-2.5 pb-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono bg-terminal/90 border-b border-white/[0.04]">
                <span className="font-semibold text-white">
                  {selectedSymbol} · {chartSettings.timeframe}
                </span>
                <span className="text-slate-400">
                  O <span className="text-slate-200 tabular-nums">{displayCandle.open.toFixed(precision)}</span>
                </span>
                <span className="text-slate-400">
                  H <span className="text-emerald-400 tabular-nums">{displayCandle.high.toFixed(precision)}</span>
                </span>
                <span className="text-slate-400">
                  L <span className="text-red-400 tabular-nums">{displayCandle.low.toFixed(precision)}</span>
                </span>
                <span className="text-slate-400">
                  C{' '}
                  <span
                    className={`tabular-nums ${
                      displayCandle.close >= displayCandle.open ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {displayCandle.close.toFixed(precision)}
                  </span>
                </span>
                {quote?.changePercent !== null && quote?.changePercent !== undefined && (
                  <span
                    className={`tabular-nums ${
                      quote.changePercent >= 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {quote.changePercent >= 0 ? '+' : ''}
                    {quote.changePercent.toFixed(2)}%
                  </span>
                )}
              </div>
            )}

            {/* Main Interactive Chart Canvas filling full vertical height */}
            <div className="flex-1 min-h-0 p-1">
              {candlesLoading ? (
                <div className="h-full flex flex-col items-center justify-center gap-3 text-slate-400">
                  <div className="w-8 h-8 rounded-full border-2 border-brass/30 border-t-brass animate-spin" />
                  <span className="text-xs font-mono">
                    Fetching {selectedSymbol} {chartSettings.timeframe} OHLCV...
                  </span>
                </div>
              ) : candles.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center px-6 text-center">
                  <div className="text-sm font-semibold text-red-400">Chart Data Unavailable</div>
                  <p className="text-xs text-slate-400 mt-1 max-w-md">
                    {candlesError ?? 'Unable to load historical candles from market provider.'}
                  </p>
                </div>
              ) : (
                <LightweightChartCanvas
                  key={`${selectedSymbol}:${chartSettings.timeframe}`}
                  candles={candles}
                  precision={precision}
                  height={680}
                  fillHeight
                  preserveVisibleRange
                  settings={chartSettings}
                  zones={aoiAnalysis?.zones ?? []}
                  liquidityLevels={aoiAnalysis?.liquidityLevels ?? []}
                  structureEvents={aoiAnalysis?.structureEvents ?? []}
                  tradePlan={aoiAnalysis?.tradePlan ?? null}
                  drawings={symbolDrawings}
                  activeTool={activeTool}
                  activeColor={activeColor}
                  pendingPoint={pendingPoint}
                  interactiveDrawActive={activeTool !== 'cursor'}
                  onChartClick={handleChartClick}
                  onTwoPointDraw={(p1, p2) => completeTwoPointDrawing(activeTool, p1, p2)}
                  onHoverCandle={setHoveredCandle}
                  testId="terminal-main-chart"
                />
              )}
            </div>
          </div>

          {/* Bottom Strip: Saved Drawings & Market Sessions */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl bg-panel border border-white/[0.08]">
              <h3 className="text-xs font-semibold text-slate-300 mb-2">
                Saved Drawings ({symbolDrawings.length})
              </h3>
              {symbolDrawings.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Pick any tool from the left drawing rail (Rectangle, Trendline, Ray, Fib, Lines) and click directly on the chart.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-24 overflow-y-auto">
                  {symbolDrawings.map((d) => (
                    <div key={d.id} className="flex items-center justify-between text-xs gap-2">
                      <span className="flex items-center gap-2 font-mono text-slate-300 truncate">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: d.color }}
                        />
                        <span className="truncate">
                          {d.label} ({d.price1.toFixed(precision)}
                          {d.price2 !== undefined ? ` → ${d.price2.toFixed(precision)}` : ''})
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onDeleteDrawing(d.id)}
                        className="text-red-400 hover:text-red-300 text-[11px] shrink-0 cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-panel border border-white/[0.08]">
              <h3 className="text-xs font-semibold text-slate-300 mb-2">
                Global FX Sessions (UTC)
              </h3>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
                {sessions.map((s) => (
                  <div key={s.name} className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">{s.name}</span>
                    <span className={`font-mono ${s.open ? 'text-emerald-400' : 'text-slate-500'}`}>
                      {s.open ? 'Open' : 'Closed'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Right Collapsible Inspector Rail: Setup Win-Chance + AOI Conditions */}
        {inspectorOpen && (
          <aside className="w-full lg:w-[320px] lg:max-h-[calc(100vh-146px)] lg:overflow-y-auto shrink-0 space-y-3 pr-0.5">
            {/* Setup Win Probability Card */}
            <div
              data-testid="setup-win-chance-card"
              className="rounded-xl bg-panel border border-brass/30 p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-brass">
                    Setup Win Chance
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">{winEvaluation.verdict}</div>
                </div>
                <div className="text-right">
                  <div
                    className={`font-mono text-2xl font-bold tabular-nums ${
                      winEvaluation.winChancePercent >= 60
                        ? 'text-emerald-400'
                        : winEvaluation.winChancePercent >= 45
                          ? 'text-brass'
                          : 'text-red-400'
                    }`}
                  >
                    {winEvaluation.winChancePercent}%
                  </div>
                  <div
                    className={`text-[10px] font-mono font-semibold ${
                      winEvaluation.recommendation === 'Take Setup'
                        ? 'text-emerald-400'
                        : winEvaluation.recommendation === 'Wait for Trigger'
                          ? 'text-brass'
                          : 'text-red-400'
                    }`}
                  >
                    {winEvaluation.recommendation}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="col-span-2 grid grid-cols-2 gap-1.5">
                  {(['Buy', 'Sell'] as const).map((dir) => (
                    <button
                      key={dir}
                      type="button"
                      onClick={() => {
                        setEvalDirection(dir);
                        const dist = Math.max(pipSize * 20, Math.abs(evalEntry - evalSl));
                        setEvalSl(
                          Number(
                            (dir === 'Buy' ? evalEntry - dist : evalEntry + dist).toFixed(precision),
                          ),
                        );
                        setEvalTp(
                          Number(
                            (dir === 'Buy' ? evalEntry + dist * 2 : evalEntry - dist * 2).toFixed(
                              precision,
                            ),
                          ),
                        );
                      }}
                      className={`py-1 rounded font-mono text-xs font-semibold cursor-pointer transition-colors ${
                        evalDirection === dir
                          ? dir === 'Buy'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : 'bg-red-500/20 text-red-300 border border-red-500/40'
                          : 'bg-white/[0.04] text-slate-400 border border-white/[0.06]'
                      }`}
                    >
                      {dir} Setup
                    </button>
                  ))}
                </div>

                <label className="space-y-1">
                  <span className="text-[10px] text-slate-400">Entry</span>
                  <input
                    type="number"
                    step="any"
                    value={evalEntry}
                    onChange={(e) => setEvalEntry(Number(e.target.value) || 0)}
                    className="w-full px-2 py-1 rounded bg-terminal border border-white/10 font-mono text-xs text-white"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-slate-400">Stop Loss</span>
                  <input
                    type="number"
                    step="any"
                    value={evalSl}
                    onChange={(e) => setEvalSl(Number(e.target.value) || 0)}
                    className="w-full px-2 py-1 rounded bg-terminal border border-white/10 font-mono text-xs text-red-300"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-slate-400">Take Profit</span>
                  <input
                    type="number"
                    step="any"
                    value={evalTp}
                    onChange={(e) => setEvalTp(Number(e.target.value) || 0)}
                    className="w-full px-2 py-1 rounded bg-terminal border border-white/10 font-mono text-xs text-emerald-300"
                  />
                </label>
                <div className="space-y-1">
                  <span className="text-[10px] text-slate-400">Planned R:R</span>
                  <div className="px-2 py-1 rounded bg-terminal border border-white/[0.06] font-mono text-xs text-brass-soft tabular-nums">
                    {winEvaluation.plannedRR.toFixed(2)}R
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                {winEvaluation.factors.map((f, idx) => (
                  <div
                    key={`${f.label}-${idx}`}
                    className="p-2 rounded bg-chrome border border-white/[0.06]"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-medium text-white">{f.label}</span>
                      <span
                        className={`font-mono font-semibold ${
                          f.impact === 'Positive'
                            ? 'text-emerald-400'
                            : f.impact === 'Negative'
                              ? 'text-red-400'
                              : 'text-brass'
                        }`}
                      >
                        {f.impact}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-400 mt-0.5">{f.detail}</p>
                  </div>
                ))}
              </div>

              {onOpenAiAssistant && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenAiAssistant({
                      direction: evalDirection,
                      entry: evalEntry,
                      stopLoss: evalSl,
                      takeProfit: evalTp,
                    })
                  }
                  className="w-full py-2 rounded-lg bg-raised hover:bg-raised-hover border border-brass/30 text-brass-soft text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Bot className="w-3.5 h-3.5 text-brass" />
                  <span>Evaluate Setup with AI Assistant</span>
                </button>
              )}
            </div>

            {/* AOI Mandatory Conditions */}
            <div className="rounded-xl bg-panel border border-white/[0.08] p-4 space-y-3">
              <div className="pb-2 border-b border-white/[0.08]">
                <div className="text-xs text-slate-400">AOI Swing Qualification</div>
                <div className="mt-1 flex items-baseline justify-between">
                  <span
                    className={`font-display text-base font-bold ${
                      aoiAnalysis?.classification === 'Confirmed'
                        ? 'text-emerald-400'
                        : aoiAnalysis?.classification === 'Developing'
                          ? 'text-brass'
                          : 'text-red-400'
                    }`}
                  >
                    {aoiAnalysis?.classification ?? 'Loading...'}
                  </span>
                  <span className="font-mono text-sm text-white tabular-nums">
                    {aoiAnalysis ? `${aoiAnalysis.score}/100` : '—'}
                  </span>
                </div>
              </div>

              {aoiAnalysis && (
                <>
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                    {aoiAnalysis.conditions.map((c) => (
                      <div
                        key={c.key}
                        className="p-2 rounded-lg bg-chrome border border-white/[0.06]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-white">
                            {c.timeframe} · {c.label}
                          </span>
                          <span
                            className={`text-[10px] font-mono font-semibold ${
                              c.state === 'Passed'
                                ? 'text-emerald-400'
                                : c.state === 'Failed'
                                  ? 'text-red-400'
                                  : c.state === 'Waiting'
                                    ? 'text-brass'
                                    : 'text-slate-500'
                            }`}
                          >
                            {c.state}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-400 mt-0.5">{c.detail}</p>
                      </div>
                    ))}
                  </div>

                  {aoiAnalysis.tradePlan && (
                    <button
                      type="button"
                      onClick={() =>
                        onPrefillRiskCalculator(
                          aoiAnalysis.tradePlan!.entry,
                          aoiAnalysis.tradePlan!.stopLoss,
                          aoiAnalysis.tradePlan!.takeProfit1,
                        )
                      }
                      className="w-full py-2 rounded-lg bg-brass hover:bg-brass-hover text-ink text-xs font-semibold cursor-pointer transition-colors"
                    >
                      Size Position in Risk Calculator
                    </button>
                  )}
                </>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
