import { Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { INSTRUMENTS } from '../domain/instruments';
import type { MarketQuote } from '../domain/types';

interface QuickMarketModalProps {
  open: boolean;
  onClose: () => void;
  selectedSymbol: string;
  quotes: Record<string, MarketQuote>;
  onSelectSymbol: (symbol: string) => void;
}

export function QuickMarketModal({
  open,
  onClose,
  selectedSymbol,
  quotes,
  onSelectSymbol,
}: QuickMarketModalProps) {
  const [query, setQuery] = useState('');

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return INSTRUMENTS;
    return INSTRUMENTS.filter(
      (i) =>
        i.symbol.toLowerCase().includes(q) ||
        i.name.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q),
    );
  }, [query]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-start justify-center pt-16 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Switch Market Instrument"
        className="w-full max-w-xl rounded-xl bg-[#0D1118] border border-white/15 overflow-hidden shadow-2xl"
      >
        <div className="p-3.5 border-b border-white/[0.08] flex items-center gap-3">
          <Search className="w-4 h-4 text-[#D4AF37] shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Forex, XAUUSD, Indices, BTCUSD, USOIL..."
            className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close market switcher"
            className="p-1 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto divide-y divide-white/[0.05]">
          {matches.map((inst) => {
            const q = quotes[inst.symbol];
            const active = inst.symbol === selectedSymbol;
            return (
              <button
                key={inst.symbol}
                type="button"
                onClick={() => {
                  onSelectSymbol(inst.symbol);
                  onClose();
                }}
                className={`w-full px-4 py-3 flex items-center justify-between text-left transition-colors cursor-pointer ${
                  active ? 'bg-[#D4AF37]/12' : 'hover:bg-white/[0.04]'
                }`}
              >
                <div>
                  <div className="font-mono text-xs font-semibold text-white">
                    {inst.symbol}{' '}
                    <span className="text-[11px] font-normal text-slate-400">· {inst.category}</span>
                  </div>
                  <div className="text-[11px] text-slate-500">{inst.name}</div>
                </div>
                <div className="text-right font-mono text-xs text-slate-200 tabular-nums">
                  {q?.price !== null && q?.price !== undefined
                    ? q.price.toFixed(inst.pricePrecision)
                    : '—'}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
