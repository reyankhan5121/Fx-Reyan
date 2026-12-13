export type MarketCategory =
  | 'Forex Majors'
  | 'Forex Minors'
  | 'Forex Exotics'
  | 'Metals'
  | 'Indices'
  | 'Crypto'
  | 'Energy';

export type Timeframe = '30M' | '1H' | '4H' | '1D' | '1W';

export type FeedStatus = 'live' | 'delayed' | 'unavailable';

export interface InstrumentSpec {
  symbol: string;
  name: string;
  category: MarketCategory;
  baseCurrency: string;
  quoteCurrency: string;
  provider: 'yahoo' | 'binance';
  providerSymbol: string;
  proxyNote?: string;
  pipSize: number;
  pricePrecision: number;
  contractSize: number; // units per 1.00 standard lot
  minLot: number;
  lotStep: number;
  sessions: string;
  defaultSpreadPips: number;
}

export interface Candle {
  time: number; // Unix seconds UTC
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface MarketQuote {
  symbol: string;
  price: number | null;
  prevClose: number | null;
  change: number | null;
  changePercent: number | null;
  dayHigh: number | null;
  dayLow: number | null;
  status: FeedStatus;
  provider: string;
  delayNote?: string;
  error?: string;
  fetchedAt: string;
}

export interface MarketOhlcvResponse {
  symbol: string;
  timeframe: Timeframe;
  candles: Candle[];
  status: FeedStatus;
  provider: string;
  delayNote?: string;
  error?: string;
  fetchedAt: string;
}

export type ConditionState = 'Passed' | 'Failed' | 'Waiting' | 'Not available';

export type AoiBias = 'Bullish' | 'Bearish' | 'Neutral' | 'Unavailable';

export type SetupClassification =
  | 'Confirmed'
  | 'Developing'
  | 'Incomplete'
  | 'Data Unavailable';

export interface AoiZone {
  id: string;
  timeframe: '1W' | '1D';
  type: 'Bullish AOI' | 'Bearish AOI';
  high: number;
  low: number;
  midpoint: number;
  strength: number; // 1-3 based on impulse & structure touches
  createdTime: number;
  distancePips: number;
  priceInside: boolean;
}

export interface LiquidityLevel {
  id: string;
  timeframe: '1W' | '1D' | '4H';
  side: 'Buy-Side Liquidity' | 'Sell-Side Liquidity';
  price: number;
  swept: boolean;
  time: number;
}

export interface StructureEvent {
  time: number;
  timeframe: '1W' | '1D' | '4H' | '30M';
  label: string;
  direction: 'Bullish' | 'Bearish';
  price: number;
}

export interface AoiConditionResult {
  key:
    | 'weeklyTrend'
    | 'dailyAoi'
    | 'liquiditySweep'
    | 'fourHourStructure'
    | 'emaConfirmation'
    | 'reversalCandle'
    | 'thirtyMinBos';
  label: string;
  timeframe: '1W' | '1D' | '4H' | '30M';
  mandatory: true;
  state: ConditionState;
  detail: string;
}

export interface AoiTradePlan {
  direction: 'Buy' | 'Sell';
  entry: number;
  stopLoss: number;
  takeProfit1: number;
  takeProfit2: number;
  stopDistancePips: number;
  riskReward1: number;
  riskReward2: number;
}

export interface AoiAnalysisResult {
  symbol: string;
  evaluatedAt: string;
  dataStatus: FeedStatus;
  unavailableReason?: string;
  bias: AoiBias;
  classification: SetupClassification;
  score: number; // 0-100 explainable structural score
  scoreCappedByGate: boolean;
  currentPrice: number | null;
  conditions: AoiConditionResult[];
  zones: AoiZone[];
  liquidityLevels: LiquidityLevel[];
  structureEvents: StructureEvent[];
  tradePlan: AoiTradePlan | null;
  summary: string;
}

export type TradeDirection = 'Buy' | 'Sell';
export type TradeResult = 'Win' | 'Loss' | 'Breakeven' | 'Open';
export type SetupQuality = 'A+' | 'A' | 'B' | 'C';

export interface TradeRecord {
  id: string;
  market: string;
  direction: TradeDirection;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  exitPrice: number | null;
  entryDate: string; // ISO or YYYY-MM-DDTHH:mm
  exitDate: string | null;
  timeframe: Timeframe;
  strategy: string;
  riskPercent: number;
  accountBalanceAtEntry: number;
  riskRewardPlanned: number;
  result: TradeResult;
  rMultiple: number;
  pnlMonetary: number;
  setupQuality: SetupQuality;
  executionMistakes: string[];
  psychologyNotes: string;
  entryScreenshot?: string;
  exitScreenshot?: string;
  createdAt: string;
}

export interface ChartDrawing {
  id: string;
  symbol: string;
  type:
    | 'horizontal'
    | 'vertical'
    | 'trendline'
    | 'ray'
    | 'rectangle'
    | 'fibonacci'
    | 'aoi_box'
    | 'entry_sl_tp';
  label: string;
  color: string;
  price1: number;
  price2?: number;
  time1?: number;
  time2?: number;
  stopLoss?: number;
  takeProfit?: number;
  direction?: TradeDirection;
}

export interface SetupWinFactor {
  label: string;
  impact: 'Positive' | 'Neutral' | 'Negative';
  detail: string;
}

export interface SetupWinEvaluation {
  winChancePercent: number;
  verdict:
    | 'High-Conviction AOI Alignment'
    | 'High-Probability Developing Setup'
    | 'Developing — Wait for Confirmation'
    | 'Low Probability / Counter-Setup'
    | 'Feed Unavailable';
  recommendation: 'Take Setup' | 'Wait for Trigger' | 'Skip Trade';
  plannedRR: number;
  alignedWithWeekly: boolean;
  insideDrawingZone: boolean;
  historicalSampleSize: number;
  historicalWinRate: number | null;
  factors: SetupWinFactor[];
}

export interface ChartSettings {
  timeframe: Timeframe;
  showEma20: boolean;
  showEma50: boolean;
  showVolume: boolean;
  showAoiZones: boolean;
  showLiquidity: boolean;
  showBosMarkers: boolean;
  showTradeLevels: boolean;
}

export interface WatchlistEntry {
  symbol: string;
  favorite: boolean;
  personalNotes: string;
  keyLevels: string;
  updatedAt: string;
}

export type AlertType =
  | 'AOI_ZONE'
  | 'WEEKLY_TREND_CHANGE'
  | 'LIQUIDITY_GRAB'
  | 'BOS_CONFIRMATION'
  | 'COMPLETE_SETUP'
  | 'PRICE_LEVEL';

export interface AlertRule {
  id: string;
  symbol: string;
  type: AlertType;
  conditionLabel: string;
  targetPrice?: number;
  direction?: 'Above' | 'Below';
  enabled: boolean;
  browserNotify: boolean;
  lastTriggeredAt?: string;
  createdAt: string;
}

export interface AlertEvent {
  id: string;
  ruleId: string;
  symbol: string;
  type: AlertType;
  message: string;
  triggeredAt: string;
  read: boolean;
}

export interface PsychologyLog {
  id: string;
  date: string; // YYYY-MM-DD
  tradeId?: string;
  symbol?: string;
  patienceScore: number; // 1-10
  adherenceScore: number; // 1-10
  flags: {
    earlyEntry: boolean;
    revengeTrading: boolean;
    overtrading: boolean;
    fomo: boolean;
    ruleViolation: boolean;
    emotionalDecision: boolean;
    missedSetup: boolean;
  };
  preTradeChecklist: {
    weeklyBiasConfirmed: boolean;
    insideDailyAoi: boolean;
    liquiditySwept: boolean;
    fourHourRetestValid: boolean;
    thirtyMinBosPrinted: boolean;
    riskWithinPlan: boolean;
    calmMentalState: boolean;
  };
  postTradeChecklist: {
    followedEntryRules: boolean;
    respectedStopLoss: boolean;
    managedTakeProfitPerPlan: boolean;
    journaledWithScreenshots: boolean;
  };
  notes: string;
}

export type SameCandleConflictPolicy = 'conservative_sl_first' | 'favorable_tp_first';

export interface BacktestTrade {
  id: string;
  sessionId: string;
  symbol: string;
  timeframe: Timeframe;
  strategy: string;
  direction: TradeDirection;
  entryTime: number;
  exitTime: number | null;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  exitPrice: number | null;
  spreadPips: number;
  commissionPerLot: number;
  lots: number;
  plannedRR?: number;
  result: 'Win' | 'Loss' | 'Breakeven' | 'Open';
  rMultiple: number;
  sameCandleConflict: boolean;
  mistakes?: string[];
  notes: string;
}

export interface BacktestSession {
  id: string;
  name: string;
  symbol: string;
  timeframe: Timeframe;
  strategy: string;
  spreadPips: number;
  commissionPerLot: number;
  conflictPolicy: SameCandleConflictPolicy;
  createdAt: string;
  trades: BacktestTrade[];
  drawings?: ChartDrawing[];
}

export interface StrategyVersion {
  version: string;
  date: string;
  summary: string;
  changes: string;
}

export interface ExperimentalStrategy {
  id: string;
  name: string;
  status: 'Sandbox' | 'Testing' | 'Archived';
  hypothesis: string;
  entryRules: string;
  exitRules: string;
  sampleSize: number;
  notes: string;
  createdAt: string;
}
