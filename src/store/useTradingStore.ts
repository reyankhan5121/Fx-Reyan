import { useCallback, useEffect, useState } from 'react';
import {
  SEED_ALERTS,
  SEED_BACKTEST_SESSIONS,
  SEED_EXPERIMENTAL_STRATEGIES,
  SEED_PSYCHOLOGY_LOGS,
  SEED_TRADES,
  SEED_WATCHLIST,
} from '../domain/seedData';
import type {
  AlertEvent,
  AlertRule,
  BacktestSession,
  ChartDrawing,
  ChartSettings,
  ExperimentalStrategy,
  PsychologyLog,
  TradeRecord,
  WatchlistEntry,
} from '../domain/types';

const STORAGE_KEY = 'fx_reyan_terminal_db_v1';

export interface TradingDatabaseState {
  version: number;
  accountBalance: number;
  accountCurrency: 'USD' | 'EUR' | 'GBP';
  defaultRiskPercent: number;
  selectedSymbol: string;
  chartSettings: ChartSettings;
  drawings: ChartDrawing[];
  trades: TradeRecord[];
  watchlist: WatchlistEntry[];
  psychologyLogs: PsychologyLog[];
  alertRules: AlertRule[];
  alertEvents: AlertEvent[];
  backtestSessions: BacktestSession[];
  experimentalStrategies: ExperimentalStrategy[];
}

export const DEFAULT_CHART_SETTINGS: ChartSettings = {
  timeframe: '4H',
  showEma20: true,
  showEma50: true,
  showVolume: true,
  showAoiZones: true,
  showLiquidity: true,
  showBosMarkers: true,
  showTradeLevels: true,
};

export function createInitialState(): TradingDatabaseState {
  return {
    version: 1,
    accountBalance: 100000,
    accountCurrency: 'USD',
    defaultRiskPercent: 1.0,
    selectedSymbol: 'EURUSD',
    chartSettings: DEFAULT_CHART_SETTINGS,
    drawings: [],
    trades: SEED_TRADES,
    watchlist: SEED_WATCHLIST,
    psychologyLogs: SEED_PSYCHOLOGY_LOGS,
    alertRules: SEED_ALERTS,
    alertEvents: [],
    backtestSessions: SEED_BACKTEST_SESSIONS,
    experimentalStrategies: SEED_EXPERIMENTAL_STRATEGIES,
  };
}

function loadStateFromStorage(): TradingDatabaseState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as Partial<TradingDatabaseState>;
    const base = createInitialState();
    return {
      ...base,
      ...parsed,
      chartSettings: { ...DEFAULT_CHART_SETTINGS, ...(parsed.chartSettings ?? {}) },
      drawings: Array.isArray(parsed.drawings) ? parsed.drawings : base.drawings,
      trades: Array.isArray(parsed.trades) ? parsed.trades : base.trades,
      watchlist: Array.isArray(parsed.watchlist) ? parsed.watchlist : base.watchlist,
      psychologyLogs: Array.isArray(parsed.psychologyLogs)
        ? parsed.psychologyLogs
        : base.psychologyLogs,
      alertRules: Array.isArray(parsed.alertRules) ? parsed.alertRules : base.alertRules,
      alertEvents: Array.isArray(parsed.alertEvents) ? parsed.alertEvents : base.alertEvents,
      backtestSessions: Array.isArray(parsed.backtestSessions)
        ? parsed.backtestSessions
        : base.backtestSessions,
      experimentalStrategies: Array.isArray(parsed.experimentalStrategies)
        ? parsed.experimentalStrategies
        : base.experimentalStrategies,
    };
  } catch {
    return createInitialState();
  }
}

