import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  BatteryCharging,
  CheckCircle2,
  Flame,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Sun,
  Users,
  ZapOff,
} from 'lucide-react';
import { api } from '@/api/client';
import { ComparisonPanel } from '@/components/ComparisonPanel';
import { StateNotice } from '@/components/EmptyErrorState';
import { StatusBadge } from '@/components/StatusBadge';
import { MotionPage } from '@/motion/MotionPage';
import { DURATIONS, EASINGS, itemVariants } from '@/motion/motionTokens';
import { useGridStore } from '@/store/useGridStore';

const SCENARIOS = [
  {
    id: 'normal',
    tier: 'Tier 1',
    title: 'Normal Operations',
    desc: 'Seeded steady-state arrivals with full transformer margin.',
    Icon: CheckCircle2,
  },
  {
    id: 'sudden_arrivals',
    tier: 'Tier 1',
    title: 'Sudden Arrivals (+30 EVs)',
    desc: 'Simultaneous plug-in surge tests peak ceiling & fairness.',
    Icon: Users,
  },
  {
    id: 'capacity_reduction',
    tier: 'Tier 1',
    title: 'Capacity Reduced 30%',
    desc: 'Transformer derate forces immediate load curtailment.',
    Icon: ShieldAlert,
  },
  {
    id: 'charger_failure',
    tier: 'Tier 1',
    title: 'Charger Failure',
    desc: 'Active port faults to 0 kW; EV reassigned or flagged.',
    Icon: ZapOff,
  },
  {
    id: 'peak_demand',
    tier: 'Tier 2',
    title: 'Peak Building Demand',
    desc: '+45% HVAC load spike during peak tariff window.',
    Icon: Flame,
  },
  {
    id: 'grid_outage',
    tier: 'Tier 2',
    title: 'Grid Outage (Islanding)',
    desc: 'Grid import = 0 kW; solar + battery supply critical load.',
    Icon: BatteryCharging,
  },
  {
    id: 'solar_surplus',
    tier: 'Tier 2',
    title: 'Solar Surplus Window',
    desc: 'Midday +55% PV generation shifts EV charging into solar peak.',
    Icon: Sun,
  },
  {
    id: 'mass_departure',
    tier: 'Tier 2',
    title: 'Mass Departure Rush',
    desc: '15 EVs compressed to depart within 2 hours.',
    Icon: Users,
  },
];

const PIPELINE_STEPS = [
  'Event',
  'Load rises',
  'Risk detected',
  'Optimizing',
  'Validating',
  'Applied',
];

