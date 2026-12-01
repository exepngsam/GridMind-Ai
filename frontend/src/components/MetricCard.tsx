import { motion } from 'framer-motion';
import { LucideIcon } from 'lucide-react';
import { AnimatedNumber } from '@/motion/AnimatedNumber';
import { DURATIONS, EASINGS, itemVariants } from '@/motion/motionTokens';

interface MetricCardProps {
  label: string;
  value: string;
  numericValue?: number;
  formatValue?: (n: number) => string;
  progressPct?: number;
  subValue?: string;
  tone?: 'default' | 'accent' | 'ok' | 'warn' | 'crit';
  Icon?: LucideIcon;
}

const VALUE_TONE: Record<NonNullable<MetricCardProps['tone']>, string> = {
  default: 'text-text-0',
  accent: 'text-accent',
  ok: 'text-ok',
  warn: 'text-warn',
  crit: 'text-crit',
};

const BAR_TONE: Record<NonNullable<MetricCardProps['tone']>, string> = {
  default: 'bg-text-1',
  accent: 'bg-accent',
  ok: 'bg-ok',
  warn: 'bg-warn',
  crit: 'bg-crit',
};

export function MetricCard({
  label,
  value,
  numericValue,
  formatValue,
  progressPct,
  subValue,
  tone = 'default',
  Icon,
}: MetricCardProps) {
  return (
    <motion.div
      variants={itemVariants}
      whileHover={{ y: -2, borderColor: 'rgba(34, 211, 238, 0.4)' }}
      transition={{ duration: DURATIONS.fast, ease: EASINGS.standard }}
      className="instrument-panel p-3.5 flex flex-col justify-between gap-2 min-w-0"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-text-2 truncate">
          {label}
        </span>
        {Icon && <Icon className="h-3.5 w-3.5 text-text-2 shrink-0" aria-hidden="true" />}
      </div>
      <div
        className={`mono-data text-xl sm:text-2xl font-semibold tracking-tight ${VALUE_TONE[tone]}`}
      >
        {typeof numericValue === 'number' && formatValue ? (
          <AnimatedNumber value={numericValue} format={formatValue} />
        ) : (
          value
        )}
      </div>
      {typeof progressPct === 'number' && (
        <div className="h-1 w-full rounded-xs bg-bg-0 overflow-hidden">
          <motion.div
            className={`h-full w-full origin-left rounded-xs ${BAR_TONE[tone]}`}
            initial={{ scaleX: 0 }}
            animate={{ scaleX: Math.min(1, Math.max(0, progressPct / 100)) }}
            transition={{ duration: DURATIONS.slow, ease: EASINGS.emphasized }}
          />
        </div>
      )}
      {subValue && (
        <div className="mono-data text-[11px] text-text-1 truncate" title={subValue}>
          {subValue}
        </div>
      )}
    </motion.div>
  );
}
