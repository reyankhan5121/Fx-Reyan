import type { FeedStatus } from '../domain/types';

interface FeedStatusTextProps {
  status: FeedStatus;
  provider?: string;
  delayNote?: string;
  error?: string;
}

export function FeedStatusText({ status, provider, delayNote, error }: FeedStatusTextProps) {
  if (status === 'live') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-mono text-emerald-400 whitespace-nowrap">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
        <span>LIVE</span>
        {provider && <span className="text-slate-500">· {provider}</span>}
      </span>
    );
  }
  if (status === 'delayed') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[#D4AF37] whitespace-nowrap">
        <span className="h-1.5 w-1.5 rounded-full bg-[#D4AF37]" aria-hidden="true" />
        <span>DELAYED</span>
        {delayNote ? (
          <span className="text-slate-400 truncate max-w-[240px]">· {delayNote}</span>
        ) : provider ? (
          <span className="text-slate-400">· {provider}</span>
        ) : null}
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1.5 text-xs font-mono text-red-400 whitespace-nowrap"
      title={error ?? 'Market data feed unavailable'}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-red-400" aria-hidden="true" />
      <span>UNAVAILABLE</span>
      {error && <span className="text-slate-400 truncate max-w-[220px]">· {error}</span>}
    </span>
  );
}