export function useTradingStore() {
  const [state, setState] = useState<TradingDatabaseState>(() => loadStateFromStorage());

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors if very large screenshots are attached
    }
  }, [state]);

  const setSelectedSymbol = useCallback((symbol: string) => {
    setState((prev) => ({ ...prev, selectedSymbol: symbol.toUpperCase() }));
  }, []);

  const updateChartSettings = useCallback((patch: Partial<ChartSettings>) => {
    setState((prev) => ({
      ...prev,
      chartSettings: { ...prev.chartSettings, ...patch },
    }));
  }, []);

  const updateAccountSettings = useCallback(
    (patch: {
      accountBalance?: number;
      accountCurrency?: 'USD' | 'EUR' | 'GBP';
      defaultRiskPercent?: number;
    }) => {
      setState((prev) => ({ ...prev, ...patch }));
    },
    [],
  );

  const addTrade = useCallback((trade: TradeRecord) => {
    setState((prev) => ({ ...prev, trades: [trade, ...prev.trades] }));
  }, []);

  const updateTrade = useCallback((trade: TradeRecord) => {
    setState((prev) => ({
      ...prev,
      trades: prev.trades.map((t) => (t.id === trade.id ? trade : t)),
    }));
  }, []);

  const deleteTrade = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      trades: prev.trades.filter((t) => t.id !== id),
    }));
  }, []);

  const addDrawing = useCallback((drawing: ChartDrawing) => {
    setState((prev) => ({ ...prev, drawings: [...prev.drawings, drawing] }));
  }, []);

  const deleteDrawing = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      drawings: prev.drawings.filter((d) => d.id !== id),
    }));
  }, []);

  const clearDrawingsForSymbol = useCallback((symbol: string) => {
    setState((prev) => ({
      ...prev,
      drawings: prev.drawings.filter((d) => d.symbol !== symbol),
    }));
  }, []);

  const upsertWatchlistItem = useCallback((entry: WatchlistEntry) => {
    setState((prev) => {
      const exists = prev.watchlist.some((w) => w.symbol === entry.symbol);
      return {
        ...prev,
        watchlist: exists
          ? prev.watchlist.map((w) => (w.symbol === entry.symbol ? entry : w))
          : [entry, ...prev.watchlist],
      };
    });
  }, []);

  const removeWatchlistItem = useCallback((symbol: string) => {
    setState((prev) => ({
      ...prev,
      watchlist: prev.watchlist.filter((w) => w.symbol !== symbol),
    }));
  }, []);

  const addPsychologyLog = useCallback((log: PsychologyLog) => {
    setState((prev) => ({ ...prev, psychologyLogs: [log, ...prev.psychologyLogs] }));
  }, []);

  const deletePsychologyLog = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      psychologyLogs: prev.psychologyLogs.filter((p) => p.id !== id),
    }));
  }, []);

  const addAlertRule = useCallback((rule: AlertRule) => {
    setState((prev) => ({ ...prev, alertRules: [rule, ...prev.alertRules] }));
  }, []);

  const toggleAlertRule = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      alertRules: prev.alertRules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)),
    }));
  }, []);

  const deleteAlertRule = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      alertRules: prev.alertRules.filter((r) => r.id !== id),
    }));
  }, []);

  const recordAlertEvents = useCallback((events: AlertEvent[]) => {
    if (events.length === 0) return;
    setState((prev) => {
      const updatedRules = prev.alertRules.map((rule) => {
        const hit = events.find((e) => e.ruleId === rule.id);
        return hit ? { ...rule, lastTriggeredAt: hit.triggeredAt } : rule;
      });
      return {
        ...prev,
        alertRules: updatedRules,
        alertEvents: [...events, ...prev.alertEvents].slice(0, 100),
      };
    });
  }, []);

  const markAllAlertsRead = useCallback(() => {
    setState((prev) => ({
      ...prev,
      alertEvents: prev.alertEvents.map((e) => ({ ...e, read: true })),
    }));
  }, []);

  const saveBacktestSession = useCallback((session: BacktestSession) => {
    setState((prev) => {
      const exists = prev.backtestSessions.some((s) => s.id === session.id);
      return {
        ...prev,
        backtestSessions: exists
          ? prev.backtestSessions.map((s) => (s.id === session.id ? session : s))
          : [session, ...prev.backtestSessions],
      };
    });
  }, []);

  const deleteBacktestSession = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      backtestSessions: prev.backtestSessions.filter((s) => s.id !== id),
    }));
  }, []);

  const addExperimentalStrategy = useCallback((strat: ExperimentalStrategy) => {
    setState((prev) => ({
      ...prev,
      experimentalStrategies: [strat, ...prev.experimentalStrategies],
    }));
  }, []);

  const deleteExperimentalStrategy = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      experimentalStrategies: prev.experimentalStrategies.filter((s) => s.id !== id),
    }));
  }, []);

  const exportBackupJson = useCallback(() => {
    return JSON.stringify(state, null, 2);
  }, [state]);

  const importBackupJson = useCallback((jsonText: string): { ok: boolean; error?: string } => {
    try {
      const parsed = JSON.parse(jsonText) as Partial<TradingDatabaseState>;
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.trades)) {
        return { ok: false, error: 'Invalid FX REYAN backup format: missing trades array.' };
      }
      const base = createInitialState();
      setState({
        ...base,
        ...parsed,
        chartSettings: { ...DEFAULT_CHART_SETTINGS, ...(parsed.chartSettings ?? {}) },
      });
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to parse JSON backup.',
      };
    }
  }, []);

  const clearAllJournalData = useCallback(() => {
    setState((prev) => ({
      ...prev,
      trades: [],
      psychologyLogs: [],
      backtestSessions: [],
      alertEvents: [],
    }));
  }, []);

  const resetToSeedData = useCallback(() => {
    setState(createInitialState());
  }, []);

  return {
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
  };
}
