import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Activity, ArrowUpRight } from 'lucide-react';
import { formatKw } from '@/lib/format';
import { AnimatedNumber } from '@/motion/AnimatedNumber';
import { SiteOverview, useGridStore, WsStatus } from '@/store/useGridStore';

interface RealTimeMonitorStripProps {
  overview: SiteOverview;
  wsStatus: WsStatus;
}

export function RealTimeMonitorStrip({ overview, wsStatus }: RealTimeMonitorStripProps) {
  const reducedMotion = useGridStore((s) => s.reducedMotion);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const samples = overview.live_samples.slice(-60);
  const latest = samples[samples.length - 1];
  const prev = samples.length >= 2 ? samples[samples.length - 2] : latest;

  const gridDelta = latest && prev ? latest.grid_import_kw - prev.grid_import_kw : 0;
  const evDelta = latest && prev ? latest.ev_load_kw - prev.ev_load_kw : 0;
  const bldgDelta = latest && prev ? latest.building_load_kw - prev.building_load_kw : 0;
  const solarDelta = latest && prev ? latest.solar_generation_kw - prev.solar_generation_kw : 0;

  // Lightweight SVG chart geometry (zero external charting overhead at 1 Hz)
  const w = 640;
  const h = 156;
  const padL = 38;
  const padR = 10;
  const padT = 12;
  const padB = 22;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const peakSample = samples.reduce(
    (m, s) =>
      Math.max(m, s.grid_import_kw, s.building_load_kw, s.ev_load_kw, s.solar_generation_kw),
    0
  );
  const safeKw = overview.grid_outage ? 0 : overview.safe_import_kw;
  const maxVal = Math.max(20, safeKw * 1.08, peakSample * 1.15);

  const xFor = (idx: number) =>
    samples.length <= 1 ? padL + plotW : padL + (idx / (samples.length - 1)) * plotW;
  const yFor = (val: number) =>
    padT + plotH - Math.min(1, Math.max(0, val / Math.max(1, maxVal))) * plotH;

  const buildPath = (pick: (s: (typeof samples)[number]) => number) => {
    if (samples.length === 0) return '';
    if (samples.length === 1) {
      const y = yFor(pick(samples[0])).toFixed(1);
      return `M${padL},${y} L${(padL + plotW).toFixed(1)},${y}`;
    }
    return samples
      .map(
        (s, idx) => `${idx === 0 ? 'M' : 'L'}${xFor(idx).toFixed(1)},${yFor(pick(s)).toFixed(1)}`
      )
      .join(' ');
  };

  const gridPath = buildPath((s) => s.grid_import_kw);
  const evPath = buildPath((s) => s.ev_load_kw);
  const bldgPath = buildPath((s) => s.building_load_kw);
  const solarPath = buildPath((s) => s.solar_generation_kw);
  const ceilingY = yFor(safeKw);

  const inspectedIdx =
    hoverIdx !== null && samples.length > 0
      ? Math.min(samples.length - 1, Math.max(0, hoverIdx))
      : null;
  const inspected = inspectedIdx !== null ? samples[inspectedIdx] : null;
  const displaySample = inspected ?? latest;

  const earliestLabel = samples[0]?.timestamp_label ?? overview.sim_clock_label;
  const midLabel =
    samples[Math.floor(samples.length / 2)]?.timestamp_label ?? overview.sim_clock_label;
  const latestLabel = latest?.timestamp_label ?? overview.sim_clock_label;

  function formatDelta(d: number): string {
    const sign = d >= 0 ? '+' : '';
    return `${sign}${d.toFixed(1)} kW`;
  }

  return (
    <section
      aria-label="Real-Time Telemetry Stream"
      className="instrument-panel calibration-corners p-4 space-y-3"
    >
      {/* Header strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
        <div className="flex items-center gap-2.5">
          <motion.span
            aria-hidden="true"
            className={`h-2 w-2 rounded-full ${
              wsStatus === 'connected' && overview.sim_running
                ? 'bg-ok'
                : wsStatus === 'offline'
                  ? 'bg-crit'
                  : 'bg-warn'
            }`}
            animate={
              !reducedMotion && wsStatus === 'connected' && overview.sim_running
                ? { opacity: [1, 0.25, 1], scale: [1, 1.25, 1] }
                : { opacity: 1 }
            }
            transition={{ duration: 1, repeat: Infinity, ease: 'easeInOut' }}
          />
          <div>
            <div className="font-mono text-[10px] uppercase tracking-widest text-text-2">
              REAL-TIME MONITORING · 1 HZ METER BUS
            </div>
            <h2 className="font-display text-sm font-semibold text-text-0 flex items-center gap-2">
              <Activity className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              <span>Live Rolling Telemetry Stream ({samples.length}s window)</span>
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
          <span className="instrument-well px-2.5 py-1 text-text-1">
            CLOCK <span className="text-text-0 font-semibold">{overview.sim_clock_label}</span>
          </span>
          <span className="instrument-well px-2.5 py-1 text-text-1">
            BUFFER <span className="text-accent font-semibold">{samples.length}/60</span>
          </span>
          <Link
            to="/live"
            className="inline-flex items-center gap-1 rounded-xs border border-accent/40 bg-accent/10 px-2.5 py-1 text-accent hover:bg-accent/20 transition-colors"
          >
            <span>Full Monitor & Ports</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Main telemetry waveform + live channel table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-8 instrument-well p-3 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 font-mono text-[10px]">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 text-accent">
                <span className="h-1.5 w-3 rounded-xs bg-accent" /> Grid Import
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#38bdf8]">
                <span className="h-1.5 w-3 rounded-xs bg-[#38bdf8]" /> EV Load
              </span>
              <span className="inline-flex items-center gap-1.5 text-text-1">
                <span className="h-1.5 w-3 rounded-xs bg-text-1" /> Building
              </span>
              <span className="inline-flex items-center gap-1.5 text-ok">
                <span className="h-1.5 w-3 rounded-xs bg-ok" /> Solar PV
              </span>
            </div>
            <span className="text-text-2">
              {inspected ? `SAMPLE @ ${inspected.timestamp_label}` : `LIVE @ ${latestLabel}`}
            </span>
          </div>

          <svg
            viewBox={`0 0 ${w} ${h}`}
            className="w-full h-40 select-none block"
            onMouseMove={(e) => {
              if (samples.length < 2) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const relX = ((e.clientX - rect.left) / rect.width) * w;
              const t = Math.min(1, Math.max(0, (relX - padL) / plotW));
              setHoverIdx(Math.round(t * (samples.length - 1)));
            }}
            onMouseLeave={() => setHoverIdx(null)}
            role="img"
            aria-label={`Live 1 Hz telemetry stream at ${latestLabel}: grid import ${overview.grid_import_kw} kilowatts`}
          >
            {/* Horizontal grid & scale labels */}
            {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
              const y = padT + plotH * (1 - frac);
              const labelKw = Math.round(maxVal * frac);
              return (
                <g key={frac}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={w - padR}
                    y2={y}
                    stroke="#1e293b"
                    strokeDasharray="2 3"
                    strokeWidth="1"
                  />
                  <text
                    x={padL - 5}
                    y={y + 3}
                    textAnchor="end"
                    fill="#64748b"
                    fontSize="9"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {labelKw}
                  </text>
                </g>
              );
            })}

            {/* Safe limit ceiling */}
            {!overview.grid_outage && safeKw > 0 && (
              <g>
                <line
                  x1={padL}
                  y1={ceilingY}
                  x2={w - padR}
                  y2={ceilingY}
                  stroke="#ef4444"
                  strokeOpacity="0.65"
                  strokeDasharray="4 4"
                  strokeWidth="1.2"
                />
                <text
                  x={w - padR - 2}
                  y={Math.max(10, ceilingY - 4)}
                  textAnchor="end"
                  fill="#ef4444"
                  fontSize="9"
                  fontFamily="JetBrains Mono, monospace"
                >
                  SAFE {Math.round(safeKw)} kW
                </text>
              </g>
            )}

            {/* Waveforms */}
            {bldgPath && (
              <path
                d={bldgPath}
                fill="none"
                stroke="#94a3b8"
                strokeWidth="1.4"
                strokeOpacity="0.75"
              />
            )}
            {solarPath && (
              <path
                d={solarPath}
                fill="none"
                stroke="#10b981"
                strokeWidth="1.5"
                strokeOpacity="0.85"
              />
            )}
            {evPath && <path d={evPath} fill="none" stroke="#38bdf8" strokeWidth="1.7" />}
            {gridPath && <path d={gridPath} fill="none" stroke="#22d3ee" strokeWidth="2.2" />}

            {/* Right-edge active sample marker or hover crosshair */}
            {samples.length >= 1 && (
              <g>
                {inspectedIdx !== null ? (
                  <>
                    <line
                      x1={xFor(inspectedIdx)}
                      y1={padT}
                      x2={xFor(inspectedIdx)}
                      y2={padT + plotH}
                      stroke="#94a3b8"
                      strokeDasharray="2 2"
                      strokeWidth="1"
                    />
                    <circle
                      cx={xFor(inspectedIdx)}
                      cy={yFor(samples[inspectedIdx].grid_import_kw)}
                      r="3.5"
                      fill="#22d3ee"
                    />
                  </>
                ) : (
                  <circle
                    cx={xFor(samples.length - 1)}
                    cy={yFor(samples[samples.length - 1].grid_import_kw)}
                    r="3.5"
                    fill="#22d3ee"
                  />
                )}
              </g>
            )}

            {/* Time axis markers */}
            <text
              x={padL}
              y={h - 5}
              fill="#64748b"
              fontSize="9"
              fontFamily="JetBrains Mono, monospace"
            >
              {earliestLabel}
            </text>
            <text
              x={padL + plotW / 2}
              y={h - 5}
              textAnchor="middle"
              fill="#64748b"
              fontSize="9"
              fontFamily="JetBrains Mono, monospace"
            >
              {midLabel}
            </text>
            <text
              x={w - padR}
              y={h - 5}
              textAnchor="end"
              fill="#22d3ee"
              fontSize="9"
              fontFamily="JetBrains Mono, monospace"
            >
              NOW · {latestLabel}
            </text>
          </svg>
        </div>

        {/* Live 4-channel sub-meter panel */}
        <div className="lg:col-span-4 grid grid-cols-2 lg:grid-cols-1 gap-2">
          <div className="instrument-well px-3 py-2 flex items-center justify-between">
            <div>
              <div className="font-mono text-[10px] text-text-2">CH1 · GRID IMPORT</div>
              <div className="mono-data text-base font-semibold text-accent">
                <AnimatedNumber
                  value={displaySample?.grid_import_kw ?? overview.grid_import_kw}
                  format={(n) => formatKw(n)}
                />
              </div>
            </div>
            <span className="font-mono text-[10px] text-text-1">{formatDelta(gridDelta)}</span>
          </div>

          <div className="instrument-well px-3 py-2 flex items-center justify-between">
            <div>
              <div className="font-mono text-[10px] text-text-2">CH2 · EV CHARGERS</div>
              <div className="mono-data text-base font-semibold text-[#38bdf8]">
                <AnimatedNumber
                  value={displaySample?.ev_load_kw ?? overview.ev_load_kw}
                  format={(n) => formatKw(n)}
                />
              </div>
            </div>
            <span className="font-mono text-[10px] text-text-1">{formatDelta(evDelta)}</span>
          </div>

          <div className="instrument-well px-3 py-2 flex items-center justify-between">
            <div>
              <div className="font-mono text-[10px] text-text-2">CH3 · BUILDING BASE</div>
              <div className="mono-data text-base font-semibold text-text-0">
                <AnimatedNumber
                  value={displaySample?.building_load_kw ?? overview.building_load_kw}
                  format={(n) => formatKw(n)}
                />
              </div>
            </div>
            <span className="font-mono text-[10px] text-text-1">{formatDelta(bldgDelta)}</span>
          </div>

          <div className="instrument-well px-3 py-2 flex items-center justify-between">
            <div>
              <div className="font-mono text-[10px] text-text-2">CH4 · SOLAR PV</div>
              <div className="mono-data text-base font-semibold text-ok">
                <AnimatedNumber
                  value={displaySample?.solar_generation_kw ?? overview.solar_generation_kw}
                  format={(n) => formatKw(n)}
                />
              </div>
            </div>
            <span className="font-mono text-[10px] text-text-1">{formatDelta(solarDelta)}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
