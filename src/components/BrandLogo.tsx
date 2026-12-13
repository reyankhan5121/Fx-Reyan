interface BrandLogoProps {
  compact?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export function BrandLogo({ compact = false, size = 'md' }: BrandLogoProps) {
  const iconSize = size === 'lg' ? 68 : size === 'sm' ? 30 : 36;

  return (
    <div className="flex items-center gap-3 min-w-0 select-none">
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0 drop-shadow-[0_0_12px_rgba(212,175,55,0.22)]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="fxrGoldLuxury" x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FAF0CA" />
            <stop offset="45%" stopColor="#D4AF37" />
            <stop offset="100%" stopColor="#8C6B18" />
          </linearGradient>
          <linearGradient id="fxrEmeraldPulse" x1="14" y1="48" x2="50" y2="20" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#10B981" />
            <stop offset="100%" stopColor="#6EE7B7" />
          </linearGradient>
          <radialGradient id="fxrObsidianCore" cx="50%" cy="35%" r="65%">
            <stop offset="0%" stopColor="#172030" />
            <stop offset="100%" stopColor="#070A10" />
          </radialGradient>
        </defs>

        {/* Outer sculpted octagonal obsidian medallion */}
        <path
          d="M20 4H44L60 20V44L44 60H20L4 44V20L20 4Z"
          fill="url(#fxrObsidianCore)"
          stroke="url(#fxrGoldLuxury)"
          strokeWidth="1.75"
        />

        {/* Delicate inner hairline ring */}
        <path
          d="M21.5 8.5H42.5L55.5 21.5V42.5L42.5 55.5H21.5L8.5 42.5V21.5L21.5 8.5Z"
          stroke="url(#fxrGoldLuxury)"
          strokeOpacity="0.22"
          strokeWidth="1"
        />

        {/* Ascending institutional precision vector (emerald harmonic pulse) */}
        <path
          d="M15 43L25.5 32.5L32.5 37.5L48.5 20.5"
          stroke="url(#fxrEmeraldPulse)"
          strokeWidth="2.25"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Geometric precision apex diamond at breakout point */}
        <path d="M48.5 16.5L52 20.5L48.5 24.5L45 20.5L48.5 16.5Z" fill="#FAF0CA" />

        {/* Architectural R-crest pillar & sweeping wing */}
        <path
          d="M20 46V21H31.5C35.2 21 37.6 23.1 37.6 26.2C37.6 29.1 35.6 31.1 32.4 31.6L38.2 46H33.3L28.2 32.5H24.2V46H20ZM24.2 28.9H30.6C32.4 28.9 33.4 28 33.4 26.5C33.4 25 32.4 24.2 30.6 24.2H24.2V28.9Z"
          fill="url(#fxrGoldLuxury)"
        />

        {/* Subtle golden baseline equilibrium bar */}
        <line x1="16" y1="50" x2="48" y2="50" stroke="url(#fxrGoldLuxury)" strokeOpacity="0.45" strokeWidth="1.25" strokeLinecap="round" />
      </svg>

      {!compact && (
        <div className="min-w-0">
          <div className="font-display text-base font-bold tracking-[0.16em] text-white whitespace-nowrap leading-none">
            FX <span className="text-[#D4AF37]">REYAN</span>
          </div>
          <div className="text-[10px] font-mono text-slate-400 tracking-[0.14em] uppercase whitespace-nowrap mt-1.5 leading-none">
            Trade With Precision
          </div>
        </div>
      )}
    </div>
  );
}
