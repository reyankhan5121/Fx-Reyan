import { Bot, RotateCcw, Send, Sparkles, Trash2, X } from 'lucide-react';
import { Fragment, useEffect, useRef, useState } from 'react';
import type { PortfolioAnalytics } from '../domain/analytics';
import type {
  AoiAnalysisResult,
  ChartDrawing,
  MarketQuote,
  SetupWinEvaluation,
} from '../domain/types';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

interface AiAssistantDrawerProps {
  open: boolean;
  onClose: () => void;
  selectedSymbol: string;
  timeframe: string;
  quote: MarketQuote | null;
  aoiAnalysis: AoiAnalysisResult | null;
  setupEvaluation: SetupWinEvaluation | null;
  plannedTrade: {
    direction: string;
    entry: number;
    stopLoss: number;
    takeProfit: number;
  } | null;
  drawings: ChartDrawing[];
  analytics: PortfolioAnalytics;
}

const QUICK_PROMPTS = [
  'Analyze this chart & AOI bias right now',
  'Should I take this setup? What are my chances of winning?',
  'Check my drawings against Weekly & Daily AOI',
  'Give me exact entry, SL, TP & invalidation conditions',
];

function renderInlineFormatting(text: string) {
  const tokens = text.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`)/g);
  return tokens.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic text-slate-300">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1 py-0.5 rounded bg-white/[0.08] font-mono text-[11px] text-[#F3E3AD]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function FormattedAssistantReply({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 text-xs leading-relaxed text-slate-200">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) return <div key={idx} className="h-1" />;
        if (line === '---' || line === '***') {
          return <hr key={idx} className="border-white/[0.08] my-2" />;
        }
        if (line.startsWith('### ') || line.startsWith('## ')) {
          const cleanHeading = line.replace(/^#{2,4}\s+/, '');
          return (
            <div key={idx} className="pt-1.5 font-display font-semibold text-[#F3E3AD] text-xs">
              {renderInlineFormatting(cleanHeading)}
            </div>
          );
        }
        if (line.startsWith('* ') || line.startsWith('- ')) {
          const content = line.slice(2);
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#D4AF37] shrink-0" />
              <span className="flex-1">{renderInlineFormatting(content)}</span>
            </div>
          );
        }
        if (/^\d+\.\s+/.test(line)) {
          const numMatch = line.match(/^(\d+\.)\s+(.*)$/);
          if (numMatch) {
            return (
              <div key={idx} className="flex items-start gap-2 pl-1">
                <span className="font-mono text-[#D4AF37] font-semibold shrink-0">{numMatch[1]}</span>
                <span className="flex-1">{renderInlineFormatting(numMatch[2])}</span>
              </div>
            );
          }
        }
        return <p key={idx}>{renderInlineFormatting(line)}</p>;
      })}
    </div>
  );
}

export function AiAssistantDrawer({
  open,
  onClose,
  selectedSymbol,
  timeframe,
  quote,
  aoiAnalysis,
  setupEvaluation,
  plannedTrade,
  drawings,
  analytics,
}: AiAssistantDrawerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastPromptFailed, setLastPromptFailed] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open, loading]);

  if (!open) return null;

  const sendMessage = async (promptText: string, isRetry = false) => {
    const trimmed = promptText.trim();
    if (!trimmed || loading) return;

    const nextHistory = isRetry
      ? messages
      : [
          ...messages,
          {
            id: `u-${Date.now()}`,
            role: 'user' as const,
            text: trimmed,
          },
        ];

    if (!isRetry) {
      setMessages(nextHistory);
      setInput('');
    }
    setLoading(true);
    setError(null);
    setLastPromptFailed(null);

    try {
      const res = await fetch('/api/ai/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(45_000),
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({ role: m.role, text: m.text })),
          context: {
            symbol: selectedSymbol,
            timeframe,
            quote,
            aoiAnalysis,
            setupEvaluation,
            plannedTrade,
            drawings: drawings.filter((d) => d.symbol === selectedSymbol),
            analytics: {
              totalTrades: analytics.totalTrades,
              winRate: analytics.winRate,
              netR: analytics.netR,
              profitFactor: analytics.profitFactor,
              expectancyR: analytics.expectancyR,
            },
          },
        }),
      });

      const rawText = await res.text();
      let data: { reply?: string; error?: string } = {};
      try {
        data = JSON.parse(rawText) as { reply?: string; error?: string };
      } catch {
        data = { error: rawText || `Server error (HTTP ${res.status})` };
      }

      if (!res.ok || !data.reply) {
        setError(data.error ?? `Request failed with HTTP ${res.status}`);
        setLastPromptFailed(trimmed);
      } else {
        setMessages((prev) => [
          ...prev,
          { id: `a-${Date.now()}`, role: 'assistant', text: data.reply! },
        ]);
      }
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'TimeoutError'
          ? 'AI request timed out. Please retry.'
          : 'Unable to reach FX REYAN AI assistant server.';
      setError(msg);
      setLastPromptFailed(trimmed);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      data-testid="ai-assistant-drawer"
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-label="FX REYAN Personal Trading AI Assistant"
    >
      <div
        className="fixed inset-0 bg-black/75"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 w-full max-w-md bg-[#080B10] border-l border-white/10 flex flex-col h-full shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37]">
              <Bot className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-sm font-semibold text-white">FX REYAN AI Desk</h2>
              <div className="text-[11px] font-mono text-slate-400">
                {selectedSymbol} · {timeframe} · {aoiAnalysis?.classification ?? 'Evaluating'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setError(null);
                  setLastPromptFailed(null);
                }}
                aria-label="Clear AI chat history"
                className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close AI assistant"
              className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Live Context Summary Bar */}
        <div className="px-5 py-2.5 bg-[#0C1018] border-b border-white/[0.06] flex items-center justify-between gap-2 text-[11px] font-mono">
          <span className="text-slate-400">
            Bias:{' '}
            <strong
              className={
                aoiAnalysis?.bias === 'Bullish'
                  ? 'text-emerald-400'
                  : aoiAnalysis?.bias === 'Bearish'
                    ? 'text-red-400'
                    : 'text-[#D4AF37]'
              }
            >
              {aoiAnalysis?.bias ?? 'Loading'}
            </strong>
          </span>
          {setupEvaluation && setupEvaluation.winChancePercent > 0 && (
            <span className="text-slate-300 tabular-nums">
              Setup Win Chance:{' '}
              <strong
                className={
                  setupEvaluation.winChancePercent >= 60
                    ? 'text-emerald-400'
                    : setupEvaluation.winChancePercent >= 45
                      ? 'text-[#D4AF37]'
                      : 'text-red-400'
                }
              >
                {setupEvaluation.winChancePercent}%
              </strong>
            </span>
          )}
        </div>

        {/* Chat History */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.length === 0 ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#0D121B] border border-white/[0.08]">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#F3E3AD]">
                  <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>Connected to Your Live AOI Desk</span>
                </div>
                <p className="mt-2 text-xs text-slate-400 leading-relaxed">
                  Ask me about <strong className="text-slate-200">{selectedSymbol}</strong> Weekly/Daily
                  AOI structure, your chart drawings, risk-to-reward setup odds, or journal discipline.
                </p>
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-mono text-slate-500 uppercase tracking-wider">
                  Quick Prompts
                </div>
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => sendMessage(q)}
                    className="w-full text-left px-3.5 py-2.5 rounded-lg bg-[#0D1118] hover:bg-[#131924] border border-white/[0.08] hover:border-[#D4AF37]/40 text-xs text-slate-200 transition-colors cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[92%] rounded-xl px-3.5 py-2.5 ${
                    m.role === 'user'
                      ? 'bg-[#D4AF37]/15 border border-[#D4AF37]/35 text-xs text-[#F5ECD0] leading-relaxed'
                      : 'bg-[#0F141E] border border-white/[0.08]'
                  }`}
                >
                  {m.role === 'user' ? m.text : <FormattedAssistantReply text={m.text} />}
                </div>
              </div>
            ))
          )}

          {loading && (
            <div className="flex justify-start">
              <div className="px-3.5 py-2.5 rounded-xl bg-[#0F141E] border border-white/[0.08] text-xs font-mono text-slate-400 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#D4AF37] animate-pulse" />
                <span>Analyzing {selectedSymbol} AOI structure &amp; setup odds...</span>
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300 space-y-2">
              <div>{error}</div>
              {lastPromptFailed && (
                <button
                  type="button"
                  onClick={() => sendMessage(lastPromptFailed, true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-red-500/20 hover:bg-red-500/30 text-red-200 font-semibold cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Retry</span>
                </button>
              )}
            </div>
          )}

          <div ref={endRef} />
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="p-4 border-t border-white/[0.08] bg-[#06090E] flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Ask AI about ${selectedSymbol} setup...`}
            aria-label="Ask AI trading assistant"
            className="flex-1 px-3 py-2.5 rounded-lg bg-[#0D1118] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#D4AF37]"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            aria-label="Send message"
            className="p-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#E1BE4C] text-[#07090D] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </aside>
    </div>
  );
}
