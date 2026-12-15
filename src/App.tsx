/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AiAssistantDrawer } from './components/AiAssistantDrawer';
import { AlertsWatchlistView } from './components/AlertsWatchlistView';
import { AnalyticsDashboardView } from './components/AnalyticsDashboardView';
import { AoiScannerView } from './components/AoiScannerView';
import { BacktestingLabView } from './components/BacktestingLabView';
import { ChartTerminalView } from './components/ChartTerminalView';
import { CommandCentreView } from './components/CommandCentreView';
import { IntroSplash } from './components/IntroSplash';
import { PsychologyView } from './components/PsychologyView';
import { QuickMarketModal } from './components/QuickMarketModal';
import { ReportsBackupView } from './components/ReportsBackupView';
import { RiskCalculatorView } from './components/RiskCalculatorView';
import { Sidebar, type NavSection } from './components/Sidebar';
import { StrategyLibraryView } from './components/StrategyLibraryView';
import { TopBar } from './components/TopBar';
import { TradeJournalView } from './components/TradeJournalView';
import { computePortfolioAnalytics } from './domain/analytics';
import { getInstrument, INSTRUMENTS } from './domain/instruments';
import { evaluateTradeSetupWinChance } from './domain/setupEvaluator';
import type {
  AlertEvent,
  AoiAnalysisResult,
  MarketOhlcvResponse,
  MarketQuote,
} from './domain/types';
import { useTradingStore } from './store/useTradingStore';

type MarketsTab = 'terminal' | 'alerts' | 'risk';
type ScannerTab = 'scan' | 'playbook';
type JournalTab = 'log' | 'psychology';
type AnalyticsTab = 'dashboard' | 'reports';

