import { motion } from 'framer-motion';
import { formatKw, formatPct } from '@/lib/format';
import { AnimatedNumber } from '@/motion/AnimatedNumber';
import { DURATIONS, EASINGS } from '@/motion/motionTokens';
import { LiveTelemetrySample, useGridStore } from '@/store/useGridStore';

interface TransformerGaugeProps {
  utilizationPct: number;
  currentLoadKw: number;
  safeImportKw: number;
  ratingKva: number;
  powerFactor: number;
  status: 'ok' | 'warn' | 'crit';
  gridOutage: boolean;
  simClockLabel?: string;
  simRunning?: boolean;
  liveSamples?: LiveTelemetrySample[];
}

export function TransformerGauge({
  utilizationPct,
  currentLoadKw,
  safeImportKw,
  ratingKva,
  powerFactor,
  status,
  gridOutage,
  simClockLabel,
  simRunning = true,
  liveSamples = [],
}: TransformerGaugeProps) {
  const reducedMotion = useGridStore((s) => s.reducedMotion);
  const clamped = Math.min(105, Math.max(0, utilizationPct));
  const strokeColor =
    gridOutage || status === 'crit' ? '#ef4444' : status === 'warn' ? '#f59e0b' : '#10b981';

  // 220-degree arc gauge geometry
  const radius = 78;
  const cx = 110;
  const cy = 104;
  const startAngle = 160;
  const sweepTotal = 220;
  const circumference = 2 * Math.PI * radius;
  const arcLen = (sweepTotal / 360) * circumference;
  const fillLen = (Math.min(100, clamped) / 100) * arcLen;

  // Build compact 60s sparkline from live 1 Hz samples
  const samples = liveSamples.slice(-60);
  const lastSample = samples[samples.length - 1];
  const prevSample = samples.length >= 2 ? samples[samples.length - 2] : lastSample;
  const tickDeltaKw =
    lastSample && prevSample ? lastSample.grid_import_kw - prevSample.grid_import_kw : 0;
  const peak60Kw =
    samples.length > 0 ? Math.max(...samples.map((s) => s.grid_import_kw)) : currentLoadKw;

  const sparkW = 280;
  const sparkH = 40;
  const ceiling = Math.max(10, safeImportKw || 100);
  const maxY = Math.max(ceiling * 1.05, peak60Kw * 1.08, 10);
  const minY = 0;

  let linePath = '';
  let areaPath = '';
  let lastPt = { x: sparkW - 4, y: sparkH - 6 };

  if (samples.length >= 2) {
    const pts = samples.map((s, idx) => {
      const x = (idx / (samples.length - 1)) * (sparkW - 8) + 4;
      const ratio = (s.grid_import_kw - minY) / Math.max(1, maxY - minY);
      const y = sparkH - 4 - Math.min(1, Math.max(0, ratio)) * (sparkH - 8);
      return { x, y };
    });
    linePath = pts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ');
    areaPath = `${linePath} L${pts[pts.length - 1].x.toFixed(1)},${sparkH - 2} L${pts[0].x.toFixed(1)},${sparkH - 2} Z`;
    lastPt = pts[pts.length - 1];
  } else {
    const ratio = (currentLoadKw - minY) / Math.max(1, maxY - minY);
    const y = sparkH - 4 - Math.min(1, Math.max(0, ratio)) * (sparkH - 8);
    linePath = `M4,${y.toFixed(1)} L${sparkW - 4},${y.toFixed(1)}`;
    areaPath = `${linePath} L${sparkW - 4},${sparkH - 2} L4,${sparkH - 2} Z`;
    lastPt = { x: sparkW - 4, y };
  }

  const ceilingY =
    sparkH -
    4 -
    Math.min(1, Math.max(0, (safeImportKw - minY) / Math.max(1, maxY - minY))) * (sparkH - 8);

  return (
    <div className="instrument-panel calibration-corners p-4 flex flex-col justify-between gap-2.5 h-full">
      <div className="flex items-center justify-between gap-2 border-b border-line pb-2.5">
        <div className="min-w-0">
          <div className="font-mono text-[10px] uppercase tracking-widest text-text-2">
            PRIMARY TRANSFORMER
          </div>
          <div className="font-display text-[13px] sm:text-sm font-semibold text-text-0 truncate">
            Capacity Utilization
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {simClockLabel && (
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-mono text-[10px] px-1.5 py-0.5 rounded-xs border border-line bg-bg-0/80 text-text-1">
              <motion.span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${simRunning ? 'bg-ok' : 'bg-warn'}`}
                animate={!reducedMotion && simRunning ? { opacity: [1, 0.25, 1] } : { opacity: 1 }}
                transition={{ duration: 1, repeat: Infinity, ease: 'easeInOut' }}
              />
              <span>{simRunning ? simClockLabel : 'PAUSED'}</span>
            </span>
          )}
          <span
            className={`whitespace-nowrap font-mono text-[11px] font-semibold px-2 py-0.5 rounded-xs border ${
              gridOutage || status === 'crit'
                ? 'border-crit/40 bg-crit/10 text-crit'
                : status === 'warn'
                  ? 'border-warn/40 bg-warn/10 text-warn'
                  : 'border-ok/40 bg-ok/10 text-ok'
            }`}
          >
            {gridOutage
              ? 'ISLANDED'
              : status === 'crit'
                ? 'LIMIT NEAR'
                : status === 'warn'
                  ? 'ELEVATED'
                  : 'SAFE'}
          </span>
        </div>
      </div>

      <div className="relative flex flex-col items-center justify-center py-1">
        <svg
          viewBox="0 0 220 146"
          className="w-52 h-auto"
          role="img"
          aria-label={`Transformer utilization ${utilizationPct.toFixed(1)} percent, ${currentLoadKw} kW of ${safeImportKw} kW safe limit`}
        >
          {/* Calibrated scale ticks */}
          {[0, 25, 50, 75, 100].map((tick) => {
            const ang = ((startAngle + (tick / 100) * sweepTotal) * Math.PI) / 180;
            const x1 = cx + Math.cos(ang) * (radius + 9);
            const y1 = cy + Math.sin(ang) * (radius + 9);
            const x2 = cx + Math.cos(ang) * (radius + 14);
            const y2 = cy + Math.sin(ang) * (radius + 14);
            return (
              <line
                key={tick}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={tick === 100 ? '#ef4444' : '#334155'}
                strokeWidth={tick === 100 ? 2 : 1.5}
              />
            );
          })}

          {/* Track arc */}
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke="#162033"
            strokeWidth={11}
            strokeDasharray={`${arcLen} ${circumference}`}
            strokeLinecap="round"
            transform={`rotate(${startAngle} ${cx} ${cy})`}
          />

          {/* Live animated value arc */}
          <motion.circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth={11}
            strokeLinecap="round"
            transform={`rotate(${startAngle} ${cx} ${cy})`}
            initial={{ strokeDasharray: `0 ${circumference}` }}
            animate={{ strokeDasharray: `${fillLen} ${circumference}` }}
            transition={{ duration: DURATIONS.slow, ease: EASINGS.emphasized }}
          />
        </svg>

        <div className="absolute top-[50px] text-center">
          <div className="mono-data text-3xl font-semibold tracking-tight text-text-0">
            <AnimatedNumber value={utilizationPct} format={(n) => formatPct(n, 1)} />
          </div>
          <div className="mono-data text-[11px] text-text-1 mt-0.5">
            <AnimatedNumber value={currentLoadKw} format={(n) => formatKw(n)} /> /{' '}
            {formatKw(safeImportKw, 0)}
          </div>
        </div>
      </div>

      {/* Real-time 60s transformer telemetry trace */}
      <div className="instrument-well px-2.5 py-2 space-y-1">
        <div className="flex items-center justify-between font-mono text-[10px] text-text-2">
          <span>60S LOAD TRACE</span>
          <span className="flex items-center gap-2">
            <span
              className={
                tickDeltaKw > 0.05 ? 'text-warn' : tickDeltaKw < -0.05 ? 'text-ok' : 'text-text-1'
              }
            >
              {tickDeltaKw >= 0 ? '+' : ''}
              {tickDeltaKw.toFixed(1)} kW/s
            </span>
            <span className="text-text-1">PK {formatKw(peak60Kw)}</span>
          </span>
        </div>
        <svg viewBox={`0 0 ${sparkW} ${sparkH}`} className="w-full h-10 block" aria-hidden="true">
          <defs>
            <linearGradient id="tx-spark-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
              <stop offset="100%" stopColor={strokeColor} stopOpacity="0.02" />
            </linearGradient>
          </defs>
          {!gridOutage && safeImportKw > 0 && (
            <line
              x1={4}
              y1={ceilingY}
              x2={sparkW - 4}
              y2={ceilingY}
              stroke="#ef4444"
              strokeOpacity="0.45"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
          )}
          <path d={areaPath} fill="url(#tx-spark-fill)" />
          <path
            d={linePath}
            fill="none"
            stroke={strokeColor}
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <circle cx={lastPt.x} cy={lastPt.y} r="2.8" fill={strokeColor} />
        </svg>
      </div>

      <div className="instrument-well px-3 py-2 flex items-center justify-between font-mono text-[11px] text-text-1">
        <span>
          {ratingKva} kVA · PF {powerFactor}
        </span>
        <span className="text-accent">
          Headroom{' '}
          <AnimatedNumber
            value={Math.max(0, safeImportKw - currentLoadKw)}
            format={(n) => formatKw(n)}
          />
        </span>
      </div>
    </div>
  );
}
