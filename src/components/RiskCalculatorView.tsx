import { Calculator } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { getInstrument, INSTRUMENTS } from '../domain/instruments';
import { calculatePositionRisk } from '../domain/riskCalculator';
import type { MarketQuote } from '../domain/types';

interface RiskCalculatorViewProps {
  selectedSymbol: string;
  quotes: Record<string, MarketQuote>;
  accountBalance: number;
  accountCurrency: 'USD' | 'EUR' | 'GBP';
  defaultRiskPercent: number;
  prefillValues?: { entry: number; sl: number; tp: number } | null;
  onUpdateAccountSettings: (patch: {
    accountBalance?: number;
    accountCurrency?: 'USD' | 'EUR' | 'GBP';
    defaultRiskPercent?: number;
  }) => void;
}

export function RiskCalculatorView({
  selectedSymbol,
  quotes,
  accountBalance,
  accountCurrency,
  defaultRiskPercent,
  prefillValues,
  onUpdateAccountSettings,
}: RiskCalculatorViewProps) {
  const [symbol, setSymbol] = useState(selectedSymbol);
  const [balanceInput, setBalanceInput] = useState(String(accountBalance));
  const [riskInput, setRiskInput] = useState(String(defaultRiskPercent));
  const [entryInput, setEntryInput] = useState('1.0800');
  const [slInput, setSlInput] = useState('1.0760');
  const [tpInput, setTpInput] = useState('1.0900');
  const [quoteRateOverride, setQuoteRateOverride] = useState('');

  useEffect(() => {
    setSymbol(selectedSymbol);
  }, [selectedSymbol]);

  useEffect(() => {
    if (prefillValues) {
      setEntryInput(String(prefillValues.entry));
      setSlInput(String(prefillValues.sl));
      setTpInput(String(prefillValues.tp));
    }
  }, [prefillValues]);

  const inst = getInstrument(symbol);
  const liveQuote = quotes[symbol];

  const handleUseLivePrice = () => {
    if (!liveQuote?.price || !inst) return;
    const p = liveQuote.price;
    const sl = Number((p - inst.pipSize * 35).toFixed(inst.pricePrecision));
    const tp = Number((p + inst.pipSize * 85).toFixed(inst.pricePrecision));
    setEntryInput(p.toFixed(inst.pricePrecision));
    setSlInput(sl.toFixed(inst.pricePrecision));
    setTpInput(tp.toFixed(inst.pricePrecision));
  };

  const result = useMemo(() => {
    return calculatePositionRisk({
      accountBalance: Number(balanceInput) || 0,
      riskPercent: Number(riskInput) || 0,
      entryPrice: Number(entryInput) || 0,
      stopLossPrice: Number(slInput) || 0,
      takeProfitPrice: tpInput.trim() ? Number(tpInput) : undefined,
      symbol,
      accountCurrency,
      quoteToAccountRate: quoteRateOverride.trim() ? Number(quoteRateOverride) : undefined,
    });
  }, [
    balanceInput,
    riskInput,
    entryInput,
    slInput,
    tpInput,
    symbol,
    accountCurrency,
    quoteRateOverride,
  ]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Inputs Card */}
      <section className="lg:col-span-6 p-6 rounded-xl bg-[#0D1118] border border-white/[0.08] space-y-5">
        <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-[#D4AF37]" />
            <h2 className="font-display text-lg font-bold text-white">
              Position Size & Risk Calculator
            </h2>
          </div>
          {liveQuote?.price && (
            <button
              type="button"
              onClick={handleUseLivePrice}
              className="text-xs font-mono text-[#D4AF37] hover:text-[#F3E3AD] cursor-pointer"
            >
              Fill {symbol} ({liveQuote.price})
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label htmlFor="rc-symbol" className="block text-slate-400 mb-1">Instrument</label>
            <select
              id="rc-symbol"
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg bg-[#070A0F] border border-white/10 text-white font-mono"
            >
              {INSTRUMENTS.map((i) => (
                <option key={i.symbol} value={i.symbol}>
                  {i.symbol} · {i.category}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="rc-curr" className="block text-slate-400 mb-1">Account Currency</label>
            <select
              id="rc-curr"
              value={accountCurrency}
              onChange={(e) =>
                onUpdateAccountSettings({
                  accountCurrency: e.target.value as 'USD' | 'EUR' | 'GBP',
                })
              }
              className="w-full px-3 py-2.5 rounded-lg bg-[#070A0F] border border-white/10 text-white font-mono"
            >
              <option value="USD">USD ($)</option>
              <option value="EUR">EUR (€)</option>
              <option value="GBP">GBP (£)</option>
            </select>
          </div>

          <div>
            <label htmlFor="rc-balance" className="block text-slate-400 mb-1">Account Balance</label>
            <input
              id="rc-balance"
              type="number"
              min="10"
              step="100"
              value={balanceInput}
              onChange={(e) => {
                setBalanceInput(e.target.value);
                const val = Number(e.target.value);
                if (val > 0) onUpdateAccountSettings({ accountBalance: val });
              }}
              className="w-full px-3 py-2.5 rounded-lg bg-[#070A0F] border border-white/10 text-white font-mono"
            />
          </div>

          <div>
            <label htmlFor="rc-risk" className="block text-slate-400 mb-1">Risk Percentage (%)</label>
            <input
              id="rc-risk"
              type="number"
              min="0.1"
              max="10"
              step="0.25"
              value={riskInput}
              onChange={(e) => {
                setRiskInput(e.target.value);
                const val = Number(e.target.value);
                if (val > 0) onUpdateAccountSettings({ defaultRiskPercent: val });
              }}
              className="w-full px-3 py-2.5 rounded-lg bg-[#070A0F] border border-white/10 text-white font-mono"
            />
          </div>

          <div>
            <label htmlFor="rc-entry" className="block text-slate-400 mb-1">Entry Price</label>
            <input
              id="rc-entry"
              type="number"
              step="any"
              value={entryInput}
              onChange={(e) => setEntryInput(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg bg-[#070A0F] border border-white/10 text-white font-mono"
            />
          </div>

          <div>
            <label htmlFor="rc-sl" className="block text-slate-400 mb-1">Stop-Loss Price</label>
            <input
              id="rc-sl"
              type="number"
              step="any"
              value={slInput}
              onChange={(e) => setSlInput(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg bg-[#070A0F] border border-white/10 text-white font-mono"
            />
          </div>

          <div>
            <label htmlFor="rc-tp" className="block text-slate-400 mb-1">Take-Profit Price (Optional)</label>
            <input
              id="rc-tp"
              type="number"
              step="any"
              value={tpInput}
              onChange={(e) => setTpInput(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg bg-[#070A0F] border border-white/10 text-white font-mono"
            />
          </div>

          <div>
            <label htmlFor="rc-fxrate" className="block text-slate-400 mb-1">
              Quote→{accountCurrency} Rate Override
            </label>
            <input
              id="rc-fxrate"
              type="number"
              step="any"
              value={quoteRateOverride}
              onChange={(e) => setQuoteRateOverride(e.target.value)}
              placeholder="Auto-calculated"
              className="w-full px-3 py-2.5 rounded-lg bg-[#070A0F] border border-white/10 text-white font-mono"
            />
          </div>
        </div>

        {inst && (
          <div className="p-3.5 rounded-lg bg-[#080B10] border border-white/[0.06] text-xs font-mono text-slate-400 space-y-1">
            <div>
              Contract Size: <span className="text-white">{inst.contractSize.toLocaleString()}</span> units / 1.0 lot · Pip Size:{' '}
              <span className="text-white">{inst.pipSize}</span>
            </div>
            <div>
              Quote Currency: <span className="text-white">{inst.quoteCurrency}</span> · Min Lot:{' '}
              <span className="text-white">{inst.minLot}</span>
            </div>
          </div>
        )}
      </section>

      {/* Outputs Card */}
      <section className="lg:col-span-6 p-6 rounded-xl bg-[#0D1118] border border-white/[0.08] space-y-5">
        <div className="border-b border-white/[0.08] pb-3 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-white">Calculated Execution Sizing</h2>
          {result.valid && (
            <span
              className={`text-xs font-mono font-semibold ${
                result.direction === 'Buy' ? 'text-emerald-400' : 'text-red-400'
              }`}
            >
              {result.direction} Setup
            </span>
          )}
        </div>

        {!result.valid ? (
          <div className="p-4 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
            {result.error}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-[#080B10] border border-[#D4AF37]/30">
                <div className="text-xs text-slate-400">Position Size (Lots)</div>
                <div
                  data-testid="risk-output-lots"
                  className="mt-1 font-mono text-3xl font-bold text-[#F3E3AD] tabular-nums"
                >
                  {result.positionLots.toFixed(2)}
                </div>
                <div className="mt-1 text-xs font-mono text-slate-400 tabular-nums">
                  {result.positionUnits.toLocaleString()} units
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#080B10] border border-white/[0.06]">
                <div className="text-xs text-slate-400">Monetary Risk</div>
                <div
                  data-testid="risk-output-money"
                  className="mt-1 font-mono text-3xl font-bold text-red-400 tabular-nums"
                >
                  {accountCurrency} {result.monetaryRisk.toLocaleString()}
                </div>
                <div className="mt-1 text-xs font-mono text-slate-400 tabular-nums">
                  {riskInput}% of {accountBalance.toLocaleString()}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#080B10] border border-white/[0.06]">
                <div className="text-xs text-slate-400">Stop Distance</div>
                <div
                  data-testid="risk-output-pips"
                  className="mt-1 font-mono text-2xl font-bold text-white tabular-nums"
                >
                  {result.stopDistancePips} pips
                </div>
                <div className="mt-1 text-xs font-mono text-slate-400 tabular-nums">
                  ${result.pipValuePerStandardLot.toFixed(2)} / pip per 1.0 lot
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#080B10] border border-white/[0.06]">
                <div className="text-xs text-slate-400">Potential Reward & R:R</div>
                <div className="mt-1 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                  {result.potentialReward !== null
                    ? `${accountCurrency} ${result.potentialReward.toLocaleString()}`
                    : '—'}
                </div>
                <div className="mt-1 text-xs font-mono text-slate-400 tabular-nums">
                  {result.riskRewardRatio !== null ? `1 : ${result.riskRewardRatio}` : 'Set TP to compute R:R'}
                </div>
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-white/[0.03] border border-white/[0.06] text-xs font-mono text-slate-300">
              {result.formulaSummary}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