export function SimulationLabPage() {
  const overview = useGridStore((s) => s.overview);
  const role = useGridStore((s) => s.role);
  const reducedMotion = useGridStore((s) => s.reducedMotion);
  const setOverview = useGridStore((s) => s.setOverview);
  const setSchedule = useGridStore((s) => s.setSchedule);
  const [runningScenario, setRunningScenario] = useState<string | null>(null);
  const [trace, setTrace] = useState<string[]>([]);
  const [activeStepIdx, setActiveStepIdx] = useState<number>(5);

  if (!overview) {
    return <StateNotice kind="loading" title="Loading Simulation Lab..." />;
  }

  async function handleRunScenario(id: string) {
    setRunningScenario(id);
    setTrace([]);
    setActiveStepIdx(0);
    try {
      const res = await api.triggerScenario(id);
      setOverview(res.overview);
      setSchedule(res.schedule);

      if (reducedMotion) {
        setTrace(res.steps_trace);
        setActiveStepIdx(PIPELINE_STEPS.length - 1);
      } else {
        // Walk the pipeline state machine cleanly step by step
        for (let i = 0; i < res.steps_trace.length; i++) {
          const stepName = res.steps_trace[i];
          setTrace(res.steps_trace.slice(0, i + 1));
          setActiveStepIdx(PIPELINE_STEPS.indexOf(stepName));
          if (i < res.steps_trace.length - 1) {
            await new Promise((r) => setTimeout(r, 140));
          }
        }
      }
    } finally {
      setRunningScenario(null);
    }
  }

  async function handleReset() {
    const ov = await api.resetSim(overview?.mode);
    const sc = await api.getSchedule();
    setTrace([]);
    setActiveStepIdx(5);
    setOverview(ov);
    setSchedule(sc);
  }

  async function handleTogglePlay() {
    if (overview?.sim_running) {
      await api.pauseSim();
    } else {
      await api.startSim(overview?.speed || 60);
    }
    const ov = await api.getOverview();
    setOverview(ov);
  }

  return (
    <MotionPage className="space-y-5">
      <motion.div
        variants={itemVariants}
        className="flex flex-wrap items-center justify-between gap-3"
      >
        <div>
          <h1 className="font-display text-xl font-semibold text-text-0">Simulation Lab</h1>
          <p className="text-xs text-text-1">
            Trigger deterministic stress scenarios and verify validator-enforced safety live.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            disabled={role === 'viewer'}
            onClick={() => void handleTogglePlay()}
            className="inline-flex items-center gap-1.5 rounded-sm border border-line-strong bg-bg-1 px-3 py-2 font-mono text-xs text-text-0 hover:border-accent disabled:opacity-40 min-h-[44px]"
          >
            {overview.sim_running ? (
              <>
                <Pause className="h-3.5 w-3.5" /> Pause
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" /> Start
              </>
            )}
          </motion.button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            disabled={role === 'viewer'}
            onClick={() => void handleReset()}
            className="inline-flex items-center gap-1.5 rounded-sm border border-line-strong bg-bg-1 px-3 py-2 font-mono text-xs text-text-0 hover:border-warn disabled:opacity-40 min-h-[44px]"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset Seed State
          </motion.button>
        </div>
      </motion.div>

      {/* Storytelling Step Indicator (§5.6) */}
      <motion.section variants={itemVariants} className="panel-surface p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="font-mono text-xs uppercase tracking-wider text-text-2">
            Scenario Pipeline State Machine
          </span>
          <StatusBadge tone="accent" label={`ACTIVE: ${overview.active_scenario}`} />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
          {PIPELINE_STEPS.map((step, idx) => {
            const active = trace.includes(step) || (trace.length === 0 && step === 'Applied');
            const isCurrent = idx === activeStepIdx && runningScenario !== null;
            return (
              <motion.div
                key={step}
                animate={{
                  scale: isCurrent ? 1.03 : 1,
                  borderColor: active ? 'rgba(16, 185, 129, 0.55)' : 'var(--line)',
                }}
                transition={{ duration: DURATIONS.fast, ease: EASINGS.standard }}
                className={`rounded-sm border px-2.5 py-2 font-mono text-xs flex items-center gap-2 ${
                  active ? 'bg-ok/10 text-ok' : 'bg-bg-0 text-text-2'
                }`}
              >
                <span className="text-[10px] opacity-70">{idx + 1}.</span>
                <span>{step}</span>
              </motion.div>
            );
          })}
        </div>
      </motion.section>

      {/* Scenario Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {SCENARIOS.map(({ id, tier, title, desc, Icon }) => {
          const isCurrent = overview.active_scenario === id;
          return (
            <motion.button
              key={id}
              type="button"
              variants={itemVariants}
              whileHover={{ y: -2, borderColor: 'var(--accent)' }}
              whileTap={{ scale: 0.98 }}
              transition={{ duration: DURATIONS.fast, ease: EASINGS.standard }}
              disabled={role === 'viewer' || runningScenario === id}
              onClick={() => void handleRunScenario(id)}
              className={`relative text-left panel-surface p-4 space-y-2 disabled:opacity-50 ${
                isCurrent ? 'border-accent bg-accent/5' : ''
              }`}
            >
              <div className="flex items-center justify-between">
                <Icon className="h-4 w-4 text-accent" aria-hidden="true" />
                <span className="font-mono text-[10px] uppercase text-text-2">{tier}</span>
              </div>
              <div className="font-display text-sm font-semibold text-text-0">{title}</div>
              <p className="text-xs text-text-1">{desc}</p>
            </motion.button>
          );
        })}
      </div>

      <ComparisonPanel
        comparison={overview.comparison}
        title="Scenario Impact vs. Uncoordinated Baseline"
      />
    </MotionPage>
  );
}
