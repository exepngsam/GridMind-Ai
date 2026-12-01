import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { AlertTriangle, ArrowUpRight, BatteryCharging, Car, Coins, Sun } from 'lucide-react';
import { api } from '@/api/client';
import { ComparisonPanel } from '@/components/ComparisonPanel';
import { StateNotice } from '@/components/EmptyErrorState';
import { MetricCard } from '@/components/MetricCard';
import { PowerBalanceStrip } from '@/components/PowerBalanceStrip';
import { RealTimeMonitorStrip } from '@/components/RealTimeMonitorStrip';
import { SingleLineDiagram2D } from '@/components/SingleLineDiagram2D';
import { StatusBadge } from '@/components/StatusBadge';
import { TransformerGauge } from '@/components/TransformerGauge';
import { formatCarbonKg, formatCurrency, formatKw, formatPct } from '@/lib/format';
import { MotionPage } from '@/motion/MotionPage';
import { itemVariants } from '@/motion/motionTokens';
import { useGridStore } from '@/store/useGridStore';

export function OverviewPage() {
  const overview = useGridStore((s) => s.overview);
  const wsStatus = useGridStore((s) => s.wsStatus);
  const selectedTwinId = useGridStore((s) => s.selectedTwinId);
  const setSelectedTwinId = useGridStore((s) => s.setSelectedTwinId);
  const setOverview = useGridStore((s) => s.setOverview);

  if (!overview) {
    return (
      <StateNotice
        kind={wsStatus === 'offline' ? 'offline' : 'loading'}
        title={wsStatus === 'offline' ? 'Telemetry stream offline' : 'Connecting to simulator...'}
        detail="Waiting for initial snapshot from GRIDMIND backend."
        onRetry={() => void api.getOverview().then(setOverview)}
      />
    );
  }

  const unackedWarnings = overview.events.filter((e) => !e.acknowledged && e.severity !== 'info');
  const txTone =
    overview.transformer.status === 'crit'
      ? 'crit'
      : overview.transformer.status === 'warn'
        ? 'warn'
        : 'ok';

  return (
    <MotionPage className="space-y-5">
      {/* Header Banner */}
      <motion.div
        variants={itemVariants}
        className="flex flex-wrap items-start justify-between gap-3"
      >
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="font-display text-xl sm:text-2xl font-semibold text-text-0">
              {overview.site_name}
            </h1>
            <StatusBadge
              tone={txTone}
              label={
                overview.grid_outage ? 'GRID OUTAGE' : `${overview.transformer_utilization_pct}% TX`
              }
            />
          </div>
          <p className="mt-1 text-xs text-text-1">{overview.scale_assumptions}</p>
        </div>
        {unackedWarnings.length > 0 && (
          <Link
            to="/live"
            className="inline-flex items-center gap-2 rounded-sm border border-warn/50 bg-warn/10 px-3 py-2 font-mono text-xs text-warn hover:bg-warn/20 min-h-[44px]"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{unackedWarnings.length} active alert(s) — Jump to Live Monitor</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        )}
      </motion.div>

      {/* Asymmetric Control-Room Instrument Cluster */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <motion.div variants={itemVariants} className="lg:col-span-4">
          <TransformerGauge
            utilizationPct={overview.transformer_utilization_pct}
            currentLoadKw={overview.grid_import_kw}
            safeImportKw={overview.safe_import_kw}
            ratingKva={overview.transformer.rating_kva}
            powerFactor={overview.transformer.power_factor}
            status={overview.transformer.status}
            gridOutage={overview.grid_outage}
            simClockLabel={overview.sim_clock_label}
            simRunning={overview.sim_running}
            liveSamples={overview.live_samples}
          />
        </motion.div>

        <div className="lg:col-span-8 flex flex-col justify-between gap-4">
          <motion.div variants={itemVariants}>
            <PowerBalanceStrip
              buildingKw={overview.building_load_kw}
              evKw={overview.ev_load_kw}
              solarKw={overview.solar_generation_kw}
              batteryKw={overview.battery_power_kw}
              gridImportKw={overview.grid_import_kw}
              safeLimitKw={overview.safe_import_kw}
            />
          </motion.div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <MetricCard
              label="EVs / Active Ports"
              value={`${overview.evs_present} / ${overview.active_sessions}`}
              subValue={`EV load ${formatKw(overview.ev_load_kw)}`}
              tone="accent"
              Icon={Car}
            />
            <MetricCard
              label="Renewable Share"
              value={formatPct(overview.renewable_share_pct)}
              numericValue={overview.renewable_share_pct}
              formatValue={(n) => formatPct(n)}
              progressPct={overview.renewable_share_pct}
              subValue={`PV +${formatKw(overview.solar_generation_kw)}`}
              tone="ok"
              Icon={Sun}
            />
            <MetricCard
              label="BESS Storage"
              value={formatPct(overview.battery.current_soc * 100, 0)}
              numericValue={overview.battery.current_soc * 100}
              formatValue={(n) => formatPct(n, 0)}
              progressPct={overview.battery.current_soc * 100}
              subValue={`${overview.battery_power_kw >= 0 ? 'Chg' : 'Dis'} ${formatKw(Math.abs(overview.battery_power_kw))}`}
              tone="default"
              Icon={BatteryCharging}
            />
            <MetricCard
              label="Cost & Carbon Today"
              value={formatCurrency(overview.cost_today, overview.currency)}
              numericValue={overview.cost_today}
              formatValue={(n) => formatCurrency(n, overview.currency)}
              subValue={formatCarbonKg(overview.estimated_carbon_today_kg)}
              tone="default"
              Icon={Coins}
            />
          </div>
        </div>
      </div>

      {/* Real-Time 1 Hz Telemetry Monitoring Strip */}
      <RealTimeMonitorStrip overview={overview} wsStatus={wsStatus} />

      {/* 2D Single-Line Diagram + Agent Log */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8">
          <SingleLineDiagram2D
            overview={overview}
            selectedId={selectedTwinId}
            onSelect={setSelectedTwinId}
          />
        </div>

        <section className="xl:col-span-4 instrument-panel p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between border-b border-line pb-2.5">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-widest text-text-2">
                MULTI-AGENT BUS
              </div>
              <h2 className="font-display text-sm font-semibold text-text-0">
                Recent Coordination Log
              </h2>
            </div>
            <Link to="/live" className="font-mono text-[11px] text-accent hover:underline">
              Live Monitor
            </Link>
          </div>
          <div className="space-y-2 flex-1 max-h-[370px] scroll-region pr-1">
            {overview.events.slice(0, 6).map((evt) => (
              <div key={evt.id} className="instrument-well p-2.5 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] uppercase text-accent">{evt.agent}</span>
                  <StatusBadge
                    tone={
                      evt.severity === 'crit' ? 'crit' : evt.severity === 'warn' ? 'warn' : 'ok'
                    }
                    label={evt.severity}
                  />
                </div>
                <div className="font-medium text-text-0">{evt.title}</div>
                <div className="text-text-1 text-[11px] leading-snug">{evt.detail}</div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Baseline vs Optimized Comparison */}
      <ComparisonPanel comparison={overview.comparison} />
    </MotionPage>
  );
}
