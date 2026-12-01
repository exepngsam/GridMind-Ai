import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, BatteryCharging, Check, ShieldAlert, Sun, Wrench, Zap } from 'lucide-react';
import { api } from '@/api/client';
import { StateNotice } from '@/components/EmptyErrorState';
import { MetricCard } from '@/components/MetricCard';
import { StatusBadge } from '@/components/StatusBadge';
import { formatIntervalTime, formatKw } from '@/lib/format';
import { MotionPage } from '@/motion/MotionPage';
import { DURATIONS, EASINGS, itemVariants } from '@/motion/motionTokens';
import { ChargerStatus, useGridStore } from '@/store/useGridStore';

export function LiveMonitoringPage() {
  const overview = useGridStore((s) => s.overview);
  const schedule = useGridStore((s) => s.schedule);
  const role = useGridStore((s) => s.role);
  const setOverview = useGridStore((s) => s.setOverview);
  const setSchedule = useGridStore((s) => s.setSchedule);
  const reducedMotion = useGridStore((s) => s.reducedMotion);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const scheduleChartData = useMemo(
    () =>
      (schedule?.intervals ?? []).map((iv) => ({
        time: iv.timestamp_label,
        building: iv.building_load_kw,
        ev: iv.ev_charging_kw,
        solar: iv.solar_generation_kw,
        gridImport: iv.grid_import_kw,
        safeLimit: iv.safe_import_kw,
      })),
    [schedule]
  );

  if (!overview) {
    return (
      <StateNotice
        kind="loading"
        title="Loading live telemetry..."
        detail="Waiting for WebSocket snapshot."
      />
    );
  }

  const currentSlotLabel = formatIntervalTime(overview.current_interval);
  const liveStreamData = overview.live_samples.map((s) => ({
    time: s.timestamp_label,
    gridImport: s.grid_import_kw,
    building: s.building_load_kw,
    ev: s.ev_load_kw,
    solar: s.solar_generation_kw,
  }));

  async function toggleFault(chargerId: string, current: ChargerStatus) {
    setBusyId(chargerId);
    setActionMsg(null);
    const next = current === 'faulted' ? 'available' : 'faulted';
    try {
      await api.updateCharger(chargerId, next);
      const [ov, sc] = await Promise.all([api.getOverview(), api.getSchedule()]);
      setOverview(ov);
      setSchedule(sc);
      setActionMsg(`Charger ${chargerId} set to ${next}; schedule re-validated.`);
    } catch (e) {
      setActionMsg(e instanceof Error ? e.message : 'Failed to update charger');
    } finally {
      setBusyId(null);
    }
  }

  async function handleAck(eventId: string) {
    try {
      await api.ackEvent(eventId);
      const ov = await api.getOverview();
      setOverview(ov);
    } catch {
      // ignore
    }
  }

  return (
    <MotionPage className="space-y-5">
      <motion.div
        variants={itemVariants}
        className="flex flex-wrap items-center justify-between gap-2"
      >
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="font-display text-xl font-semibold text-text-0">Real-Time Monitoring</h1>
            <StatusBadge tone="ok" label={`1 Hz LIVE · ${overview.sim_clock_label}`} />
          </div>
          <p className="mt-1 text-xs text-text-1">
            Live 1-second meter telemetry stream, 24h scheduled load stack, port grid, and agent
            events.
          </p>
        </div>
        {actionMsg && (
          <div className="rounded-sm border border-accent/40 bg-accent/10 px-3 py-1.5 font-mono text-xs text-accent">
            {actionMsg}
          </div>
        )}
      </motion.div>

      {/* Real-Time Telemetry KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <MetricCard
          label="Net Grid Import (Live)"
          value={formatKw(overview.grid_import_kw)}
          numericValue={overview.grid_import_kw}
          formatValue={(n) => formatKw(n)}
          progressPct={overview.transformer_utilization_pct}
          subValue={`Safe limit ${formatKw(overview.safe_import_kw, 0)}`}
          tone={
            overview.transformer.status === 'crit'
              ? 'crit'
              : overview.transformer.status === 'warn'
                ? 'warn'
                : 'accent'
          }
          Icon={Zap}
        />
        <MetricCard
          label="Building Base (Live)"
          value={formatKw(overview.building_load_kw)}
          numericValue={overview.building_load_kw}
          formatValue={(n) => formatKw(n)}
          subValue="Site non-EV load"
          Icon={Activity}
        />
        <MetricCard
          label="EV Charging (Live)"
          value={formatKw(overview.ev_load_kw)}
          numericValue={overview.ev_load_kw}
          formatValue={(n) => formatKw(n)}
          subValue={`${overview.active_sessions} active ports`}
          tone="accent"
          Icon={BatteryCharging}
        />
        <MetricCard
          label="Solar PV Output (Live)"
          value={formatKw(overview.solar_generation_kw)}
          numericValue={overview.solar_generation_kw}
          formatValue={(n) => formatKw(n)}
          subValue={`Renewable share ${overview.renewable_share_pct}%`}
          tone="ok"
          Icon={Sun}
        />
      </div>

      {/* Real-Time 1 Hz Rolling Telemetry Chart */}
      <motion.section variants={itemVariants} className="panel-surface p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <motion.span
              animate={reducedMotion ? undefined : { opacity: [1, 0.3, 1] }}
              transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
              className="h-2 w-2 rounded-full bg-ok"
            />
            <h2 className="font-display text-sm font-semibold text-text-0">
              Real-Time Meter Stream (Last {liveStreamData.length}s · 1 Hz)
            </h2>
          </div>
          <span className="font-mono text-xs text-text-1">
            {overview.sim_clock_label} · {formatKw(overview.grid_import_kw)} /{' '}
            {formatKw(overview.safe_import_kw)}
          </span>
        </div>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={liveStreamData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#1f2b3e" strokeDasharray="3 3" />
              <XAxis dataKey="time" stroke="#64748b" tick={{ fontSize: 10 }} minTickGap={24} />
              <YAxis stroke="#64748b" tick={{ fontSize: 11 }} unit=" kW" />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0e1522',
                  borderColor: '#2e3e57',
                  fontSize: '12px',
                  fontFamily: 'JetBrains Mono',
                }}
              />
              <Line
                type="monotone"
                dataKey="gridImport"
                stroke="#22d3ee"
                strokeWidth={2.2}
                dot={false}
                name="Grid Import kW"
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="ev"
                stroke="#38bdf8"
                strokeWidth={1.6}
                dot={false}
                name="EV Load kW"
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="building"
                stroke="#94a3b8"
                strokeWidth={1.5}
                dot={false}
                name="Building kW"
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="solar"
                stroke="#10b981"
                strokeWidth={1.5}
                dot={false}
                name="Solar kW"
                isAnimationActive={false}
              />
              <ReferenceLine
                y={overview.safe_import_kw}
                stroke="#ef4444"
                strokeDasharray="5 5"
                label={{
                  value: 'Safe Limit',
                  fill: '#ef4444',
                  fontSize: 10,
                  position: 'insideTopRight',
                }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </motion.section>

      {/* 24h Scheduled Load Stack Chart */}
      <motion.section variants={itemVariants} className="panel-surface p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-text-0">
            24h Scheduled Load Stack vs. Safe Transformer Limit
          </h2>
          <span className="font-mono text-xs text-accent">Active Slot: {currentSlotLabel}</span>
        </div>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={scheduleChartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#1f2b3e" strokeDasharray="3 3" />
              <XAxis dataKey="time" stroke="#64748b" tick={{ fontSize: 11 }} interval={11} />
              <YAxis stroke="#64748b" tick={{ fontSize: 11 }} unit=" kW" />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0e1522',
                  borderColor: '#2e3e57',
                  fontSize: '12px',
                  fontFamily: 'JetBrains Mono',
                }}
              />
              <Area
                type="monotone"
                dataKey="building"
                stackId="1"
                stroke="#94a3b8"
                fill="#94a3b8"
                fillOpacity={0.25}
                name="Building kW"
                isAnimationActive={!reducedMotion}
                animationDuration={360}
              />
              <Area
                type="monotone"
                dataKey="ev"
                stackId="1"
                stroke="#22d3ee"
                fill="#22d3ee"
                fillOpacity={0.35}
                name="EV Charging kW"
                isAnimationActive={!reducedMotion}
                animationDuration={360}
              />
              <Area
                type="monotone"
                dataKey="solar"
                stroke="#10b981"
                fill="#10b981"
                fillOpacity={0.18}
                name="Solar PV kW"
                isAnimationActive={!reducedMotion}
                animationDuration={360}
              />
              <ReferenceLine
                x={currentSlotLabel}
                stroke="#22d3ee"
                strokeWidth={1.5}
                label={{ value: 'NOW', fill: '#22d3ee', fontSize: 10, position: 'insideTopLeft' }}
              />
              <ReferenceLine
                y={overview.safe_import_kw}
                stroke="#ef4444"
                strokeDasharray="5 5"
                label={{
                  value: 'Safe Limit',
                  fill: '#ef4444',
                  fontSize: 11,
                  position: 'insideTopRight',
                }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <p className="sr-only">
          Chart summary: Building load {overview.building_load_kw} kW, EV charging{' '}
          {overview.ev_load_kw} kW, solar {overview.solar_generation_kw} kW, net grid import{' '}
          {overview.grid_import_kw} kW against safe limit {overview.safe_import_kw} kW.
        </p>
      </motion.section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Charger Port Grid */}
        <section className="xl:col-span-7 panel-surface p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-text-0">
              Charger Port Grid ({overview.chargers.length} ports)
            </h2>
            <span className="font-mono text-[11px] text-text-2">
              {role === 'viewer' ? 'Viewer (read-only)' : 'Operator can inject/clear faults'}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 max-h-[420px] scroll-region pr-1">
            {overview.chargers.slice(0, 40).map((ch) => {
              const tone =
                ch.status === 'faulted' || ch.status === 'offline'
                  ? 'crit'
                  : ch.status === 'charging'
                    ? 'ok'
                    : 'neutral';
              return (
                <motion.div
                  key={ch.id}
                  whileHover={{ y: -2 }}
                  transition={{ duration: DURATIONS.fast, ease: EASINGS.standard }}
                  className="rounded-sm border border-line bg-bg-0 p-2.5 flex flex-col justify-between gap-2"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="mono-data text-xs font-semibold text-text-0">{ch.label}</span>
                    <StatusBadge tone={tone} label={ch.status} />
                  </div>
                  <div className="mono-data text-xs text-text-1">
                    {formatKw(ch.current_power_kw)} / {ch.max_kw} kW
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[11px]">
                    <span className="font-mono text-text-2 truncate">
                      {ch.assigned_ev_id ?? 'Unassigned'}
                    </span>
                    <button
                      type="button"
                      disabled={role === 'viewer' || busyId === ch.id}
                      onClick={() => void toggleFault(ch.id, ch.status)}
                      className="inline-flex items-center gap-1 rounded-xs border border-line-strong px-2 py-1 font-mono text-[10px] text-text-1 hover:border-warn hover:text-warn disabled:opacity-40 min-h-[30px]"
                    >
                      {ch.status === 'faulted' ? (
                        <>
                          <Wrench className="h-3 w-3" aria-hidden="true" />
                          Restore
                        </>
                      ) : (
                        <>
                          <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                          Fault
                        </>
                      )}
                    </button>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </section>

        {/* Agent Event & Warnings Feed */}
        <section className="xl:col-span-5 panel-surface p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-text-0">
              Agent Coordination & Warnings Feed
            </h2>
            <span className="font-mono text-[11px] text-text-2">
              {overview.events.length} events
            </span>
          </div>
          <div className="space-y-2 max-h-[420px] scroll-region pr-1">
            <AnimatePresence initial={false}>
              {overview.events.map((evt) => (
                <motion.div
                  key={evt.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: DURATIONS.fast, ease: EASINGS.standard }}
                  className={`rounded-sm border p-3 text-xs space-y-1.5 ${
                    evt.acknowledged
                      ? 'border-line bg-bg-0/50 opacity-75'
                      : 'border-line-strong bg-bg-0'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-accent">{evt.agent}</span>
                      <StatusBadge
                        tone={
                          evt.severity === 'crit' ? 'crit' : evt.severity === 'warn' ? 'warn' : 'ok'
                        }
                        label={evt.severity}
                      />
                    </div>
                    {!evt.acknowledged && role !== 'viewer' && (
                      <button
                        type="button"
                        onClick={() => void handleAck(evt.id)}
                        className="inline-flex items-center gap-1 rounded-xs border border-line px-2 py-0.5 font-mono text-[10px] text-text-1 hover:text-ok hover:border-ok"
                      >
                        <Check className="h-3 w-3" aria-hidden="true" />
                        Ack
                      </button>
                    )}
                  </div>
                  <div className="font-medium text-text-0">{evt.title}</div>
                  <p className="text-text-1 text-[11px]">{evt.detail}</p>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </section>
      </div>
    </MotionPage>
  );
}
