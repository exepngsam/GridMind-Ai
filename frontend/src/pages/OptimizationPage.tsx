import { useState } from 'react';
import { Cpu, ShieldCheck } from 'lucide-react';
import { api, ObjectiveWeights } from '@/api/client';
import { ComparisonPanel } from '@/components/ComparisonPanel';
import { StateNotice } from '@/components/EmptyErrorState';
import { StatusBadge } from '@/components/StatusBadge';
import { MotionPage } from '@/motion/MotionPage';
import { useGridStore } from '@/store/useGridStore';

export function OptimizationPage() {
  const overview = useGridStore((s) => s.overview);
  const schedule = useGridStore((s) => s.schedule);
  const role = useGridStore((s) => s.role);
  const setOverview = useGridStore((s) => s.setOverview);
  const setSchedule = useGridStore((s) => s.setSchedule);

  const [weights, setWeights] = useState<ObjectiveWeights>({
    energy_cost: 1.0,
    peak_demand: 2.5,
    unmet_energy: 18.0,
    fairness: 3.0,
    carbon: 0.25,
  });
  const [running, setRunning] = useState(false);

  if (!overview || !schedule) {
    return <StateNotice kind="loading" title="Loading Optimization Center..." />;
  }

  async function handleRerun() {
    setRunning(true);
    try {
      const sc = await api.runOptimization(weights);
      const ov = await api.getOverview();
      setSchedule(sc);
      setOverview(ov);
    } finally {
      setRunning(false);
    }
  }

  return (
    <MotionPage className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold text-text-0">Optimization Center</h1>
          <p className="text-xs text-text-1">
            OR-Tools GLOP linear program explanations, binding constraints, and deterministic
            validator audit.
          </p>
        </div>
        <button
          type="button"
          disabled={role === 'viewer' || running}
          onClick={() => void handleRerun()}
          className="inline-flex items-center gap-1.5 rounded-sm bg-accent px-4 py-2 font-display text-xs font-semibold text-bg-0 hover:brightness-110 disabled:opacity-40 min-h-[44px]"
        >
          <Cpu className="h-4 w-4" aria-hidden="true" />
          {running ? 'Solving LP...' : 'Re-run with Weights'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Explanation & Validator */}
        <section className="lg:col-span-7 panel-surface p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
            <h2 className="font-display text-sm font-semibold text-text-0">
              Schedule Explanation & Safety Audit
            </h2>
            <StatusBadge
              tone={schedule.validation.approved ? 'ok' : 'crit'}
              label={schedule.validation.approved ? 'VALIDATOR APPROVED' : 'REJECTED'}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 font-mono">
            <div className="rounded-sm border border-line bg-bg-0 p-2.5">
              <div className="text-[10px] text-text-2 uppercase">Solver</div>
              <div className="text-text-0 font-semibold mt-0.5">
                {schedule.explanation.solver_used}
              </div>
            </div>
            <div className="rounded-sm border border-line bg-bg-0 p-2.5">
              <div className="text-[10px] text-text-2 uppercase">Solve Time</div>
              <div className="text-accent font-semibold mt-0.5">
                {schedule.explanation.solve_time_ms} ms
              </div>
            </div>
            <div className="rounded-sm border border-line bg-bg-0 p-2.5">
              <div className="text-[10px] text-text-2 uppercase">Jain Fairness</div>
              <div className="text-ok font-semibold mt-0.5">
                {schedule.explanation.jains_fairness_index.toFixed(4)}
              </div>
            </div>
          </div>

          <div>
            <div className="font-mono text-[11px] uppercase text-text-2 mb-1.5">
              Binding Constraints
            </div>
            <ul className="space-y-1">
              {schedule.explanation.binding_constraints.map((c, i) => (
                <li
                  key={i}
                  className="flex items-start gap-2 rounded-sm border border-line bg-bg-0 px-2.5 py-1.5 text-text-1"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-ok shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{c}</span>
                </li>
              ))}
            </ul>
          </div>

          {schedule.explanation.unmet_evs.length > 0 && (
            <div>
              <div className="font-mono text-[11px] uppercase text-warn mb-1.5">
                Curtailed / Delayed EVs ({schedule.explanation.unmet_evs.length})
              </div>
              <div className="space-y-1.5 max-h-48 scroll-region">
                {schedule.explanation.unmet_evs.map((u) => (
                  <div
                    key={u.ev_id}
                    className="rounded-sm border border-warn/30 bg-warn/5 px-2.5 py-2"
                  >
                    <div className="flex justify-between font-mono text-text-0">
                      <span>{u.label}</span>
                      <span>
                        {u.delivered_kwh} / {u.requested_kwh} kWh (-{u.shortfall_kwh} kWh)
                      </span>
                    </div>
                    <div className="text-text-1 mt-0.5">{u.reason}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Objective Weight Tuners */}
        <section className="lg:col-span-5 panel-surface p-4 space-y-3 text-xs">
          <h2 className="font-display text-sm font-semibold text-text-0 border-b border-line pb-2">
            Multi-Objective Weight Tuning
          </h2>
          {(
            [
              ['unmet_energy', 'Unmet Energy Penalty (Dominant)', 1, 50, 1],
              ['peak_demand', 'Peak Demand Shaving', 0, 15, 0.5],
              ['fairness', "Jain's Fairness Weight", 0, 15, 0.5],
              ['energy_cost', 'ToD Energy Cost', 0, 10, 0.25],
              ['carbon', 'Carbon Intensity Weight', 0, 5, 0.25],
            ] as const
          ).map(([key, label, min, max, step]) => (
            <label key={key} className="block space-y-1">
              <div className="flex justify-between font-mono">
                <span className="text-text-1">{label}</span>
                <span className="text-accent">{weights[key]}</span>
              </div>
              <input
                type="range"
                min={min}
                max={max}
                step={step}
                value={weights[key]}
                onChange={(e) => setWeights((prev) => ({ ...prev, [key]: Number(e.target.value) }))}
                className="w-full accent-cyan-400"
              />
            </label>
          ))}
        </section>
      </div>

      <ComparisonPanel comparison={overview.comparison} />
    </MotionPage>
  );
}
