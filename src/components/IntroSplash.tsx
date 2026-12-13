import { ArrowRight } from 'lucide-react';
import { useEffect } from 'react';
import { BrandLogo } from './BrandLogo';

interface IntroSplashProps {
  onEnter: () => void;
}

export function IntroSplash({ onEnter }: IntroSplashProps) {
  useEffect(() => {
    const timer = setTimeout(() => {
      onEnter();
    }, 2400);
    return () => clearTimeout(timer);
  }, [onEnter]);

  return (
    <div
      data-testid="fx-reyan-intro-splash"
      className="fixed inset-0 z-[100] bg-[#05080E] flex flex-col items-center justify-center px-6 overflow-hidden select-none"
      style={{
        backgroundImage:
          'radial-gradient(circle at 50% 42%, rgba(212, 175, 55, 0.14), transparent 55%), linear-gradient(to right, rgba(255,255,255,0.025) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.025) 1px, transparent 1px)',
        backgroundSize: '100% 100%, 48px 48px, 48px 48px',
      }}
    >
      {/* Institutional HUD Corner Brackets */}
      <span
        aria-hidden="true"
        className="pointer-events-none fixed top-6 left-6 w-6 h-6 border-t-2 border-l-2 border-[#D4AF37]/50"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none fixed top-6 right-6 w-6 h-6 border-t-2 border-r-2 border-[#D4AF37]/50"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none fixed bottom-6 left-6 w-6 h-6 border-b-2 border-l-2 border-[#D4AF37]/50"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none fixed bottom-6 right-6 w-6 h-6 border-b-2 border-r-2 border-[#D4AF37]/50"
      />

      <div className="relative flex flex-col items-center text-center max-w-xl animate-[fadeIn_0.5s_ease-out]">
        <div className="mb-6">
          <BrandLogo compact size="lg" />
        </div>

        <h1 className="font-display text-4xl sm:text-6xl font-bold tracking-[0.22em] text-white leading-none">
          FX <span className="text-[#D4AF37]">REYAN</span>
        </h1>

        <p className="mt-4 text-sm sm:text-base font-mono tracking-[0.18em] uppercase text-slate-300">
          Trade With Precision.
        </p>

        <div className="mt-8 w-56 h-[2px] bg-white/10 overflow-hidden rounded-full">
          <div className="h-full bg-gradient-to-r from-[#D4AF37] via-emerald-400 to-[#D4AF37] animate-[pulse_1.4s_ease-in-out_infinite] w-full" />
        </div>

        <p className="mt-4 text-xs font-mono text-slate-500">
          Initializing Multi-Timeframe AOI &amp; Market Data Command Centre...
        </p>

        <button
          type="button"
          onClick={onEnter}
          className="mt-8 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#E1BE4C] text-[#07090D] text-xs font-semibold tracking-wide transition-colors cursor-pointer"
        >
          <span>Enter Terminal</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
