import { getInstrument } from './instruments';
import type { InstrumentSpec } from './types';

export interface RiskCalculationInput {
  accountBalance: number;
  riskPercent: number;
  entryPrice: number;
  stopLossPrice: number;
  takeProfitPrice?: number;
  symbol: string;
  accountCurrency?: 'USD' | 'EUR' | 'GBP';
  quoteToAccountRate?: number; // Needed when quoteCurrency !== accountCurrency
}

export interface RiskCalculationOutput {
  valid: boolean;
  error?: string;
  instrument: InstrumentSpec;
  direction: 'Buy' | 'Sell';
  monetaryRisk: number;
  stopDistancePrice: number;
  stopDistancePips: number;
  pipValuePerStandardLot: number;
  positionLots: number;
  positionUnits: number;
  potentialReward: number | null;
  riskRewardRatio: number | null;
  conversionUsed: number;
  formulaSummary: string;
}

export function inferQuoteToAccountRate(
  instrument: InstrumentSpec,
  entryPrice: number,
  accountCurrency: 'USD' | 'EUR' | 'GBP',
  explicitRate?: number,
): { rate: number; note: string } {
  if (instrument.quoteCurrency === accountCurrency) {
    return { rate: 1, note: `Direct ${instrument.quoteCurrency}/${accountCurrency} (1.0000)` };
  }
  if (explicitRate && explicitRate > 0) {
    return {
      rate: explicitRate,
      note: `Custom conversion rate ${instrument.quoteCurrency}->${accountCurrency} (${explicitRate})`,
    };
  }
  // If base is accountCurrency and quote is foreign (e.g., USDJPY, USDCAD, USDCHF on USD account)
  if (instrument.baseCurrency === accountCurrency && entryPrice > 0) {
    const rate = 1 / entryPrice;
    return {
      rate,
      note: `Inverted from ${instrument.symbol} entry (1 / ${entryPrice})`,
    };
  }
  // Approximate cross-quote conversion if no explicit rate supplied
  const fallbackRatesToUsd: Record<string, number> = {
    USD: 1,
    EUR: 1.08,
    GBP: 1.27,
    JPY: 0.0065,
    CHF: 1.12,
    AUD: 0.65,
    CAD: 0.72,
    NZD: 0.6,
    TRY: 0.029,
    ZAR: 0.055,
    MXN: 0.05,
    SGD: 0.74,
    NOK: 0.092,
    SEK: 0.094,
  };
  const quoteUsd = fallbackRatesToUsd[instrument.quoteCurrency] ?? 1;
  const accUsd = fallbackRatesToUsd[accountCurrency] ?? 1;
  const rate = quoteUsd / accUsd;
  return {
    rate,
    note: `Reference rate ${instrument.quoteCurrency}->${accountCurrency} (${rate.toFixed(5)} — override for exact broker rate)`,
  };
}

export function calculatePositionRisk(input: RiskCalculationInput): RiskCalculationOutput {
  const inst = getInstrument(input.symbol);
  if (!inst) {
    throw new Error(`Unknown instrument symbol: ${input.symbol}`);
  }

  const accountCurrency = input.accountCurrency ?? 'USD';
  const { accountBalance, riskPercent, entryPrice, stopLossPrice, takeProfitPrice } = input;

  if (accountBalance <= 0 || riskPercent <= 0 || entryPrice <= 0 || stopLossPrice <= 0) {
    return {
      valid: false,
      error: 'Account balance, risk %, entry price, and stop-loss price must be positive numbers.',
      instrument: inst,
      direction: 'Buy',
      monetaryRisk: 0,
      stopDistancePrice: 0,
      stopDistancePips: 0,
      pipValuePerStandardLot: 0,
      positionLots: 0,
      positionUnits: 0,
      potentialReward: null,
      riskRewardRatio: null,
      conversionUsed: 1,
      formulaSummary: 'Enter valid positive parameters to calculate position size.',
    };
  }

  const stopDistancePrice = Math.abs(entryPrice - stopLossPrice);
  if (stopDistancePrice < inst.pipSize * 0.1) {
    return {
      valid: false,
      error: 'Stop-loss price cannot equal entry price.',
      instrument: inst,
      direction: 'Buy',
      monetaryRisk: 0,
      stopDistancePrice: 0,
      stopDistancePips: 0,
      pipValuePerStandardLot: 0,
      positionLots: 0,
      positionUnits: 0,
      potentialReward: null,
      riskRewardRatio: null,
      conversionUsed: 1,
      formulaSummary: 'Adjust stop-loss away from entry price.',
    };
  }

  const direction = entryPrice > stopLossPrice ? 'Buy' : 'Sell';
  const monetaryRisk = (accountBalance * riskPercent) / 100;
  const stopDistancePips = stopDistancePrice / inst.pipSize;

  const { rate: conversionUsed, note: conversionNote } = inferQuoteToAccountRate(
    inst,
    entryPrice,
    accountCurrency,
    input.quoteToAccountRate,
  );

  // Value of 1 pip for 1.00 standard lot in account currency
  const pipValuePerStandardLot = inst.contractSize * inst.pipSize * conversionUsed;

  // Exact lots = Risk($) / (StopPips * PipValuePerLot)
  const rawLots = monetaryRisk / (stopDistancePips * pipValuePerStandardLot);
  const roundedLots = Math.max(
    0,
    Math.floor(rawLots / inst.lotStep + 1e-9) * inst.lotStep,
  );
  const positionLots = Number(roundedLots.toFixed(2));
  const positionUnits = Math.round(positionLots * inst.contractSize);

  let potentialReward: number | null = null;
  let riskRewardRatio: number | null = null;

  if (takeProfitPrice && takeProfitPrice > 0) {
    const rewardDistancePrice =
      direction === 'Buy' ? takeProfitPrice - entryPrice : entryPrice - takeProfitPrice;
    if (rewardDistancePrice > 0) {
      const rr = rewardDistancePrice / stopDistancePrice;
      riskRewardRatio = Number(rr.toFixed(2));
      potentialReward = Number((monetaryRisk * rr).toFixed(2));
    } else {
      riskRewardRatio = 0;
      potentialReward = 0;
    }
  }

  return {
    valid: true,
    instrument: inst,
    direction,
    monetaryRisk: Number(monetaryRisk.toFixed(2)),
    stopDistancePrice: Number(stopDistancePrice.toFixed(inst.pricePrecision)),
    stopDistancePips: Number(stopDistancePips.toFixed(1)),
    pipValuePerStandardLot: Number(pipValuePerStandardLot.toFixed(4)),
    positionLots,
    positionUnits,
    potentialReward,
    riskRewardRatio,
    conversionUsed: Number(conversionUsed.toFixed(6)),
    formulaSummary: `Contract ${inst.contractSize.toLocaleString()} · Pip ${inst.pipSize} · ${conversionNote}`,
  };
}
