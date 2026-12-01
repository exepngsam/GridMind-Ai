import { motion } from 'framer-motion';
import { formatKw } from '@/lib/format';
import { DURATIONS, EASINGS } from '@/motion/motionTokens';

interface PowerBalanceStripProps {
  buildingKw: number;
  evKw: number;
  solarKw: number;
  batteryKw: number;
  gridImportKw: number;
  safeLimitKw: number;
}

export function PowerBalanceStrip({
  buildingKw,
  evKw,
  solarKw,
  batteryKw,
  gridImportKw,
  safeLimitKw,
}: PowerBalanceStripProps) {
  const denom = Math.max(1, safeLimitKw, buildingKw + evKw);
  const bShare = Math.min(1, buildingKw / denom);
  const evShare = Math.min(1 - bShare, evKw / denom);
  const netShare = Math.min(1, Math.max(0, gridImportKw / Math.max(1, safeLimitKw)));

  return (
    <div className="instrument-panel p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-mono text-[10px] uppercase tracking-widest text-text-2">
            REAL-TIME ENERGY EQUATION
          </div>
          <div className="font-display text-sm font-semibold text-text-0">
            Demand Stack vs. Safe Transformer Ceiling
          </div>
        </div>
        <div className="mono-data text-xs text-text-1">
          Net Import <span className="text-accent font-semibold">{formatKw(gridImportKw)}</span> /{' '}
          {formatKw(safeLimitKw, 0)}
        </div>
      </div>

      {/* Demand composition bar (GPU scaleX only) */}
      <div className="instrument-well p-2.5 space-y-2">
        <div className="flex justify-between font-mono text-[10px] text-text-2">
          <span>GROSS DEMAND: {formatKw(buildingKw + evKw)}</span>
          <span>RENEWABLE + BESS OFFSET: -{formatKw(solarKw + Math.max(0, -batteryKw))}</span>
        </div>
        <div className="h-3 w-full rounded-xs bg-bg-0 overflow-hidden flex">
          <motion.div
            className="h-full bg-text-1/60 origin-left"
            style={{ width: '100%' }}
            animate={{ scaleX: bShare }}
            transition={{ duration: DURATIONS.base, ease: EASINGS.emphasized }}
          />
        </div>
        <div className="h-2.5 w-full rounded-xs bg-bg-0 overflow-hidden relative">
          <motion.div
            className="h-full bg-accent origin-left"
            initial={{ scaleX: 0 }}
            animate={{ scaleX: netShare }}
            transition={{ duration: DURATIONS.base, ease: EASINGS.emphasized }}
          />
          <motion.div
            className="absolute inset-y-0 left-0 bg-ok/70 origin-left pointer-events-none"
            style={{ width: '100%' }}
            animate={{ scaleX: evShare * 0.6 }}
            transition={{ duration: DURATIONS.base, ease: EASINGS.emphasized }}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px]">
        <div className="instrument-well px-2.5 py-1.5 flex justify-between">
          <span className="text-text-2">BLDG</span>
          <span className="text-text-0">{formatKw(buildingKw)}</span>
        </div>
        <div className="instrument-well px-2.5 py-1.5 flex justify-between">
          <span className="text-text-2">EV</span>
          <span className="text-accent">{formatKw(evKw)}</span>
        </div>
        <div className="instrument-well px-2.5 py-1.5 flex justify-between">
          <span className="text-text-2">SOLAR</span>
          <span className="text-ok">-{formatKw(solarKw)}</span>
        </div>
        <div className="instrument-well px-2.5 py-1.5 flex justify-between">
          <span className="text-text-2">BESS</span>
          <span className="text-text-0">
            {batteryKw >= 0 ? '+' : ''}
            {formatKw(batteryKw)}
          </span>
        </div>
      </div>
    </div>
  );
}
