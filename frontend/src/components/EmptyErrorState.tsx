import { AlertCircle, RefreshCw, WifiOff } from 'lucide-react';

interface StateNoticeProps {
  kind: 'loading' | 'empty' | 'error' | 'offline';
  title: string;
  detail?: string;
  onRetry?: () => void;
}

export function StateNotice({ kind, title, detail, onRetry }: StateNoticeProps) {
  const Icon = kind === 'offline' ? WifiOff : kind === 'error' ? AlertCircle : RefreshCw;
  return (
    <div className="panel-surface p-6 flex flex-col items-start gap-2.5">
      <div className="flex items-center gap-2">
        <Icon
          className={`h-4 w-4 ${
            kind === 'error' || kind === 'offline'
              ? 'text-crit'
              : kind === 'loading'
                ? 'text-accent animate-spin'
                : 'text-text-2'
          }`}
          aria-hidden="true"
        />
        <h2 className="font-display text-sm font-semibold text-text-0">{title}</h2>
      </div>
      {detail && <p className="text-xs text-text-1">{detail}</p>}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-1 rounded-sm border border-line-strong bg-bg-2 px-3 py-1.5 font-mono text-xs text-text-0 hover:border-accent"
        >
          Retry
        </button>
      )}
    </div>
  );
}
