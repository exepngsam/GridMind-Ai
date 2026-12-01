import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BatteryCharging, Sun } from 'lucide-react';
import { api } from '@/api/client';
import { StateNotice } from '@/components/EmptyErrorState';
import { MetricCard } from '@/components/MetricCard';
import { formatKw, formatPct } from '@/lib/format';
import { MotionPage } from '@/motion/MotionPage';
import { BatteryStrategy, useGridStore } from '@/store/useGridStore';

const STRATEGIES: Array<{ id: BatteryStrategy; label: string; desc: string }> = [
  {
    id: 'peak_shaving',
    label: 'Peak Shaving',
    desc: 'Discharge BESS when site load nears transformer limit.',
  },
  {
    id: 'self_consumption',
    label: 'Solar Self-Consumption',
    desc: 'Store midday PV surplus for evening EV arrivals.',
  },
  {
    id: 'tariff_arbitrage',
    label: 'Tariff Arbitrage',
    desc: 'Charge off-peak and discharge during peak ToD tariff.',
  },
  {
    id: 'backup_reserve',
    label: 'Backup Reserve (60% min)',
    desc: 'Hold >= 60% SOC reserve for grid outage islanding.',
  },
];

export function RenewablesPage() {
  const overview = useGridStore((s) => s.overview);
  const schedule = useGridStore((s) => s.schedule);
  const role = useGridStore((s) => s.role);
  const setOverview = useGridStore((s) => s.setOverview);
  const setSchedule = useGridStore((s) => s.setSchedule);
  const reducedMotion = useGridStore((s) => s.reducedMotion);
  const [busy, setBusy] = useState(false);

  const chartData = useMemo(
    () =>
      (schedule?.intervals ?? []).map((iv) => ({
        time: iv.timestamp_label,
        solar: iv.solar_generation_kw,
        batteryNet: iv.battery_charge_kw - iv.battery_discharge_kw,
        gridImport: iv.grid_import_kw,
      })),
    [schedule]
  );

  if (!overview || !schedule) {
    return <StateNotice kind="loading" title="Loading Renewables & BESS telemetry..." />;
  }

  async function handleStrategy(strategy: BatteryStrategy) {
    setBusy(true);
    try {
      await api.setBatteryStrategy(strategy);
      const [ov, sc] = await Promise.all([api.getOverview(), api.getSchedule()]);
      setOverview(ov);
      setSchedule(sc);
    } finally {
      setBusy(false);
    }
  }

  return (
    <MotionPage className="space-y-5">
      <div>
        <h1 className="font-display text-xl font-semibold text-text-0">
          Renewables & Battery Dispatch
        </h1>
        <p className="text-xs text-text-1">
          Solar PV generation, BESS state of charge, self-consumption, and dispatch strategy.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <MetricCard
          label="Solar PV Output"
          value={formatKw(overview.solar_generation_kw)}
          subValue={`Array ${overview.solar.capacity_kwp} kWp`}
          tone="ok"
          Icon={Sun}
        />
        <MetricCard
          label="Renewable Share"
          value={formatPct(overview.renewable_share_pct)}
          subValue="Of current building + EV load"
          tone="ok"
        />
        <MetricCard
          label="Battery SOC"
          value={formatPct(overview.battery.current_soc * 100, 0)}
          subValue={`${overview.battery.capacity_kwh} kWh · ${overview.battery.max_charge_kw} kW`}
          tone="accent"
          Icon={BatteryCharging}
        />
        <MetricCard
          label="Battery Dispatch"
          value={formatKw(overview.battery_power_kw)}
          subValue={
            overview.battery_power_kw > 0.05
              ? 'Charging from surplus'
              : overview.battery_power_kw < -0.05
                ? 'Discharging to site'
                : 'Idle / standby'
          }
        />
      </div>

      <section className="panel-surface p-4 space-y-3">
        <h2 className="font-display text-sm font-semibold text-text-0">
          Battery Dispatch Strategy
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {STRATEGIES.map((s) => (
            <button
              key={s.id}
              type="button"
              disabled={role === 'viewer' || busy}
              onClick={() => void handleStrategy(s.id)}
              className={`text-left rounded-sm border p-3 transition-colors disabled:opacity-50 ${
                overview.battery.strategy === s.id
                  ? 'border-ok bg-ok/10'
                  : 'border-line bg-bg-0 hover:border-line-strong'
              }`}
            >
              <div className="font-display text-xs font-semibold text-text-0">{s.label}</div>
              <p className="mt-1 text-[11px] text-text-1">{s.desc}</p>
            </button>
          ))}
        </div>
      </section>

      <section className="panel-surface p-4 space-y-3">
        <h2 className="font-display text-sm font-semibold text-text-0">
          24h Solar PV vs. Battery Power & Grid Import
        </h2>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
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
                dataKey="solar"
                stroke="#10b981"
                fill="#10b981"
                fillOpacity={0.25}
                name="Solar PV kW"
                isAnimationActive={!reducedMotion}
                animationDuration={380}
              />
              <Area
                type="monotone"
                dataKey="batteryNet"
                stroke="#f59e0b"
                fill="#f59e0b"
                fillOpacity={0.18}
                name="BESS (+Chg / -Dis)"
                isAnimationActive={!reducedMotion}
                animationDuration={380}
              />
              <Area
                type="monotone"
                dataKey="gridImport"
                stroke="#22d3ee"
                fill="#22d3ee"
                fillOpacity={0.12}
                name="Grid Import kW"
                isAnimationActive={!reducedMotion}
                animationDuration={380}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>
    </MotionPage>
  );
}