export default function App() {
  const {
    state,
    setSelectedSymbol,
    updateChartSettings,
    updateAccountSettings,
    addTrade,
    updateTrade,
    deleteTrade,
    addDrawing,
    deleteDrawing,
    clearDrawingsForSymbol,
    upsertWatchlistItem,
    removeWatchlistItem,
    addPsychologyLog,
    deletePsychologyLog,
    addAlertRule,
    toggleAlertRule,
    deleteAlertRule,
    recordAlertEvents,
    markAllAlertsRead,
    saveBacktestSession,
    deleteBacktestSession,
    addExperimentalStrategy,
    deleteExperimentalStrategy,
    exportBackupJson,
    importBackupJson,
    clearAllJournalData,
    resetToSeedData,
  } = useTradingStore();

  const [activeSection, setActiveSection] = useState<NavSection>('command');
  const [marketsTab, setMarketsTab] = useState<MarketsTab>('terminal');
  const [scannerTab, setScannerTab] = useState<ScannerTab>('scan');
  const [journalTab, setJournalTab] = useState<JournalTab>('log');
  const [analyticsTab, setAnalyticsTab] = useState<AnalyticsTab>('dashboard');

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [journalModalTrigger, setJournalModalTrigger] = useState(false);

  const [quotes, setQuotes] = useState<Record<string, MarketQuote>>({});
  const [candleFeed, setCandleFeed] = useState<MarketOhlcvResponse | null>(null);
  const ohlcv = candleFeed?.symbol === state.selectedSymbol &&
    candleFeed.timeframe === state.chartSettings.timeframe ? candleFeed : null;
  const candlesLoading = ohlcv === null;

  const [aoiAnalysis, setAoiAnalysis] = useState<AoiAnalysisResult | null>(null);
  const [aoiLoading, setAoiLoading] = useState(false);
  const [aoiCache, setAoiCache] = useState<Record<string, AoiAnalysisResult>>({});

  const [scanResults, setScanResults] = useState<AoiAnalysisResult[]>([]);
  const [scanning, setScanning] = useState(false);
  const [lastScanTime, setLastScanTime] = useState<string | null>(null);

  const [riskPrefill, setRiskPrefill] = useState<{
    entry: number;
    sl: number;
    tp: number;
  } | null>(null);

  const [showSplash, setShowSplash] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') !== '1';
  });

  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [aiPlannedTrade, setAiPlannedTrade] = useState<{
    direction: string;
    entry: number;
    stopLoss: number;
    takeProfit: number;
  } | null>(null);

  const analytics = useMemo(() => computePortfolioAnalytics(state.trades), [state.trades]);
  const activeInstrument = getInstrument(state.selectedSymbol);
  const isActiveLiveProvider = activeInstrument?.provider === 'binance';

  const activeSetupEvaluation = useMemo(() => {
    const activeQuote = quotes[state.selectedSymbol]?.price ?? ohlcv?.candles?.[ohlcv.candles.length - 1]?.close;
    const plan = aoiAnalysis?.tradePlan;
    const bracket = [...state.drawings]
      .reverse()
      .find((d) => d.symbol === state.selectedSymbol && d.type === 'entry_sl_tp');
    if (bracket && bracket.stopLoss && bracket.takeProfit) {
      return evaluateTradeSetupWinChance({
        symbol: state.selectedSymbol,
        direction: bracket.direction ?? 'Buy',
        entry: bracket.price1,
        stopLoss: bracket.stopLoss,
        takeProfit: bracket.takeProfit,
        aoiAnalysis,
        drawings: state.drawings,
        historicalTrades: state.trades,
      });
    }
    if (plan) {
      return evaluateTradeSetupWinChance({
        symbol: state.selectedSymbol,
        direction: plan.direction,
        entry: plan.entry,
        stopLoss: plan.stopLoss,
        takeProfit: plan.takeProfit1,
        aoiAnalysis,
        drawings: state.drawings,
        historicalTrades: state.trades,
      });
    }
    if (!activeQuote) return null;
    const pip = activeInstrument?.pipSize ?? 0.0001;
    const dir = aoiAnalysis?.bias === 'Bearish' ? 'Sell' : 'Buy';
    return evaluateTradeSetupWinChance({
      symbol: state.selectedSymbol,
      direction: dir,
      entry: activeQuote,
      stopLoss: dir === 'Buy' ? activeQuote - pip * 30 : activeQuote + pip * 30,
      takeProfit: dir === 'Buy' ? activeQuote + pip * 60 : activeQuote - pip * 60,
      aoiAnalysis,
      drawings: state.drawings,
      historicalTrades: state.trades,
    });
  }, [state.selectedSymbol, state.drawings, state.trades, quotes, ohlcv, aoiAnalysis, activeInstrument]);

  // Evaluate alert rules ONLY against verified live/delayed market data (never unavailable)
  const evaluateAlerts = useCallback(
    (
      freshQuotes: Record<string, MarketQuote>,
      freshAoiMap: Record<string, AoiAnalysisResult>,
    ) => {
      const triggered: AlertEvent[] = [];
      const now = Date.now();

      for (const rule of state.alertRules) {
        if (!rule.enabled) continue;
        if (rule.lastTriggeredAt && now - new Date(rule.lastTriggeredAt).getTime() < 600_000) {
          continue;
        }

        const q = freshQuotes[rule.symbol];
        const aoi = freshAoiMap[rule.symbol];

        if (rule.type === 'PRICE_LEVEL') {
          if (!q || q.status === 'unavailable' || q.price === null || rule.targetPrice === undefined) {
            continue;
          }
          const hit =
            rule.direction === 'Above' ? q.price >= rule.targetPrice : q.price <= rule.targetPrice;
          if (hit) {
            triggered.push({
              id: `ev-${Date.now()}-${rule.id}`,
              ruleId: rule.id,
              symbol: rule.symbol,
              type: rule.type,
              message: `${rule.symbol} crossed ${rule.direction} ${rule.targetPrice} (Current: ${q.price})`,
              triggeredAt: new Date().toISOString(),
              read: false,
            });
          }
          continue;
        }

        if (!aoi || aoi.dataStatus === 'unavailable') continue;

        let matched = false;
        let msg = '';
        if (rule.type === 'COMPLETE_SETUP' && aoi.classification === 'Confirmed') {
          matched = true;
          msg = `${rule.symbol} Confirmed 7/7 AOI Swing Setup (${aoi.bias} · Score ${aoi.score}/100)`;
        } else if (
          rule.type === 'AOI_ZONE' &&
          aoi.conditions.find((c) => c.key === 'dailyAoi')?.state === 'Passed'
        ) {
          matched = true;
          msg = `${rule.symbol} entered Daily AOI zone (${aoi.bias} bias)`;
        } else if (
          rule.type === 'LIQUIDITY_GRAB' &&
          aoi.conditions.find((c) => c.key === 'liquiditySweep')?.state === 'Passed'
        ) {
          matched = true;
          msg = `${rule.symbol} swept liquidity level with rejection`;
        } else if (
          rule.type === 'BOS_CONFIRMATION' &&
          aoi.conditions.find((c) => c.key === 'thirtyMinBos')?.state === 'Passed'
        ) {
          matched = true;
          msg = `${rule.symbol} confirmed 30M Break of Structure (${aoi.bias})`;
        } else if (
          rule.type === 'WEEKLY_TREND_CHANGE' &&
          aoi.conditions.find((c) => c.key === 'weeklyTrend')?.state === 'Passed'
        ) {
          matched = true;
          msg = `${rule.symbol} Weekly bias aligned: ${aoi.bias}`;
        }

        if (matched) {
          triggered.push({
            id: `ev-${Date.now()}-${rule.id}`,
            ruleId: rule.id,
            symbol: rule.symbol,
            type: rule.type,
            message: msg,
            triggeredAt: new Date().toISOString(),
            read: false,
          });

          if (
            rule.browserNotify &&
            typeof Notification !== 'undefined' &&
            Notification.permission === 'granted'
          ) {
            try {
              new Notification(`FX REYAN · ${rule.symbol}`, { body: msg });
            } catch {
              // Ignore browser notification restrictions
            }
          }
        }
      }

      if (triggered.length > 0) {
        recordAlertEvents(triggered);
      }
    },
    [state.alertRules, recordAlertEvents],
  );

  // Fetch all 42 instruments on mount/refresh + fast real-time quote stream for active/crypto tickers
  useEffect(() => {
    if (showSplash) return;
    let cancelled = false;
    const allSymbolsParam = INSTRUMENTS.map((i) => i.symbol).join(',');
    const prioritySymbolsParam = Array.from(
      new Set([
        state.selectedSymbol,
        'EURUSD',
        'XAUUSD',
        'GBPUSD',
        'USDJPY',
        'BTCUSD',
        'ETHUSD',
        'SOLUSD',
        'SPX500',
        'NAS100',
        'USOIL',
        ...state.watchlist.map((w) => w.symbol),
      ]),
    ).join(',');

    const fetchQuotes = async (symbolsParam: string) => {
      try {
        const res = await fetch(`/api/market/quotes?symbols=${encodeURIComponent(symbolsParam)}`);
        if (!res.ok) return;
        const data = (await res.json()) as { quotes: MarketQuote[] };
        if (cancelled) return;
        const map: Record<string, MarketQuote> = {};
        for (const q of data.quotes) map[q.symbol] = q;
        setQuotes((prev) => {
          const merged = { ...prev, ...map };
          evaluateAlerts(merged, aoiCache);
          return merged;
        });
      } catch {
        // Leave existing quote states honest
      }
    };

    // Immediate full directory fetch, then fast real-time priority ticker polling
    fetchQuotes(allSymbolsParam);
    const fastTimer = setInterval(
      () => fetchQuotes(prioritySymbolsParam),
      isActiveLiveProvider ? 4_000 : 12_000,
    );
    const fullTimer = setInterval(() => fetchQuotes(allSymbolsParam), 45_000);

    return () => {
      cancelled = true;
      clearInterval(fastTimer);
      clearInterval(fullTimer);
    };
  }, [showSplash, state.selectedSymbol, state.watchlist, isActiveLiveProvider]);

  // Fetch active symbol OHLCV candles when symbol/timeframe changes, plus silent background live candle updates
  useEffect(() => {
    if (showSplash) return;
    const controller = new AbortController();
    const { selectedSymbol: symbol, chartSettings: { timeframe } } = state;
    const interval = isActiveLiveProvider ? 12_000 : 45_000;
    let timer: ReturnType<typeof setTimeout>;

    const loadOhlcv = async () => {
      try {
        const params = new URLSearchParams({ symbol, timeframe });
        const response = await fetch(
          `/api/market/ohlcv?${params}`,
          { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]) },
        );
        if (!response.ok) throw new Error('Market data request failed');
        const data = (await response.json()) as MarketOhlcvResponse;
        if (data.symbol !== symbol || data.timeframe !== timeframe || !Array.isArray(data.candles)) {
          throw new Error('Unexpected chart response');
        }
        if (!controller.signal.aborted) setCandleFeed(data);
      } catch {
        if (!controller.signal.aborted) {
          setCandleFeed({
            symbol,
            timeframe,
            candles: [],
            status: 'unavailable',
            provider: 'Network',
            error: 'Unable to reach market data backend.',
            fetchedAt: new Date().toISOString(),
          });
        }
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(loadOhlcv, interval);
      }
    };

    loadOhlcv();

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [showSplash, state.selectedSymbol, state.chartSettings.timeframe, isActiveLiveProvider]);

  // Fetch active symbol AOI Multi-Timeframe Analysis
  useEffect(() => {
    if (showSplash) return;
    let cancelled = false;
    setAoiLoading(true);
    fetch(`/api/market/aoi-analysis?symbol=${encodeURIComponent(state.selectedSymbol)}`)
      .then((r) => r.json())
      .then((data: AoiAnalysisResult) => {
        if (cancelled) return;
        setAoiAnalysis(data);
        setAoiCache((prev) => {
          const next = { ...prev, [data.symbol]: data };
          evaluateAlerts(quotes, next);
          return next;
        });
      })
      .catch(() => {
        if (!cancelled) setAoiAnalysis(null);
      })
      .finally(() => {
        if (!cancelled) setAoiLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showSplash, state.selectedSymbol]);

  const handleRunScan = useCallback(
    async (symbols: string[]) => {
      setScanning(true);
      try {
        const res = await fetch(
          `/api/market/aoi-scan?symbols=${encodeURIComponent(symbols.join(','))}`,
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          results: AoiAnalysisResult[];
          evaluatedAt: string;
        };
        setScanResults(data.results);
        setLastScanTime(data.evaluatedAt);
        const nextCache: Record<string, AoiAnalysisResult> = { ...aoiCache };
        for (const item of data.results) {
          nextCache[item.symbol] = item;
        }
        setAoiCache(nextCache);
        evaluateAlerts(quotes, nextCache);
      } finally {
        setScanning(false);
      }
    },
    [aoiCache, quotes, evaluateAlerts],
  );

  // Trigger initial background AOI scan once on mount across core multi-asset markets
  useEffect(() => {
    if (showSplash) return;
    handleRunScan([
      'EURUSD',
      'GBPUSD',
      'USDJPY',
      'USDCHF',
      'AUDUSD',
      'USDCAD',
      'EURJPY',
      'GBPJPY',
      'EURGBP',
      'XAUUSD',
      'XAGUSD',
      'BTCUSD',
      'ETHUSD',
      'SOLUSD',
      'SPX500',
      'NAS100',
      'US30',
      'USOIL',
    ]);
  }, [showSplash]);

  const unreadAlertsCount = useMemo(
    () => state.alertEvents.filter((e) => !e.read).length,
    [state.alertEvents],
  );

  const isSelectedInWatchlist = useMemo(
    () => state.watchlist.some((w) => w.symbol === state.selectedSymbol),
    [state.watchlist, state.selectedSymbol],
  );

  const handleToggleWatchlist = (symbol: string) => {
    if (state.watchlist.some((w) => w.symbol === symbol)) {
      removeWatchlistItem(symbol);
    } else {
      upsertWatchlistItem({
        symbol,
        favorite: true,
        keyLevels: 'Added from terminal chart',
        personalNotes: '',
        updatedAt: new Date().toISOString(),
      });
    }
  };

  const handleNavigate = (section: NavSection, subTab?: string) => {
    setActiveSection(section);
    if (section === 'markets' && (subTab === 'terminal' || subTab === 'alerts' || subTab === 'risk')) {
      setMarketsTab(subTab);
    } else if (section === 'scanner' && (subTab === 'scan' || subTab === 'playbook')) {
      setScannerTab(subTab);
    } else if (section === 'journal' && (subTab === 'log' || subTab === 'psychology')) {
      setJournalTab(subTab);
    } else if (section === 'analytics' && (subTab === 'dashboard' || subTab === 'reports')) {
      setAnalyticsTab(subTab);
    }
  };

  const renderSubTabs = <T extends string>(
    tabs: { id: T; label: string }[],
    active: T,
    onChange: (id: T) => void,
  ) => (
    <div className="mb-5 flex items-center gap-1 p-1 rounded-lg bg-chrome border border-white/[0.08] w-fit">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => onChange(t.id)}
          className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            active === t.id
              ? 'bg-brass text-ink font-semibold'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );

  if (showSplash) {
    return (
      <IntroSplash
        onEnter={() => setShowSplash(false)}
        onOpenChart={() => {
          setSelectedSymbol('BTCUSD');
          updateChartSettings({ timeframe: '30M' });
          setActiveSection('markets');
          setMarketsTab('terminal');
          setShowSplash(false);
        }}
      />
    );
  }

  return (
    <div className="terminal-shell min-h-screen bg-midnight text-ivory flex">
      <Sidebar
        activeSection={activeSection}
        onSelect={(sec) => setActiveSection(sec)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        unreadAlertsCount={unreadAlertsCount}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activeSection={activeSection}
          selectedSymbol={state.selectedSymbol}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenQuickSearch={() => setQuickSearchOpen(true)}
          onOpenLogTrade={() => {
            setActiveSection('journal');
            setJournalTab('log');
            setJournalModalTrigger(true);
          }}
          onNavigateAlerts={() => {
            setActiveSection('markets');
            setMarketsTab('alerts');
          }}
          onOpenAiAssistant={() => {
            setAiPlannedTrade(null);
            setAiDrawerOpen(true);
          }}
          unreadAlertsCount={unreadAlertsCount}
        />

        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
          {activeSection === 'command' && (
            <CommandCentreView
              selectedSymbol={state.selectedSymbol}
              onSelectSymbol={setSelectedSymbol}
              quotes={quotes}
              candles={ohlcv?.candles ?? []}
              candlesStatus={ohlcv?.status ?? 'unavailable'}
              candlesProvider={ohlcv?.provider}
              candlesDelayNote={ohlcv?.delayNote}
              candlesError={ohlcv?.error}
              candlesLoading={candlesLoading}
              aoiAnalysis={aoiAnalysis}
              aoiLoading={aoiLoading}
              chartSettings={state.chartSettings}
              onUpdateChartSettings={updateChartSettings}
              drawings={state.drawings}
              analytics={analytics}
              accountBalance={state.accountBalance}
              accountCurrency={state.accountCurrency}
              defaultRiskPercent={state.defaultRiskPercent}
              watchlist={state.watchlist}
              trades={state.trades}
              scanResults={scanResults}
              scanning={scanning}
              onRescanMarkets={() =>
                handleRunScan([
                  'EURUSD',
                  'GBPUSD',
                  'USDJPY',
                  'USDCHF',
                  'AUDUSD',
                  'USDCAD',
                  'EURJPY',
                  'GBPJPY',
                  'EURGBP',
                  'XAUUSD',
                  'XAGUSD',
                  'BTCUSD',
                  'ETHUSD',
                  'SOLUSD',
                  'SPX500',
                  'NAS100',
                  'US30',
                  'USOIL',
                ])
              }
              onLogTicketTrade={addTrade}
              onNavigate={handleNavigate}
            />
          )}

          {activeSection === 'markets' && (
            <div>
              {renderSubTabs(
                [
                  { id: 'terminal', label: 'Chart Terminal' },
                  { id: 'alerts', label: 'Watchlist & Alerts' },
                  { id: 'risk', label: 'Risk Calculator' },
                ],
                marketsTab,
                setMarketsTab,
              )}

              {marketsTab === 'terminal' && (
                <ChartTerminalView
                  selectedSymbol={state.selectedSymbol}
                  onSelectSymbol={setSelectedSymbol}
                  quotes={quotes}
                  candles={ohlcv?.candles ?? []}
                  candlesStatus={ohlcv?.status ?? 'unavailable'}
                  candlesProvider={ohlcv?.provider}
                  candlesDelayNote={ohlcv?.delayNote}
                  candlesError={ohlcv?.error}
                  candlesLoading={candlesLoading}
                  aoiAnalysis={aoiAnalysis}
                  chartSettings={state.chartSettings}
                  onUpdateChartSettings={updateChartSettings}
                  drawings={state.drawings}
                  onAddDrawing={addDrawing}
                  onDeleteDrawing={deleteDrawing}
                  onClearDrawings={clearDrawingsForSymbol}
                  isInWatchlist={isSelectedInWatchlist}
                  onToggleWatchlist={handleToggleWatchlist}
                  trades={state.trades}
                  onOpenAiAssistant={(planned) => {
                    setAiPlannedTrade(planned ?? null);
                    setAiDrawerOpen(true);
                  }}
                  onPrefillRiskCalculator={(entry, sl, tp) => {
                    setRiskPrefill({ entry, sl, tp });
                    setMarketsTab('risk');
                  }}
                />
              )}

              {marketsTab === 'alerts' && (
                <AlertsWatchlistView
                  watchlist={state.watchlist}
                  quotes={quotes}
                  aoiCache={aoiCache}
                  onUpsertWatchlist={upsertWatchlistItem}
                  onRemoveWatchlist={removeWatchlistItem}
                  onSelectSymbolForChart={(sym) => {
                    setSelectedSymbol(sym);
                    setMarketsTab('terminal');
                  }}
                  alertRules={state.alertRules}
                  alertEvents={state.alertEvents}
                  onAddAlertRule={addAlertRule}
                  onToggleAlertRule={toggleAlertRule}
                  onDeleteAlertRule={deleteAlertRule}
                  onMarkAllRead={markAllAlertsRead}
                />
              )}

              {marketsTab === 'risk' && (
                <RiskCalculatorView
                  selectedSymbol={state.selectedSymbol}
                  quotes={quotes}
                  accountBalance={state.accountBalance}
                  accountCurrency={state.accountCurrency}
                  defaultRiskPercent={state.defaultRiskPercent}
                  prefillValues={riskPrefill}
                  onUpdateAccountSettings={updateAccountSettings}
                />
              )}
            </div>
          )}

          {activeSection === 'scanner' && (
            <div>
              {renderSubTabs(
                [
                  { id: 'scan', label: 'Multi-Timeframe Scanner' },
                  { id: 'playbook', label: 'AOI Strategy Playbook' },
                ],
                scannerTab,
                setScannerTab,
              )}

              {scannerTab === 'scan' && (
                <AoiScannerView
                  results={scanResults}
                  scanning={scanning}
                  lastScanTime={lastScanTime}
                  onRunScan={handleRunScan}
                  onInspectSymbol={(sym) => {
                    setSelectedSymbol(sym);
                    setActiveSection('markets');
                    setMarketsTab('terminal');
                  }}
                />
              )}

              {scannerTab === 'playbook' && (
                <StrategyLibraryView
                  experimentalStrategies={state.experimentalStrategies}
                  onAddExperimental={addExperimentalStrategy}
                  onDeleteExperimental={deleteExperimentalStrategy}
                />
              )}
            </div>
          )}

          {activeSection === 'journal' && (
            <div>
              {renderSubTabs(
                [
                  { id: 'log', label: 'Trade Log' },
                  { id: 'psychology', label: 'Psychology & Discipline' },
                ],
                journalTab,
                setJournalTab,
              )}

              {journalTab === 'log' && (
                <TradeJournalView
                  trades={state.trades}
                  accountBalance={state.accountBalance}
                  onAddTrade={addTrade}
                  onUpdateTrade={updateTrade}
                  onDeleteTrade={deleteTrade}
                  externalModalOpen={journalModalTrigger}
                  onCloseExternalModal={() => setJournalModalTrigger(false)}
                />
              )}

              {journalTab === 'psychology' && (
                <PsychologyView
                  logs={state.psychologyLogs}
                  onAddLog={addPsychologyLog}
                  onDeleteLog={deletePsychologyLog}
                />
              )}
            </div>
          )}

          {activeSection === 'analytics' && (
            <div>
              {renderSubTabs(
                [
                  { id: 'dashboard', label: 'Performance Analytics' },
                  { id: 'reports', label: 'Reports & Backup' },
                ],
                analyticsTab,
                setAnalyticsTab,
              )}

              {analyticsTab === 'dashboard' && <AnalyticsDashboardView analytics={analytics} />}

              {analyticsTab === 'reports' && (
                <ReportsBackupView
                  trades={state.trades}
                  psychLogs={state.psychologyLogs}
                  aoiScanResults={scanResults}
                  watchlistCount={state.watchlist.length}
                  onExportBackupJson={exportBackupJson}
                  onImportBackupJson={importBackupJson}
                  onClearAllData={clearAllJournalData}
                  onResetSeedData={resetToSeedData}
                />
              )}
            </div>
          )}

          {activeSection === 'backtest' && (
            <div className="space-y-8">
              <BacktestingLabView
                sessions={state.backtestSessions}
                onSaveSession={saveBacktestSession}
                onDeleteSession={deleteBacktestSession}
              />

              <section
                aria-label="Chart Analysis Below Backtesting Lab"
                className="pt-6 border-t border-white/[0.08]"
              >
                <ChartTerminalView
                  sectionTitle="Chart Analysis & Live Drawings"
                  selectedSymbol={state.selectedSymbol}
                  onSelectSymbol={setSelectedSymbol}
                  quotes={quotes}
                  candles={ohlcv?.candles ?? []}
                  candlesStatus={ohlcv?.status ?? 'unavailable'}
                  candlesProvider={ohlcv?.provider}
                  candlesDelayNote={ohlcv?.delayNote}
                  candlesError={ohlcv?.error}
                  candlesLoading={candlesLoading}
                  aoiAnalysis={aoiAnalysis}
                  chartSettings={state.chartSettings}
                  onUpdateChartSettings={updateChartSettings}
                  drawings={state.drawings}
                  onAddDrawing={addDrawing}
                  onDeleteDrawing={deleteDrawing}
                  onClearDrawings={clearDrawingsForSymbol}
                  isInWatchlist={isSelectedInWatchlist}
                  onToggleWatchlist={handleToggleWatchlist}
                  trades={state.trades}
                  onOpenAiAssistant={(planned) => {
                    setAiPlannedTrade(planned ?? null);
                    setAiDrawerOpen(true);
                  }}
                  onPrefillRiskCalculator={(entry, sl, tp) => {
                    setRiskPrefill({ entry, sl, tp });
                    setActiveSection('markets');
                    setMarketsTab('risk');
                  }}
                />
              </section>
            </div>
          )}
        </main>
      </div>

      <QuickMarketModal
        open={quickSearchOpen}
        onClose={() => setQuickSearchOpen(false)}
        selectedSymbol={state.selectedSymbol}
        quotes={quotes}
        onSelectSymbol={setSelectedSymbol}
      />

      <AiAssistantDrawer
        open={aiDrawerOpen}
        onClose={() => setAiDrawerOpen(false)}
        selectedSymbol={state.selectedSymbol}
        timeframe={state.chartSettings.timeframe}
        quote={quotes[state.selectedSymbol] ?? null}
        aoiAnalysis={aoiAnalysis}
        setupEvaluation={activeSetupEvaluation}
        plannedTrade={aiPlannedTrade}
        drawings={state.drawings}
        analytics={analytics}
      />
    </div>
  );
}
