import { Bell, Bot, Menu, Plus, Search } from 'lucide-react';
import { getActiveSessionsUtc } from '../domain/instruments';
import { NAV_ITEMS, type NavSection } from './Sidebar';

interface TopBarProps {
  activeSection: NavSection;
  selectedSymbol: string;
  onOpenMobileMenu: () => void;
  onOpenQuickSearch: () => void;
  onOpenLogTrade: () => void;
  onNavigateAlerts: () => void;
  onOpenAiAssistant: () => void;
  unreadAlertsCount: number;
}

export function TopBar({
  activeSection,
  selectedSymbol,
  onOpenMobileMenu,
  onOpenQuickSearch,
  onOpenLogTrade,
  onNavigateAlerts,
  onOpenAiAssistant,
  unreadAlertsCount,
}: TopBarProps) {
  const activeItem = NAV_ITEMS.find((i) => i.id === activeSection);
  const sessions = getActiveSessionsUtc();
  const openSessions = sessions.filter((s) => s.open).map((s) => s.name);

  return (
    <header className="h-16 shrink-0 px-3 sm:px-4 lg:px-6 bg-[#080B10]/90 backdrop-blur-md border-b border-white/[0.08] flex items-center justify-between gap-2 sm:gap-4 no-print">
      {/* Zone 1: Mobile trigger + Breadcrumb */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden p-1.5 sm:p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.06] shrink-0"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
          <span className="text-slate-500 hidden sm:inline whitespace-nowrap">FX REYAN</span>
          <span className="text-slate-600 hidden sm:inline">/</span>
          <h1 className="font-display font-semibold text-white truncate">
            {activeItem?.label ?? 'Command Centre'}
          </h1>
          <span className="text-slate-600 hidden md:inline">·</span>
          <span className="hidden md:inline text-xs font-mono text-slate-400 whitespace-nowrap">
            {openSessions.length > 0 ? `Sessions: ${openSessions.join(' / ')}` : 'FX Weekend Closed'}
          </span>
        </div>
      </div>

      {/* Zone 2: Quick Instrument Search */}
      <button
        type="button"
        onClick={onOpenQuickSearch}
        aria-label={`Switch market (${selectedSymbol})`}
        className="flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-1.5 rounded-lg bg-[#11161F] border border-white/[0.08] hover:border-[#D4AF37]/40 text-xs text-slate-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Search className="w-3.5 h-3.5 text-slate-400" />
        <span className="font-mono font-semibold text-white">{selectedSymbol}</span>
        <span className="hidden sm:inline text-slate-500">Switch Market</span>
      </button>

      {/* Zone 3: AI Desk + Primary CTA + Alerts */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onOpenAiAssistant}
          aria-label="Open personal AI assistant"
          className="inline-flex items-center gap-1.5 px-2 sm:px-3 py-2 rounded-lg bg-[#121824] hover:bg-[#192132] border border-[#D4AF37]/35 text-[#F3E3AD] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Bot className="w-3.5 h-3.5 text-[#D4AF37]" />
          <span className="hidden sm:inline">AI Assistant</span>
        </button>
        <button
          type="button"
          onClick={onNavigateAlerts}
          aria-label="Open alerts and watchlist"
          className="relative p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
        >
          <Bell className="w-4 h-4" />
          {unreadAlertsCount > 0 && (
            <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-emerald-400" />
          )}
        </button>
        <button
          type="button"
          onClick={onOpenLogTrade}
          className="inline-flex items-center gap-1.5 px-2.5 sm:px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#E1BE4C] text-[#07090D] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Log Trade</span>
          <span className="sm:hidden">Log</span>
        </button>
      </div>
    </header>
  );
}
