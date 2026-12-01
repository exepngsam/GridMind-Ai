import { AlertTriangle, CheckCircle2, OctagonAlert, ZapOff } from 'lucide-react';

export type BadgeTone = 'ok' | 'warn' | 'crit' | 'accent' | 'neutral';

interface StatusBadgeProps {
  tone: BadgeTone;
  label: string;
  className?: string;
}

const TONE_MAP: Record<
  BadgeTone,
  { border: string; bg: string; text: string; Icon: typeof CheckCircle2 }
> = {
  ok: {
    border: 'border-ok/40',
    bg: 'bg-ok/10',
    text: 'text-ok',
    Icon: CheckCircle2,
  },
  warn: {
    border: 'border-warn/40',
    bg: 'bg-warn/10',
    text: 'text-warn',
    Icon: AlertTriangle,
  },
  crit: {
    border: 'border-crit/40',
    bg: 'bg-crit/10',
    text: 'text-crit',
    Icon: OctagonAlert,
  },
  accent: {
    border: 'border-accent/40',
    bg: 'bg-accent/10',
    text: 'text-accent',
    Icon: CheckCircle2,
  },
  neutral: {
    border: 'border-line-strong',
    bg: 'bg-bg-2',
    text: 'text-text-1',
    Icon: ZapOff,
  },
};

export function StatusBadge({ tone, label, className = '' }: StatusBadgeProps) {
  const { border, bg, text, Icon } = TONE_MAP[tone];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wider ${border} ${bg} ${text} ${className}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
