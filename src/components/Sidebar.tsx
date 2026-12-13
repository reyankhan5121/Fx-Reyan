import {
  BarChart3,
  BookOpen,
  CandlestickChart,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  FlaskConical,
  LayoutDashboard,
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';

export type NavSection =
  | 'command'
  | 'markets'
  | 'scanner'
  | 'journal'
  | 'analytics'
  | 'backtest';

export const NAV_ITEMS: { id: NavSection; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'command', label: 'Command Centre', icon: LayoutDashboard },
  { id: 'scanner', label: 'AOI Scanner', icon: Crosshair },
  { id: 'journal', label: 'Trade Journal', icon: BookOpen },
  { id: 'analytics', label: 'Analytics & Reports', icon: BarChart3 },
  { id: 'backtest', label: 'Backtesting Lab', icon: FlaskConical },
  { id: 'markets', label: 'Chart Analysis', icon: CandlestickChart },
];

interface SidebarProps {
  activeSection: NavSection;
  onSelect: (section: NavSection) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  unreadAlertsCount: number;
}

export function Sidebar({
  activeSection,
  onSelect,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  unreadAlertsCount,
}: SidebarProps) {
  const renderNavList = (isMobile: boolean) => (
    <nav aria-label="Primary Terminal Navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = activeSection === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              onSelect(item.id);
              if (isMobile) onCloseMobile();
            }}
            aria-current={active ? 'page' : undefined}
            title={collapsed && !isMobile ? item.label : undefined}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              active
                ? 'bg-[#D4AF37]/12 text-[#F3E3AD] border border-[#D4AF37]/30'
                : 'text-slate-400 hover:text-white hover:bg-white/[0.04] border border-transparent'
            }`}
          >
            <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#D4AF37]' : 'text-slate-400'}`} />
            {(!collapsed || isMobile) && (
              <span className="truncate flex-1 text-left">{item.label}</span>
            )}
            {item.id === 'markets' && unreadAlertsCount > 0 && (!collapsed || isMobile) && (
              <span className="text-xs font-mono text-emerald-400 tabular-nums">
                {unreadAlertsCount}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  return (
    <>
      {/* Desktop collapsible sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 bg-[#080B10] border-r border-white/[0.08] transition-[width] duration-200 ${
          collapsed ? 'w-[72px]' : 'w-[244px]'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-white/[0.08]">
          <BrandLogo compact={collapsed} />
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>
        {renderNavList(false)}
        {!collapsed && (
          <div className="px-4 py-3 border-t border-white/[0.08] text-[11px] text-slate-500">
            AOI Swing Strategy Terminal
          </div>
        )}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] bg-[#080B10] border-r border-white/10 flex flex-col h-full z-10">
            <div className="h-16 px-4 flex items-center justify-between border-b border-white/[0.08]">
              <BrandLogo />
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="p-2 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.06]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderNavList(true)}
          </aside>
        </div>
      )}
    </>
  );
}
