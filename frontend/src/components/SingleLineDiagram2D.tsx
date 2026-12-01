import { motion } from 'framer-motion';
import { DURATIONS, EASINGS } from '@/motion/motionTokens';
import { formatKw, formatPct } from '@/lib/format';
import { SiteOverview, useGridStore } from '@/store/useGridStore';

interface SingleLineDiagram2DProps {
  overview: SiteOverview;
  selectedId: string | null;
  onSelect: (id: string) => void;
  showPowerLayer?: boolean;
  showRenewablesLayer?: boolean;
  showLabels?: boolean;
}

function flowDuration(powerKw: number): number {
  const abs = Math.abs(powerKw);
  if (abs < 0.2) return 0;
  return Math.max(0.45, Math.min(2.6, 180 / Math.max(20, abs)));
}

export function SingleLineDiagram2D({
  overview,
  selectedId,
  onSelect,
  showPowerLayer = true,
  showRenewablesLayer = true,
  showLabels = true,
}: SingleLineDiagram2DProps) {
  const reducedMotion = useGridStore((s) => s.reducedMotion);
  const txColor =
    overview.transformer.status === 'crit'
      ? '#ef4444'
      : overview.transformer.status === 'warn'
        ? '#f59e0b'
        : '#10b981';

  const visibleChargers = overview.chargers.slice(0, 30);
  const gridFlowDur = flowDuration(overview.grid_outage ? 0 : overview.grid_import_kw);
  const evFlowDur = flowDuration(overview.ev_load_kw);
  const solarFlowDur = flowDuration(overview.solar_generation_kw);
  const animateFlow = !reducedMotion && overview.sim_running && showPowerLayer;

  return (
    <div className="panel-surface p-4 tech-grid space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-sm font-semibold text-text-0">
            2D Single-Line Electrical Diagram
          </h2>
          <p className="text-xs text-text-1">
            Live energy flows proportional to kW. Click any node or port to inspect.
          </p>
        </div>
        <span className="font-mono text-[11px] text-text-2">
          Showing {visibleChargers.length} of {overview.chargers.length} ports
        </span>
      </div>

      <svg
        viewBox="0 0 920 420"
        className="w-full h-auto rounded-sm border border-line bg-bg-0/90"
        role="img"
        aria-label={`Single line diagram showing ${overview.grid_import_kw} kW grid import through ${overview.transformer.rating_kva} kVA transformer`}
      >
        {/* Utility Grid Node */}
        <g
          onClick={() => onSelect('GRID')}
          className="cursor-pointer"
          tabIndex={0}
          role="button"
          aria-label="Inspect Grid Utility Connection"
        >
          <rect
            x="24"
            y="32"
            width="160"
            height="64"
            rx="4"
            fill="#0e1522"
            stroke={overview.grid_outage ? '#ef4444' : '#22d3ee'}
            strokeWidth={selectedId === 'GRID' ? 2.5 : 1.5}
          />
          <text
            x="104"
            y="56"
            textAnchor="middle"
            fill="#f1f5f9"
            fontSize="12"
            fontFamily="JetBrains Mono"
          >
            UTILITY GRID
          </text>
          <text
            x="104"
            y="78"
            textAnchor="middle"
            fill={overview.grid_outage ? '#ef4444' : '#22d3ee'}
            fontSize="12"
            fontFamily="JetBrains Mono"
          >
            {overview.grid_outage ? 'OUTAGE (0 kW)' : formatKw(overview.grid_import_kw)}
          </text>
        </g>

        {/* Feeder line Grid -> Transformer */}
        <line
          x1="184"
          y1="64"
          x2="290"
          y2="64"
          stroke={overview.grid_outage ? '#ef4444' : '#1f2b3e'}
          strokeWidth={3}
        />
        {animateFlow && gridFlowDur > 0 && (
          <motion.line
            x1="184"
            y1="64"
            x2="290"
            y2="64"
            stroke="#22d3ee"
            strokeWidth={2.5}
            strokeDasharray="8 10"
            animate={{ strokeDashoffset: [0, -36] }}
            transition={{ duration: gridFlowDur, repeat: Infinity, ease: 'linear' }}
          />
        )}

        {/* Transformer */}
        <g
          onClick={() => onSelect(overview.transformer.id)}
          className="cursor-pointer"
          tabIndex={0}
          role="button"
          aria-label="Inspect Main Transformer"
        >
          <rect
            x="290"
            y="24"
            width="230"
            height="80"
            rx="4"
            fill="#0e1522"
            stroke={txColor}
            strokeWidth={selectedId === overview.transformer.id ? 2.5 : 1.5}
          />
          <text
            x="405"
            y="48"
            textAnchor="middle"
            fill="#f1f5f9"
            fontSize="12"
            fontFamily="JetBrains Mono"
          >
            TRANSFORMER ({overview.transformer.rating_kva} kVA)
          </text>
          <text
            x="405"
            y="68"
            textAnchor="middle"
            fill={txColor}
            fontSize="13"
            fontFamily="JetBrains Mono"
          >
            {formatPct(overview.transformer_utilization_pct)} UTIL · SAFE{' '}
            {formatKw(overview.safe_import_kw, 0)}
          </text>
          <rect x="310" y="80" width="190" height="8" rx="2" fill="#141d2e" />
          <motion.rect
            x="310"
            y="80"
            width={Math.min(190, Math.max(0, (overview.transformer_utilization_pct / 100) * 190))}
            height="8"
            rx="2"
            fill={txColor}
            initial={{ width: 0 }}
            animate={{
              width: Math.min(190, Math.max(0, (overview.transformer_utilization_pct / 100) * 190)),
            }}
            transition={{ duration: DURATIONS.slow, ease: EASINGS.emphasized }}
          />
        </g>

        {/* Main Busbar */}
        <line x1="405" y1="104" x2="405" y2="144" stroke="#22d3ee" strokeWidth="2.5" />
        {animateFlow && evFlowDur > 0 && (
          <motion.line
            x1="405"
            y1="104"
            x2="405"
            y2="144"
            stroke="#10b981"
            strokeWidth="2.5"
            strokeDasharray="6 8"
            animate={{ strokeDashoffset: [0, -28] }}
            transition={{ duration: evFlowDur, repeat: Infinity, ease: 'linear' }}
          />
        )}
        <line x1="110" y1="144" x2="800" y2="144" stroke="#2e3e57" strokeWidth="3" />

        {/* Building Base Load */}
        <line x1="110" y1="144" x2="110" y2="180" stroke="#94a3b8" strokeWidth="2" />
        <g
          onClick={() => onSelect('BUILDING')}
          className="cursor-pointer"
          tabIndex={0}
          role="button"
          aria-label="Inspect Building Base Load"
        >
          <rect
            x="30"
            y="180"
            width="160"
            height="62"
            rx="4"
            fill="#0e1522"
            stroke={selectedId === 'BUILDING' ? '#22d3ee' : '#2e3e57'}
            strokeWidth="1.5"
          />
          <text
            x="110"
            y="204"
            textAnchor="middle"
            fill="#f1f5f9"
            fontSize="11"
            fontFamily="JetBrains Mono"
          >
            BUILDING BASE
          </text>
          <text
            x="110"
            y="224"
            textAnchor="middle"
            fill="#94a3b8"
            fontSize="12"
            fontFamily="JetBrains Mono"
          >
            {formatKw(overview.building_load_kw)}
          </text>
        </g>

        {/* Solar + Battery Branch */}
        {showRenewablesLayer && (
          <>
            <line x1="780" y1="144" x2="780" y2="180" stroke="#10b981" strokeWidth="2" />
            {animateFlow && solarFlowDur > 0 && (
              <motion.line
                x1="780"
                y1="180"
                x2="780"
                y2="144"
                stroke="#34d399"
                strokeWidth="2.5"
                strokeDasharray="5 7"
                animate={{ strokeDashoffset: [0, -24] }}
                transition={{ duration: solarFlowDur, repeat: Infinity, ease: 'linear' }}
              />
            )}
            <g
              onClick={() => onSelect('SOLAR')}
              className="cursor-pointer"
              tabIndex={0}
              role="button"
              aria-label="Inspect Solar Array"
            >
              <rect
                x="690"
                y="180"
                width="190"
                height="56"
                rx="4"
                fill="#0e1522"
                stroke={selectedId === 'SOLAR' ? '#22d3ee' : '#10b981'}
                strokeWidth="1.5"
              />
              <text
                x="785"
                y="202"
                textAnchor="middle"
                fill="#f1f5f9"
                fontSize="11"
                fontFamily="JetBrains Mono"
              >
                SOLAR PV ({overview.solar.capacity_kwp} kWp)
              </text>
              <text
                x="785"
                y="222"
                textAnchor="middle"
                fill="#10b981"
                fontSize="12"
                fontFamily="JetBrains Mono"
              >
                +{formatKw(overview.solar_generation_kw)}
              </text>
            </g>

            <line x1="785" y1="236" x2="785" y2="262" stroke="#10b981" strokeWidth="1.5" />
            <g
              onClick={() => onSelect('BATTERY')}
              className="cursor-pointer"
              tabIndex={0}
              role="button"
              aria-label="Inspect Battery Storage"
            >
              <rect
                x="690"
                y="262"
                width="190"
                height="62"
                rx="4"
                fill="#0e1522"
                stroke={selectedId === 'BATTERY' ? '#22d3ee' : '#10b981'}
                strokeWidth="1.5"
              />
              <text
                x="785"
                y="284"
                textAnchor="middle"
                fill="#f1f5f9"
                fontSize="11"
                fontFamily="JetBrains Mono"
              >
                BESS ({Math.round(overview.battery.current_soc * 100)}% SOC)
              </text>
              <text
                x="785"
                y="305"
                textAnchor="middle"
                fill="#22d3ee"
                fontSize="12"
                fontFamily="JetBrains Mono"
              >
                {overview.battery_power_kw >= 0 ? 'CHG ' : 'DIS '}
                {formatKw(Math.abs(overview.battery_power_kw))}
              </text>
            </g>
          </>
        )}

        {/* Distribution Panels & EV Chargers */}
        {overview.panels.slice(0, 3).map((panel, idx) => {
          const px = 240 + idx * 165;
          const pDur = flowDuration(panel.current_kw);
          return (
            <g key={panel.id}>
              <line
                x1={px + 65}
                y1="144"
                x2={px + 65}
                y2="180"
                stroke="#1f2b3e"
                strokeWidth="2.5"
              />
              {animateFlow && pDur > 0 && (
                <motion.line
                  x1={px + 65}
                  y1="144"
                  x2={px + 65}
                  y2="180"
                  stroke="#22d3ee"
                  strokeWidth="2"
                  strokeDasharray="5 7"
                  animate={{ strokeDashoffset: [0, -24] }}
                  transition={{ duration: pDur, repeat: Infinity, ease: 'linear' }}
                />
              )}
              <g
                onClick={() => onSelect(panel.id)}
                className="cursor-pointer"
                tabIndex={0}
                role="button"
                aria-label={`Inspect ${panel.name}`}
              >
                <rect
                  x={px}
                  y="180"
                  width="130"
                  height="52"
                  rx="4"
                  fill="#0e1522"
                  stroke={selectedId === panel.id ? '#22d3ee' : '#2e3e57'}
                  strokeWidth="1.5"
                />
                <text
                  x={px + 65}
                  y="201"
                  textAnchor="middle"
                  fill="#f1f5f9"
                  fontSize="10"
                  fontFamily="JetBrains Mono"
                >
                  {panel.name}
                </text>
                <text
                  x={px + 65}
                  y="219"
                  textAnchor="middle"
                  fill="#22d3ee"
                  fontSize="11"
                  fontFamily="JetBrains Mono"
                >
                  {formatKw(panel.current_kw)}
                </text>
              </g>
            </g>
          );
        })}

        {/* Charger Array Grid */}
        <text x="30" y="284" fill="#94a3b8" fontSize="11" fontFamily="JetBrains Mono">
          EV CHARGER PORTS (ACTIVE {overview.active_sessions} / {overview.chargers.length})
        </text>
        {visibleChargers.map((ch, idx) => {
          const col = idx % 10;
          const row = Math.floor(idx / 10);
          const cx = 30 + col * 62;
          const cy = 298 + row * 34;
          const stroke =
            ch.status === 'faulted' || ch.status === 'offline'
              ? '#ef4444'
              : ch.status === 'charging'
                ? '#10b981'
                : '#2e3e57';
          return (
            <g
              key={ch.id}
              onClick={() => onSelect(ch.id)}
              className="cursor-pointer"
              tabIndex={0}
              role="button"
              aria-label={`Charger ${ch.label} ${ch.status} ${ch.current_power_kw} kW`}
            >
              <rect
                x={cx}
                y={cy}
                width="54"
                height="26"
                rx="3"
                fill={selectedId === ch.id ? '#141d2e' : '#0e1522'}
                stroke={selectedId === ch.id ? '#22d3ee' : stroke}
                strokeWidth={selectedId === ch.id ? 2 : 1.2}
              />
              {ch.status === 'charging' && !reducedMotion && (
                <motion.circle
                  cx={cx + 6}
                  cy={cy + 6}
                  r={2.2}
                  fill="#10b981"
                  animate={{ opacity: [1, 0.3, 1] }}
                  transition={{ duration: 1.4, repeat: Infinity }}
                />
              )}
              {showLabels && (
                <text
                  x={cx + 27}
                  y={cy + 16}
                  textAnchor="middle"
                  fill={
                    ch.status === 'faulted'
                      ? '#ef4444'
                      : ch.status === 'charging'
                        ? '#10b981'
                        : '#94a3b8'
                  }
                  fontSize="9.5"
                  fontFamily="JetBrains Mono"
                >
                  {ch.status === 'faulted'
                    ? 'FLT'
                    : ch.current_power_kw > 0.05
                      ? `${ch.current_power_kw.toFixed(1)}`
                      : ch.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
