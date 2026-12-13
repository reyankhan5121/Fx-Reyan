import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Eraser,
  FastForward,
  GitBranch,
  Layers,
  Lock,
  Minus,
  MousePointer,
  Pause,
  Play,
  RotateCcw,
  SeparatorVertical,
  SkipForward,
  Square,
  Trash2,
  TrendingUp as TrendIcon,
  Undo2,
  Unlock,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  BACKTEST_MISTAKE_TAGS,
  compareBacktestMarkets,
  computeBacktestMetrics,
  detectObjectiveTradeMistakes,
  simulateHistoricalTrade,
} from '../domain/backtester';
import { getInstrument, INSTRUMENTS } from '../domain/instruments';
import type {
  BacktestSession,
  BacktestTrade,
  Candle,
  ChartDrawing,
  MarketOhlcvResponse,
  SameCandleConflictPolicy,
  Timeframe,
  TradeDirection,
} from '../domain/types';
import { DEFAULT_CHART_SETTINGS } from '../store/useTradingStore';
import { FeedStatusText } from './FeedStatusText';
import { type ActiveCanvasTool, LightweightChartCanvas } from './LightweightChartCanvas';

interface BacktestingLabViewProps {
  sessions: BacktestSession[];
  onSaveSession: (session: BacktestSession) => void;
  onDeleteSession: (id: string) => void;
}

const BACKTEST_DRAW_TOOLS: { id: ActiveCanvasTool; label: string; icon: typeof MousePointer }[] = [
  { id: 'cursor', label: 'Pointer / Crosshair', icon: MousePointer },
  { id: 'trendline', label: 'Trendline', icon: TrendIcon },
  { id: 'ray', label: 'Ray Line', icon: ArrowUpRight },
  { id: 'horizontal', label: 'Horizontal Line (S/R)', icon: Minus },
  { id: 'vertical', label: 'Vertical Time Line', icon: SeparatorVertical },
  { id: 'rectangle', label: 'Rectangle Zone', icon: Square },
  { id: 'fibonacci', label: 'Fib Retracement', icon: GitBranch },
  { id: 'aoi_box', label: 'Manual AOI Box', icon: Layers },
];

const DRAW_COLORS = [
  { hex: '#D4AF37', label: 'Gold' },
  { hex: '#10B981', label: 'Emerald' },
  { hex: '#EF4444', label: 'Crimson' },
  { hex: '#60A5FA', label: 'Azure' },
  { hex: '#E2E8F0', label: 'Silver' },
];

export function BacktestingLabView({
  sessions,
  onSaveSession,
  onDeleteSession,
}: BacktestingLabViewProps) {
  const [symbol, setSymbol] = useState('EURUSD');
  const [timeframe, setTimeframe] = useState<Timeframe>('4H');
  const [sessionName, setSessionName] = useState('AOI Swing Historical Replay');
  const [strategyName, setStrategyName] = useState('AOI Swing v1.4');
  const [spreadPips, setSpreadPips] = useState(0.8);
  const [commissionPerLot, setCommissionPerLot] = useState(7.0);
  const [conflictPolicy, setConflictPolicy] =
    useState<SameCandleConflictPolicy>('conservative_sl_first');

  const [ohlcv, setOhlcv] = useState<MarketOhlcvResponse | null>(null);
  const [loading, setLoading] = useState(false);

  // Replay cursor (strictly prevents look-ahead: only candles[0..cursorIndex] are shown)
  const [cursorIndex, setCursorIndex] = useState(60);
  const [isPlaying, setIsPlaying] = useState(false);
  const [stopLossPips, setStopLossPips] = useState(35);
  const [takeProfitR, setTakeProfitR] = useState(2.5);
  const [selectedMistakes, setSelectedMistakes] = useState<string[]>([]);
  const [tradeNotes, setTradeNotes] = useState('');
  const [lastExecutedTrade, setLastExecutedTrade] = useState<BacktestTrade | null>(null);
  const [editingMistakeTradeId, setEditingMistakeTradeId] = useState<string | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string>(() => `bt-sess-${Date.now()}`);

  // Backtest chart drawing tool state
  const [activeTool, setActiveTool] = useState<ActiveCanvasTool>('cursor');
  const [stayInDrawMode, setStayInDrawMode] = useState(false);
  const [activeColor, setActiveColor] = useState('#D4AF37');
  const [pendingPoint, setPendingPoint] = useState<{ time: number; price: number } | null>(null);
  const [hoveredCandle, setHoveredCandle] = useState<Candle | null>(null);
  const [showTradeOverlays, setShowTradeOverlays] = useState(true);

  const inst = getInstrument(symbol);
  const precision = inst?.pricePrecision ?? 5;
  const pipSize = inst?.pipSize ?? 0.0001;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setIsPlaying(false);
    fetch(
      `/api/market/ohlcv?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(timeframe)}`,
    )
      .then((r) => r.json())
      .then((data: MarketOhlcvResponse) => {
        if (cancelled) return;
        setOhlcv(data);
        const startAt = Math.min(
          Math.max(40, Math.floor(data.candles.length * 0.45)),
          Math.max(0, data.candles.length - 10),
        );
        setCursorIndex(startAt);
        if (inst) setSpreadPips(inst.defaultSpreadPips);
      })
      .catch(() => {
        if (!cancelled) {
          setOhlcv({
            symbol,
            timeframe,
            candles: [],
            status: 'unavailable',
            provider: 'Network',
            error: 'Failed to load historical candles for backtesting.',
            fetchedAt: new Date().toISOString(),
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [symbol, timeframe]);

  const allCandles: Candle[] = ohlcv?.candles ?? [];
  const visibleCandles = useMemo(
    () => allCandles.slice(0, Math.max(1, cursorIndex + 1)),
    [allCandles, cursorIndex],
  );
  const currentBar = visibleCandles[visibleCandles.length - 1] ?? null;
  const displayCandle = hoveredCandle ?? currentBar;

  useEffect(() => {
    if (!isPlaying) return;
    if (cursorIndex >= allCandles.length - 1) {
      setIsPlaying(false);
      return;
    }
    const timer = setInterval(() => {
      setCursorIndex((prev) => {
        if (prev >= allCandles.length - 1) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 350);
    return () => clearInterval(timer);
  }, [isPlaying, cursorIndex, allCandles.length]);

  const activeSession = useMemo(
    () =>
      sessions.find((s) => s.id === activeSessionId) ?? {
        id: activeSessionId,
        name: sessionName,
        symbol,
        timeframe,
        strategy: strategyName,
        spreadPips,
        commissionPerLot,
        conflictPolicy,
        createdAt: new Date().toISOString(),
        trades: [],
        drawings: [],
      },
    [
      sessions,
      activeSessionId,
      sessionName,
      symbol,
      timeframe,
      strategyName,
      spreadPips,
      commissionPerLot,
      conflictPolicy,
    ],
  );

  const sessionDrawings = useMemo(
    () => (activeSession.drawings ?? []).filter((d) => d.symbol === symbol),
    [activeSession.drawings, symbol],
  );

  const tradeOverlayDrawings = useMemo<ChartDrawing[]>(() => {
    if (!showTradeOverlays) return [];
    return activeSession.trades
      .filter((t) => t.symbol === symbol)
      .slice(0, 6)
      .map((t) => ({
        id: `bt-overlay-${t.id}`,
        symbol: t.symbol,
        type: 'entry_sl_tp',
        label: `${t.direction} (${t.result})`,
        color: t.direction === 'Buy' ? '#10B981' : '#EF4444',
        price1: t.entryPrice,
        time1: t.entryTime,
        stopLoss: t.stopLoss,
        takeProfit: t.takeProfit,
        direction: t.direction,
      }));
  }, [activeSession.trades, showTradeOverlays, symbol]);

  const combinedCanvasDrawings = useMemo(
    () => [...sessionDrawings, ...tradeOverlayDrawings],
    [sessionDrawings, tradeOverlayDrawings],
  );

  const metrics = useMemo(
    () => computeBacktestMetrics(activeSession.trades),
    [activeSession.trades],
  );

  const marketComparison = useMemo(() => compareBacktestMarkets(sessions), [sessions]);

  const buyAutoWarnings = useMemo(() => {
    if (!currentBar || allCandles.length === 0) return [];
    const stopDist = stopLossPips * pipSize;
    return detectObjectiveTradeMistakes({
      symbol,
      direction: 'Buy',
      candles: allCandles,
      entryBarIndex: cursorIndex,
      stopLoss: currentBar.close - stopDist,
      takeProfit: currentBar.close + stopDist * takeProfitR,
    });
  }, [symbol, currentBar, allCandles, cursorIndex, stopLossPips, pipSize, takeProfitR]);

  const sellAutoWarnings = useMemo(() => {
    if (!currentBar || allCandles.length === 0) return [];
    const stopDist = stopLossPips * pipSize;
    return detectObjectiveTradeMistakes({
      symbol,
      direction: 'Sell',
      candles: allCandles,
      entryBarIndex: cursorIndex,
      stopLoss: currentBar.close + stopDist,
      takeProfit: currentBar.close - stopDist * takeProfitR,
    });
  }, [symbol, currentBar, allCandles, cursorIndex, stopLossPips, pipSize, takeProfitR]);

  const saveSessionWithPatch = (patch: Partial<BacktestSession>) => {
    onSaveSession({
      ...activeSession,
      name: sessionName,
      symbol,
      timeframe,
      strategy: strategyName.trim() || 'AOI Swing v1.4',
      spreadPips,
      commissionPerLot,
      conflictPolicy,
      ...patch,
    });
  };

  const addBacktestDrawing = (drawing: ChartDrawing) => {
    const existing = activeSession.drawings ?? [];
    saveSessionWithPatch({ drawings: [...existing, drawing] });
  };

  const deleteBacktestDrawing = (id: string) => {
    const existing = activeSession.drawings ?? [];
    saveSessionWithPatch({ drawings: existing.filter((d) => d.id !== id) });
  };

  const clearBacktestDrawings = () => {
    const existing = activeSession.drawings ?? [];
    saveSessionWithPatch({ drawings: existing.filter((d) => d.symbol !== symbol) });
  };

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
    addBacktestDrawing({
      id: `btdrw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      symbol,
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
      addBacktestDrawing({
        id: `btdrw-${Date.now()}`,
        symbol,
        type: 'horizontal',
        label: `S/R ${roundedPrice}`,
        color: activeColor,
        price1: roundedPrice,
      });
      if (!stayInDrawMode) setActiveTool('cursor');
      return;
    }

    if (activeTool === 'vertical') {
      addBacktestDrawing({
        id: `btdrw-${Date.now()}`,
        symbol,
        type: 'vertical',
        label: new Date(pt.time * 1000).toISOString().slice(5, 16).replace('T', ' '),
        color: activeColor,
        price1: roundedPrice,
        time1: pt.time,
      });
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

  const handleExecuteTrade = (execDirection: TradeDirection) => {
    if (!currentBar || allCandles.length === 0) return;
    const stopDist = stopLossPips * pipSize;
    const sl =
      execDirection === 'Buy'
        ? Number((currentBar.close - stopDist).toFixed(precision))
        : Number((currentBar.close + stopDist).toFixed(precision));
    const tp =
      execDirection === 'Buy'
        ? Number((currentBar.close + stopDist * takeProfitR).toFixed(precision))
        : Number((currentBar.close - stopDist * takeProfitR).toFixed(precision));

    const objectiveMistakes = detectObjectiveTradeMistakes({
      symbol,
      direction: execDirection,
      candles: allCandles,
      entryBarIndex: cursorIndex,
      stopLoss: sl,
      takeProfit: tp,
    });

    const combinedMistakes = Array.from(new Set([...selectedMistakes, ...objectiveMistakes]));

    const simulated = simulateHistoricalTrade({
      sessionId: activeSession.id,
      symbol,
      timeframe,
      strategy: strategyName.trim() || 'AOI Swing v1.4',
      direction: execDirection,
      candles: allCandles,
      entryBarIndex: cursorIndex,
      stopLoss: sl,
      takeProfit: tp,
      spreadPips,
      commissionPerLot,
      lots: 1.0,
      conflictPolicy,
      mistakes: combinedMistakes,
      notes: tradeNotes.trim() || `Bar ${cursorIndex + 1} · ${strategyName.trim() || 'Strategy'}`,
    });

    saveSessionWithPatch({
      trades: [simulated, ...activeSession.trades],
    });
    setLastExecutedTrade(simulated);
    setSelectedMistakes([]);
    setTradeNotes('');
  };

  const toggleMistakeOnTrade = (tradeId: string, mistakeLabel: string) => {
    const updatedTrades = activeSession.trades.map((t) => {
      if (t.id !== tradeId) return t;
      const current = t.mistakes ?? [];
      const exists = current.includes(mistakeLabel);
      return {
        ...t,
        mistakes: exists ? current.filter((m) => m !== mistakeLabel) : [...current, mistakeLabel],
      };
    });
    saveSessionWithPatch({ trades: updatedTrades });
  };

  const resetReplay = () => {
    setIsPlaying(false);
    setCursorIndex(
      Math.min(
        Math.max(40, Math.floor(allCandles.length * 0.45)),
        Math.max(0, allCandles.length - 10),
      ),
    );
  };

  const chartSettingsForReplay = useMemo(
    () => ({
      ...DEFAULT_CHART_SETTINGS,
      timeframe,
      showAoiZones: false,
      showLiquidity: false,
      showBosMarkers: false,
      showTradeLevels: false,
    }),
    [timeframe],
  );

  // SVG Equity Curve points
  const equitySvgPath = useMemo(() => {
    const pts = metrics.equityCurveR;
    if (pts.length === 0) return null;
    const allVals = [0, ...pts.map((p) => p.netR)];
    const minV = Math.min(...allVals);
    const maxV = Math.max(...allVals);
    const span = Math.max(1, maxV - minV);
    const w = 260;
    const h = 64;
    const pad = 6;
    const coords = [{ index: 0, netR: 0 }, ...pts].map((pt, i, arr) => {
      const x = pad + (i / Math.max(1, arr.length - 1)) * (w - pad * 2);
      const y = h - pad - ((pt.netR - minV) / span) * (h - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const zeroY = h - pad - ((0 - minV) / span) * (h - pad * 2);
    return { polyline: coords.join(' '), zeroY: zeroY.toFixed(1), w, h };
  }, [metrics.equityCurveR]);

  return (
    <div className="space-y-6">
      {/* Configuration & Strategy Setup */}
      <section className="p-5 rounded-xl bg-[#0D1118] border border-white/[0.08] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-white">
              AOI Historical Backtesting Lab
            </h2>
            <p className="text-xs text-slate-400">
              Mark drawings on historical bars, test Buy &amp; Sell executions bar-by-bar with zero look-ahead, and track win rate &amp; execution mistakes.
            </p>
          </div>
          {ohlcv && (
            <FeedStatusText
              status={ohlcv.status}
              provider={ohlcv.provider}
              delayNote={ohlcv.delayNote}
              error={ohlcv.error}
            />
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3 text-xs">
          <div className="lg:col-span-1">
            <label htmlFor="bt-session" className="block text-slate-400 mb-1">
              Session Name
            </label>
            <input
              id="bt-session"
              type="text"
              value={sessionName}
              onChange={(e) => setSessionName(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white"
            />
          </div>
          <div className="lg:col-span-1">
            <label htmlFor="bt-strategy" className="block text-slate-400 mb-1">
              Strategy Tested
            </label>
            <input
              id="bt-strategy"
              type="text"
              value={strategyName}
              onChange={(e) => setStrategyName(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-[#F3E3AD]"
            />
          </div>
          <div>
            <label htmlFor="bt-symbol" className="block text-slate-400 mb-1">
              Market
            </label>
            <select
              id="bt-symbol"
              value={symbol}
              onChange={(e) => {
                setSymbol(e.target.value);
                setPendingPoint(null);
              }}
              className="w-full px-2.5 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white"
            >
              {INSTRUMENTS.map((i) => (
                <option key={i.symbol} value={i.symbol}>
                  {i.symbol}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="bt-tf" className="block text-slate-400 mb-1">
              Timeframe
            </label>
            <select
              id="bt-tf"
              value={timeframe}
              onChange={(e) => {
                setTimeframe(e.target.value as Timeframe);
                setPendingPoint(null);
              }}
              className="w-full px-2.5 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white"
            >
              {(['30M', '1H', '4H', '1D', '1W'] as const).map((tf) => (
                <option key={tf} value={tf}>
                  {tf}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="bt-spread" className="block text-slate-400 mb-1">
              Spread (pips)
            </label>
            <input
              id="bt-spread"
              type="number"
              step="0.1"
              min="0"
              value={spreadPips}
              onChange={(e) => setSpreadPips(Math.max(0, Number(e.target.value) || 0))}
              className="w-full px-2.5 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white font-mono"
            />
          </div>
          <div>
            <label htmlFor="bt-comm" className="block text-slate-400 mb-1">
              Comm / Lot ($)
            </label>
            <input
              id="bt-comm"
              type="number"
              step="0.5"
              min="0"
              value={commissionPerLot}
              onChange={(e) => setCommissionPerLot(Math.max(0, Number(e.target.value) || 0))}
              className="w-full px-2.5 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white font-mono"
            />
          </div>
          <div>
            <label htmlFor="bt-conflict" className="block text-slate-400 mb-1">
              Same-Bar SL/TP
            </label>
            <select
              id="bt-conflict"
              value={conflictPolicy}
              onChange={(e) => setConflictPolicy(e.target.value as SameCandleConflictPolicy)}
              className="w-full px-2.5 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white"
            >
              <option value="conservative_sl_first">Conservative (SL First)</option>
              <option value="favorable_tp_first">Optimistic (TP First)</option>
            </select>
          </div>
        </div>
      </section>

      {/* Main Replay Workspace: Left Drawing Rail + Replay Chart + Right Buy/Sell Strategy Tester */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Replay Chart + Left Drawing Rail */}
        <section className="xl:col-span-8 flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row gap-2.5 items-stretch">
            {/* Backtest Drawing Toolbar Rail */}
            <aside
              aria-label="Backtest Chart Drawing Tools"
              className="w-full sm:w-11 rounded-xl bg-[#0B0F17] border border-white/[0.08] p-1.5 flex sm:flex-col items-center gap-1 overflow-x-auto sm:overflow-visible shrink-0"
            >
              {BACKTEST_DRAW_TOOLS.map((tool) => {
                const Icon = tool.icon;
                const active = activeTool === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    title={tool.label}
                    aria-label={`Backtest ${tool.label}`}
                    onClick={() => {
                      setActiveTool(tool.id);
                      setPendingPoint(null);
                    }}
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#D4AF37] text-[#07090D]'
                        : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </button>
                );
              })}

              <div className="w-px h-6 sm:w-7 sm:h-px bg-white/10 my-0.5 shrink-0" />

              <button
                type="button"
                title={stayInDrawMode ? 'Stay in Drawing Mode: ON' : 'Stay in Drawing Mode: OFF'}
                aria-label="Backtest Stay in Drawing Mode"
                aria-pressed={stayInDrawMode}
                onClick={() => setStayInDrawMode((v) => !v)}
                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                  stayInDrawMode
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                {stayInDrawMode ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
              </button>

              <div className="w-px h-6 sm:w-7 sm:h-px bg-white/10 my-0.5 shrink-0" />

              <div className="flex sm:flex-col items-center gap-1.5 py-1 shrink-0">
                {DRAW_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    title={`Color: ${c.label}`}
                    aria-label={`Backtest drawing color ${c.label}`}
                    onClick={() => setActiveColor(c.hex)}
                    className={`w-3.5 h-3.5 rounded-full cursor-pointer border transition-transform ${
                      activeColor === c.hex ? 'border-white scale-120' : 'border-white/20'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
              </div>

              {sessionDrawings.length > 0 && (
                <>
                  <div className="w-px h-6 sm:w-7 sm:h-px bg-white/10 my-0.5 shrink-0" />
                  <button
                    type="button"
                    title="Undo Last Backtest Drawing"
                    aria-label="Undo Last Backtest Drawing"
                    onClick={() => {
                      const last = sessionDrawings[sessionDrawings.length - 1];
                      if (last) deleteBacktestDrawing(last.id);
                    }}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.06] shrink-0 cursor-pointer"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title={`Clear All (${sessionDrawings.length})`}
                    aria-label="Clear Backtest Drawings"
                    onClick={clearBacktestDrawings}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-red-400 hover:bg-red-500/15 shrink-0 cursor-pointer"
                  >
                    <Eraser className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </aside>

            {/* Replay Chart Card */}
            <div className="flex-1 min-w-0 rounded-xl bg-[#0D1118] border border-white/[0.08] overflow-hidden flex flex-col">
              {/* Replay Bar Controls */}
              <div className="px-4 py-2.5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2 bg-[#090C12]">
                <div className="text-xs font-mono text-slate-300">
                  Bar <span className="text-white font-bold">{cursorIndex + 1}</span> / {allCandles.length}{' '}
                  {currentBar && (
                    <span className="text-slate-400 ml-1.5">
                      · {new Date(currentBar.time * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowTradeOverlays((v) => !v)}
                    className={`px-2 py-1 rounded text-[11px] font-mono border cursor-pointer ${
                      showTradeOverlays
                        ? 'bg-[#D4AF37]/15 border-[#D4AF37]/40 text-[#F3E3AD]'
                        : 'bg-white/[0.04] border-white/10 text-slate-400'
                    }`}
                  >
                    Trade Boxes {showTradeOverlays ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={resetReplay}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-white/[0.05] hover:bg-white/[0.1] text-xs text-slate-200 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                  <button
                    type="button"
                    disabled={cursorIndex >= allCandles.length - 1}
                    onClick={() => setCursorIndex((c) => Math.min(allCandles.length - 1, c + 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-white/[0.05] hover:bg-white/[0.1] text-xs text-white cursor-pointer disabled:opacity-40"
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                    <span>+1 Bar</span>
                  </button>
                  <button
                    type="button"
                    disabled={cursorIndex >= allCandles.length - 1}
                    onClick={() => setCursorIndex((c) => Math.min(allCandles.length - 1, c + 5))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-white/[0.05] hover:bg-white/[0.1] text-xs text-white cursor-pointer disabled:opacity-40"
                  >
                    <FastForward className="w-3.5 h-3.5" />
                    <span>+5</span>
                  </button>
                  <button
                    type="button"
                    disabled={allCandles.length === 0}
                    onClick={() => setIsPlaying((p) => !p)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-[#D4AF37] text-[#07090D] text-xs font-semibold cursor-pointer disabled:opacity-40"
                  >
                    {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    <span>{isPlaying ? 'Pause' : 'Play'}</span>
                  </button>
                </div>
              </div>

              {/* Active Drawing Guidance Banner */}
              {activeTool !== 'cursor' && (
                <div className="px-4 py-1.5 bg-[#D4AF37]/12 border-b border-[#D4AF37]/25 text-[11px] font-mono text-[#F3E3AD] flex items-center justify-between gap-2">
                  <span>
                    {activeTool === 'horizontal' && 'H-Line: Click anywhere on the replay chart to place level.'}
                    {activeTool === 'vertical' && 'V-Line: Click anywhere on the replay chart to mark time line.'}
                    {(activeTool === 'trendline' ||
                      activeTool === 'ray' ||
                      activeTool === 'rectangle' ||
                      activeTool === 'aoi_box' ||
                      activeTool === 'fibonacci') &&
                      (pendingPoint
                        ? `Anchor 1 locked at ${pendingPoint.price}. Click Anchor 2 to complete.`
                        : `Drag across the replay chart OR click two points to draw ${
                            BACKTEST_DRAW_TOOLS.find((t) => t.id === activeTool)?.label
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

              {/* OHLC Legend Strip */}
              {displayCandle && (
                <div className="px-4 py-1.5 bg-[#070A0F] border-b border-white/[0.04] flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono">
                  <span className="font-semibold text-white">
                    {symbol} · {timeframe}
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
                </div>
              )}

              <div className="p-1.5 bg-[#070A0F] flex-1">
                {loading ? (
                  <div className="h-[480px] flex items-center justify-center text-xs font-mono text-slate-400">
                    Loading historical candles for {symbol}...
                  </div>
                ) : visibleCandles.length === 0 ? (
                  <div className="h-[480px] flex items-center justify-center text-xs text-red-400">
                    {ohlcv?.error ?? 'Historical data unavailable for backtesting.'}
                  </div>
                ) : (
                  <LightweightChartCanvas
                    candles={visibleCandles}
                    precision={precision}
                    height={480}
                    settings={chartSettingsForReplay}
                    drawings={combinedCanvasDrawings}
                    activeTool={activeTool}
                    activeColor={activeColor}
                    pendingPoint={pendingPoint}
                    interactiveDrawActive={activeTool !== 'cursor'}
                    onChartClick={handleChartClick}
                    onTwoPointDraw={(p1, p2) => completeTwoPointDrawing(activeTool, p1, p2)}
                    onHoverCandle={setHoveredCandle}
                    testId="backtest-replay-chart"
                  />
                )}
              </div>
            </div>
          </div>

          {/* Saved Backtest Drawings Strip */}
          <div className="p-3.5 rounded-xl bg-[#0D1118] border border-white/[0.08]">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h3 className="text-xs font-semibold text-slate-300">
                Backtest Chart Drawings ({sessionDrawings.length})
              </h3>
              {sessionDrawings.length > 0 && (
                <button
                  type="button"
                  onClick={clearBacktestDrawings}
                  className="text-[11px] text-red-400 hover:text-red-300 cursor-pointer"
                >
                  Clear All
                </button>
              )}
            </div>
            {sessionDrawings.length === 0 ? (
              <p className="text-xs text-slate-500">
                Pick Rectangle, Trendline, Ray, Fib, or Lines from the backtest drawing rail to mark AOI zones before executing Buy or Sell.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2 max-h-24 overflow-y-auto">
                {sessionDrawings.map((d) => (
                  <div
                    key={d.id}
                    className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[#080B10] border border-white/[0.08] text-xs font-mono text-slate-300"
                  >
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: d.color }} />
                    <span>
                      {d.label} ({d.price1.toFixed(precision)}
                      {d.price2 !== undefined ? ` → ${d.price2.toFixed(precision)}` : ''})
                    </span>
                    <button
                      type="button"
                      onClick={() => deleteBacktestDrawing(d.id)}
                      className="text-red-400 hover:text-red-300 cursor-pointer"
                      aria-label={`Delete drawing ${d.label}`}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Right: Direct Buy/Sell Strategy Tester + Live Winrate / Trades Taken / Mistakes */}
        <section className="xl:col-span-4 space-y-4">
          {/* Direct Buy / Sell Execution Card */}
          <div className="p-5 rounded-xl bg-[#0D1118] border border-white/[0.08] space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-semibold text-white">
                  Test Strategy at Bar {cursorIndex + 1}
                </h3>
                <p className="text-[11px] text-slate-400">
                  {currentBar
                    ? `Entry @ ${currentBar.close.toFixed(precision)} · ${strategyName}`
                    : 'Waiting for historical bars'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label htmlFor="bt-sl-pips" className="block text-slate-400 mb-1">
                  SL Distance (pips)
                </label>
                <input
                  id="bt-sl-pips"
                  type="number"
                  min="2"
                  value={stopLossPips}
                  onChange={(e) => setStopLossPips(Math.max(2, Number(e.target.value) || 20))}
                  className="w-full px-3 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white font-mono"
                />
              </div>
              <div>
                <label htmlFor="bt-tp-r" className="block text-slate-400 mb-1">
                  Target R:R
                </label>
                <input
                  id="bt-tp-r"
                  type="number"
                  step="0.5"
                  min="0.5"
                  value={takeProfitR}
                  onChange={(e) => setTakeProfitR(Math.max(0.5, Number(e.target.value) || 2))}
                  className="w-full px-3 py-2 rounded-lg bg-[#070A0F] border border-white/10 text-white font-mono"
                />
              </div>
            </div>

            {/* Mistake Pre-Tagging */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-400 font-medium">Tag Execution Mistake (Optional)</span>
                {selectedMistakes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedMistakes([])}
                    className="text-[#D4AF37] hover:text-[#F3E3AD] cursor-pointer"
                  >
                    Clear ({selectedMistakes.length})
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {BACKTEST_MISTAKE_TAGS.map((tag) => {
                  const active = selectedMistakes.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        setSelectedMistakes((prev) =>
                          prev.includes(tag) ? prev.filter((m) => m !== tag) : [...prev, tag],
                        )
                      }
                      className={`px-2 py-1 rounded text-[11px] border transition-colors cursor-pointer ${
                        active
                          ? 'bg-red-500/20 border-red-500/50 text-red-200 font-medium'
                          : 'bg-[#080B10] border-white/[0.08] text-slate-400 hover:text-white'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Auto-Detected Rule Checks */}
            {(buyAutoWarnings.length > 0 || sellAutoWarnings.length > 0) && (
              <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[11px] space-y-1">
                <div className="flex items-center gap-1.5 text-amber-300 font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>Auto Strategy Rule Check</span>
                </div>
                {buyAutoWarnings.length > 0 && (
                  <div className="text-slate-300">
                    <span className="text-emerald-400 font-mono">Buy</span> flags:{' '}
                    {buyAutoWarnings.join(', ')}
                  </div>
                )}
                {sellAutoWarnings.length > 0 && (
                  <div className="text-slate-300">
                    <span className="text-red-400 font-mono">Sell</span> flags:{' '}
                    {sellAutoWarnings.join(', ')}
                  </div>
                )}
              </div>
            )}

            <div>
              <label htmlFor="bt-notes" className="block text-[11px] text-slate-400 mb-1">
                Setup Notes
              </label>
              <input
                id="bt-notes"
                type="text"
                value={tradeNotes}
                onChange={(e) => setTradeNotes(e.target.value)}
                placeholder="e.g. Daily AOI retest + 30M BOS"
                className="w-full px-3 py-1.5 rounded-lg bg-[#070A0F] border border-white/10 text-xs text-white"
              />
            </div>

            {/* Instant Buy & Sell Action Buttons */}
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={!currentBar}
                onClick={() => handleExecuteTrade('Buy')}
                data-testid="backtest-buy-btn"
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#04140D] text-xs font-bold cursor-pointer disabled:opacity-40 transition-colors"
              >
                <ArrowUpRight className="w-4 h-4" />
                <span>Buy (Long)</span>
              </button>
              <button
                type="button"
                disabled={!currentBar}
                onClick={() => handleExecuteTrade('Sell')}
                data-testid="backtest-sell-btn"
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg bg-red-500 hover:bg-red-400 text-white text-xs font-bold cursor-pointer disabled:opacity-40 transition-colors"
              >
                <ArrowDownRight className="w-4 h-4" />
                <span>Sell (Short)</span>
              </button>
            </div>

            {lastExecutedTrade && (
              <div className="p-2.5 rounded-lg bg-[#080B10] border border-white/[0.08] text-xs font-mono flex items-center justify-between gap-2">
                <div>
                  <span
                    className={
                      lastExecutedTrade.direction === 'Buy' ? 'text-emerald-400' : 'text-red-400'
                    }
                  >
                    {lastExecutedTrade.direction}
                  </span>{' '}
                  <span className="text-slate-300">@ {lastExecutedTrade.entryPrice}</span>
                  {(lastExecutedTrade.mistakes?.length ?? 0) > 0 && (
                    <div className="text-[10px] text-amber-300 mt-0.5">
                      Mistakes: {lastExecutedTrade.mistakes!.join(', ')}
                    </div>
                  )}
                </div>
                <span
                  className={`font-bold ${
                    lastExecutedTrade.result === 'Win'
                      ? 'text-emerald-400'
                      : lastExecutedTrade.result === 'Loss'
                        ? 'text-red-400'
                        : 'text-[#D4AF37]'
                  }`}
                >
                  {lastExecutedTrade.result === 'Open'
                    ? 'Open'
                    : `${lastExecutedTrade.result} (${lastExecutedTrade.rMultiple >= 0 ? '+' : ''}${
                        lastExecutedTrade.rMultiple
                      }R)`}
                </span>
              </div>
            )}
          </div>

          {/* Live Backtest Performance Dashboard: Trades Taken, Win Rate, Net R, Equity Curve */}
          <div className="p-5 rounded-xl bg-[#0D1118] border border-white/[0.08] space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-white">Strategy Results</h3>
              <button
                type="button"
                onClick={() => {
                  setActiveSessionId(`bt-sess-${Date.now()}`);
                  setLastExecutedTrade(null);
                }}
                className="text-xs text-[#D4AF37] hover:text-[#F3E3AD] cursor-pointer"
              >
                New Session
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs font-mono">
              <div className="p-2.5 rounded-lg bg-[#080B10]">
                <div className="text-slate-400">Trades Taken</div>
                <div className="text-base font-bold text-white mt-0.5 tabular-nums">
                  {metrics.sampleSize}
                </div>
                <div className="text-[10px] text-slate-500">
                  {metrics.wins}W · {metrics.losses}L · {metrics.openTrades} Open
                </div>
              </div>

              <div className="p-2.5 rounded-lg bg-[#080B10]">
                <div className="text-slate-400">Win Rate</div>
                <div className="text-base font-bold text-emerald-400 mt-0.5 tabular-nums">
                  {metrics.winRate}%
                </div>
                <div className="text-[10px] text-slate-500">
                  Clean: {metrics.cleanWinRate}% ({metrics.cleanTradesCount})
                </div>
              </div>

              <div className="p-2.5 rounded-lg bg-[#080B10]">
                <div className="text-slate-400">Net R / PF</div>
                <div
                  className={`text-base font-bold mt-0.5 tabular-nums ${
                    metrics.netR >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {metrics.netR >= 0 ? '+' : ''}
                  {metrics.netR}R · {metrics.profitFactor}
                </div>
                <div className="text-[10px] text-slate-500">
                  Avg: {metrics.averageR >= 0 ? '+' : ''}
                  {metrics.averageR}R
                </div>
              </div>

              <div className="p-2.5 rounded-lg bg-[#080B10]">
                <div className="text-slate-400">Mistake Rate</div>
                <div
                  className={`text-base font-bold mt-0.5 tabular-nums ${
                    metrics.mistakeTradesCount > 0 ? 'text-amber-300' : 'text-emerald-400'
                  }`}
                >
                  {metrics.sampleSize > 0
                    ? `${Math.round((metrics.mistakeTradesCount / metrics.sampleSize) * 100)}%`
                    : '0%'}
                </div>
                <div className="text-[10px] text-slate-500">
                  {metrics.mistakeTradesCount} flagged · DD -{metrics.maxDrawdownR}R
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-[#080B10] text-[11px] font-mono">
              <span className="text-emerald-400">
                Buy: {metrics.buyTrades} ({metrics.buyWinRate}% WR)
              </span>
              <span className="text-red-400">
                Sell: {metrics.sellTrades} ({metrics.sellWinRate}% WR)
              </span>
            </div>

            {equitySvgPath && (
              <div className="p-2.5 rounded-lg bg-[#080B10] border border-white/[0.05]">
                <div className="text-[10px] font-mono text-slate-400 mb-1">
                  Equity Curve (Cumulative R)
                </div>
                <svg
                  viewBox={`0 0 ${equitySvgPath.w} ${equitySvgPath.h}`}
                  className="w-full h-16 overflow-visible"
                >
                  <line
                    x1="4"
                    y1={equitySvgPath.zeroY}
                    x2={equitySvgPath.w - 4}
                    y2={equitySvgPath.zeroY}
                    stroke="rgba(148,163,184,0.25)"
                    strokeDasharray="3 3"
                  />
                  <polyline
                    fill="none"
                    stroke={metrics.netR >= 0 ? '#10B981' : '#EF4444'}
                    strokeWidth="2"
                    points={equitySvgPath.polyline}
                  />
                </svg>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Bottom Analytics Grid: Mistakes Breakdown + Trades Taken Log + Saved Sessions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Mistake Breakdown Card */}
        <section
          aria-label="Backtest Mistake Analysis"
          className="lg:col-span-4 rounded-xl bg-[#0D1118] border border-white/[0.08] overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-white">
              Execution Mistakes Breakdown
            </h3>
            <span className="font-mono text-xs text-slate-400">
              {metrics.mistakeTradesCount}/{metrics.sampleSize} flagged
            </span>
          </div>
          {metrics.mistakeBreakdown.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              {metrics.sampleSize === 0
                ? 'Execute Buy or Sell trades on the replay chart to track execution mistakes and rule leaks.'
                : 'Zero mistakes flagged in this session — 100% clean execution discipline.'}
            </div>
          ) : (
            <div className="divide-y divide-white/[0.05] max-h-72 overflow-y-auto">
              {metrics.mistakeBreakdown.map((m) => (
                <div key={m.label} className="px-4 py-3 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-medium text-white">{m.label}</div>
                    <div className="text-[11px] font-mono text-slate-400">
                      {m.count} {m.count === 1 ? 'trade' : 'trades'} · {m.winRate}% WR ({m.wins}W/
                      {m.losses}L)
                    </div>
                  </div>
                  <div
                    className={`font-mono font-bold tabular-nums ${
                      m.netR >= 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {m.netR >= 0 ? '+' : ''}
                    {m.netR}R
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Simulated Trades Log (with live mistake editing) */}
        <section className="lg:col-span-5 rounded-xl bg-[#0D1118] border border-white/[0.08] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-white">
              Trades Taken ({activeSession.trades.length})
            </h3>
            <span className="text-[11px] font-mono text-slate-400">
              Click Mistakes to tag/review
            </span>
          </div>
          {activeSession.trades.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Step to an AOI setup bar and click Buy (Long) or Sell (Short) to test your strategy.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-72 overflow-y-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead>
                  <tr className="border-b border-white/[0.06] bg-[#080B10] text-slate-400">
                    <th className="py-2 px-3">Side</th>
                    <th className="py-2 px-3">Entry / R:R</th>
                    <th className="py-2 px-3">Mistakes</th>
                    <th className="py-2 px-3">Result</th>
                    <th className="py-2 px-3 text-right">Net R</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {activeSession.trades.map((t) => {
                    const isEditing = editingMistakeTradeId === t.id;
                    const tMistakes = t.mistakes ?? [];
                    return (
                      <tr key={t.id} className="align-top">
                        <td
                          className={`py-2 px-3 font-semibold ${
                            t.direction === 'Buy' ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          {t.direction}
                          <div className="text-[10px] font-normal text-slate-500 truncate max-w-[90px]">
                            {t.strategy}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-slate-200">
                          {t.entryPrice}
                          {t.plannedRR !== undefined && (
                            <div className="text-[10px] text-slate-500">{t.plannedRR}:1</div>
                          )}
                        </td>
                        <td className="py-2 px-3">
                          <button
                            type="button"
                            onClick={() =>
                              setEditingMistakeTradeId(isEditing ? null : t.id)
                            }
                            className={`text-left text-[11px] cursor-pointer underline decoration-dotted ${
                              tMistakes.length > 0 ? 'text-amber-300' : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            {tMistakes.length > 0 ? `${tMistakes.length} tagged` : '+ Tag mistake'}
                          </button>
                          {isEditing && (
                            <div className="mt-1.5 flex flex-wrap gap-1 max-w-[200px]">
                              {BACKTEST_MISTAKE_TAGS.map((tag) => {
                                const has = tMistakes.includes(tag);
                                return (
                                  <button
                                    key={tag}
                                    type="button"
                                    onClick={() => toggleMistakeOnTrade(t.id, tag)}
                                    className={`px-1.5 py-0.5 rounded text-[10px] border cursor-pointer ${
                                      has
                                        ? 'bg-red-500/25 border-red-500/50 text-red-200'
                                        : 'bg-[#070A0F] border-white/10 text-slate-400'
                                    }`}
                                  >
                                    {tag}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-3 text-slate-300">
                          {t.result}
                          {t.sameCandleConflict && (
                            <span className="text-[#D4AF37] ml-1">(Tie)</span>
                          )}
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-semibold ${
                            t.rMultiple > 0
                              ? 'text-emerald-400'
                              : t.rMultiple < 0
                                ? 'text-red-400'
                                : 'text-slate-400'
                          }`}
                        >
                          {t.rMultiple >= 0 ? '+' : ''}
                          {t.rMultiple}R
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Saved Sessions & Market Comparison */}
        <section className="lg:col-span-3 rounded-xl bg-[#0D1118] border border-white/[0.08] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/[0.08]">
            <h3 className="font-display text-sm font-semibold text-white">
              Saved Sessions ({sessions.length})
            </h3>
          </div>
          {sessions.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No saved backtest sessions yet.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06] max-h-72 overflow-y-auto">
              {marketComparison.map((mc) => (
                <div
                  key={mc.symbol}
                  className="px-4 py-2.5 flex items-center justify-between text-xs font-mono"
                >
                  <span className="text-white font-semibold">{mc.symbol}</span>
                  <span className="text-slate-400">
                    {mc.sampleSize} · {mc.winRate}% WR
                  </span>
                  <span className={mc.netR >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                    {mc.netR >= 0 ? '+' : ''}
                    {mc.netR}R
                  </span>
                </div>
              ))}
              {sessions.map((s) => (
                <div key={s.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSessionId(s.id);
                      setSymbol(s.symbol);
                      setTimeframe(s.timeframe);
                      setSessionName(s.name);
                      setStrategyName(s.strategy);
                      setLastExecutedTrade(null);
                    }}
                    className="text-left text-slate-300 hover:text-[#D4AF37] cursor-pointer truncate pr-2"
                  >
                    {s.name} ({s.symbol} · {s.trades.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSession(s.id)}
                    aria-label={`Delete session ${s.name}`}
                    className="text-red-400 hover:text-red-300 p-1 shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
