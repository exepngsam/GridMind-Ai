import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Play, Plus, X } from 'lucide-react';
import { api } from '@/api/client';
import { StateNotice } from '@/components/EmptyErrorState';
import { StatusBadge } from '@/components/StatusBadge';
import { formatIntervalTime, formatKw, formatKwh } from '@/lib/format';
import { MotionPage } from '@/motion/MotionPage';
import { DURATIONS, EASINGS } from '@/motion/motionTokens';
import { EVPriority, useGridStore } from '@/store/useGridStore';

export function SchedulerPage() {
  const overview = useGridStore((s) => s.overview);
  const schedule = useGridStore((s) => s.schedule);
  const role = useGridStore((s) => s.role);
  const setOverview = useGridStore((s) => s.setOverview);
  const setSchedule = useGridStore((s) => s.setSchedule);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const [runningOpt, setRunningOpt] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [newLabel, setNewLabel] = useState('EV-GUEST');
  const [newBat, setNewBat] = useState(60);
  const [newSoc, setNewSoc] = useState(0.25);
  const [newTarget, setNewTarget] = useState(0.85);
  const [newPrio, setNewPrio] = useState<EVPriority>('high');

  if (!overview) {
    return <StateNotice kind="loading" title="Loading EV scheduler..." />;
  }

  async function handleRunOpt() {
    setRunningOpt(true);
    setStatusMsg(null);
    try {
      const sched = await api.runOptimization();
      const ov = await api.getOverview();
      setSchedule(sched);
      setOverview(ov);
      setStatusMsg(
        `Validated (${sched.explanation.solver_used}, ${sched.explanation.solve_time_ms} ms) — Approved=${sched.validation.approved}`
      );
    } catch (e) {
      setStatusMsg(e instanceof Error ? e.message : 'Optimization failed');
    } finally {
      setRunningOpt(false);
    }
  }

  async function handlePriorityChange(evId: string, prio: EVPriority) {
    try {
      await api.updateEvPriority(evId, prio);
      const [ov, sc] = await Promise.all([api.getOverview(), api.getSchedule()]);
      setOverview(ov);
      setSchedule(sc);
      setStatusMsg(`Updated ${evId} priority to ${prio} and re-optimized.`);
    } catch (e) {
      setStatusMsg(e instanceof Error ? e.message : 'Failed to update priority');
    }
  }

  async function handleAddEv(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.addEv({
        label: newLabel,
        battery_kwh: Number(newBat),
        current_soc: Number(newSoc),
        target_soc: Number(newTarget),
        max_charge_kw: 11,
        priority: newPrio,
      });
      const [ov, sc] = await Promise.all([api.getOverview(), api.getSchedule()]);
      setOverview(ov);
      setSchedule(sc);
      dialogRef.current?.close();
      setStatusMsg(`Added ${newLabel} and re-optimized schedule.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to add EV');
    }
  }

  return (
    <MotionPage className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold text-text-0">
            Per-EV Scheduler & Gantt
          </h1>
          <p className="text-xs text-text-1">
            Arrival-to-departure dwell windows, SOC targets, priorities, and validator-approved
            rates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={role === 'viewer'}
            onClick={() => dialogRef.current?.showModal()}
            className="inline-flex items-center gap-1.5 rounded-sm border border-line-strong bg-bg-1 px-3 py-2 font-mono text-xs text-text-0 hover:border-accent disabled:opacity-40 min-h-[44px]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add EV
          </button>
          <button
            type="button"
            disabled={role === 'viewer' || runningOpt}
            onClick={() => void handleRunOpt()}
            className="inline-flex items-center gap-1.5 rounded-sm bg-accent px-4 py-2 font-display text-xs font-semibold text-bg-0 hover:brightness-110 disabled:opacity-50 min-h-[44px]"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            {runningOpt ? 'Optimizing...' : 'Run Optimization'}
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-sm border border-accent/40 bg-accent/10 px-3 py-2 font-mono text-xs text-accent">
          {statusMsg}
        </div>
      )}

      {schedule && (
        <div className="panel-surface p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <StatusBadge
              tone={schedule.validation.approved ? 'ok' : 'crit'}
              label={schedule.validation.approved ? 'VALIDATOR APPROVED' : 'REJECTED'}
            />
            <span className="font-mono text-text-1">
              Solver: {schedule.explanation.solver_used} ({schedule.explanation.solve_time_ms} ms)
            </span>
          </div>
          <span className="font-mono text-text-2">
            Jain Fairness: {schedule.explanation.jains_fairness_index.toFixed(3)} · Unmet EVs:{' '}
            {schedule.explanation.unmet_evs.length}
          </span>
        </div>
      )}

      {/* EV Table + Gantt Bar */}
      <div className="panel-surface p-4">
        <div className="scroll-region max-h-[580px]">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-bg-1 z-10 border-b border-line font-mono text-[11px] uppercase text-text-2">
              <tr>
                <th className="py-2.5 pr-3">EV</th>
                <th className="py-2.5 px-2">Bay</th>
                <th className="py-2.5 px-2">Window (24h Gantt)</th>
                <th className="py-2.5 px-2">SOC → Target</th>
                <th className="py-2.5 px-2">Requested</th>
                <th className="py-2.5 px-2">Priority</th>
                <th className="py-2.5 px-2">Rate</th>
                <th className="py-2.5 pl-2">Status / Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {overview.evs.map((ev) => {
                const leftPct = (ev.arrival_interval / 96) * 100;
                const widthPct = Math.max(
                  2,
                  ((ev.departure_interval - ev.arrival_interval) / 96) * 100
                );
                return (
                  <tr key={ev.id} className="hover:bg-bg-2/50">
                    <th scope="row" className="py-2.5 pr-3 font-mono font-semibold text-text-0">
                      {ev.label}
                    </th>
                    <td className="py-2.5 px-2 mono-data text-text-1">{ev.charger_id ?? '—'}</td>
                    <td className="py-2.5 px-2 min-w-[180px]">
                      <div className="flex justify-between font-mono text-[10px] text-text-2 mb-1">
                        <span>{formatIntervalTime(ev.arrival_interval)}</span>
                        <span>{formatIntervalTime(ev.departure_interval)}</span>
                      </div>
                      <div className="h-2 w-full rounded-xs bg-bg-0 border border-line relative overflow-hidden">
                        <motion.div
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: 1 }}
                          transition={{ duration: DURATIONS.base, ease: EASINGS.emphasized }}
                          className={`absolute top-0 bottom-0 rounded-xs origin-left ${
                            ev.scheduled_power_kw > 0.1 ? 'bg-ok' : 'bg-accent/60'
                          }`}
                          style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                        />
                      </div>
                    </td>
                    <td className="py-2.5 px-2 mono-data text-text-0">
                      {Math.round(ev.current_soc * 100)}% → {Math.round(ev.target_soc * 100)}%
                    </td>
                    <td className="py-2.5 px-2 mono-data text-text-1">
                      {formatKwh(ev.requested_kwh)}
                    </td>
                    <td className="py-2.5 px-2">
                      <select
                        aria-label={`Priority for ${ev.label}`}
                        disabled={role === 'viewer'}
                        value={ev.priority}
                        onChange={(e) =>
                          void handlePriorityChange(ev.id, e.target.value as EVPriority)
                        }
                        className="rounded-xs border border-line bg-bg-0 px-1.5 py-1 font-mono text-[11px] text-text-0 disabled:opacity-50"
                      >
                        <option value="normal">normal</option>
                        <option value="high">high</option>
                        <option value="critical">critical</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-2 mono-data text-accent font-medium">
                      {formatKw(ev.scheduled_power_kw)}
                    </td>
                    <td className="py-2.5 pl-2 text-[11px]">
                      {ev.delay_reason ? (
                        <span className="text-warn">{ev.delay_reason}</span>
                      ) : ev.eta_intervals ? (
                        <span className="mono-data text-ok">ETA {ev.eta_intervals * 15} min</span>
                      ) : (
                        <span className="text-text-2">Scheduled off-peak</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Native <dialog> modal for adding EV */}
      <dialog
        ref={dialogRef}
        className="rounded-md border border-line-strong bg-bg-1 p-5 text-text-0 backdrop:bg-bg-0/80 max-w-md w-full"
      >
        <div className="flex items-center justify-between border-b border-line pb-3 mb-4">
          <h2 className="font-display text-base font-semibold">Simulate New EV Arrival</h2>
          <button
            type="button"
            aria-label="Close dialog"
            onClick={() => dialogRef.current?.close()}
            className="text-text-1 hover:text-text-0 p-1"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <form onSubmit={(e) => void handleAddEv(e)} className="space-y-3 text-xs">
          <label className="block space-y-1">
            <span className="font-mono text-text-2">Vehicle Label</span>
            <input
              required
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              className="w-full rounded-sm border border-line bg-bg-0 px-3 py-2 font-mono text-text-0"
            />
          </label>
          <div className="grid grid-cols-3 gap-2">
            <label className="block space-y-1">
              <span className="font-mono text-text-2">Battery kWh</span>
              <input
                type="number"
                min={20}
                max={150}
                value={newBat}
                onChange={(e) => setNewBat(Number(e.target.value))}
                className="w-full rounded-sm border border-line bg-bg-0 px-2 py-2 font-mono text-text-0"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-mono text-text-2">SOC (0–1)</span>
              <input
                type="number"
                step={0.05}
                min={0.05}
                max={0.9}
                value={newSoc}
                onChange={(e) => setNewSoc(Number(e.target.value))}
                className="w-full rounded-sm border border-line bg-bg-0 px-2 py-2 font-mono text-text-0"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-mono text-text-2">Target</span>
              <input
                type="number"
                step={0.05}
                min={0.3}
                max={1.0}
                value={newTarget}
                onChange={(e) => setNewTarget(Number(e.target.value))}
                className="w-full rounded-sm border border-line bg-bg-0 px-2 py-2 font-mono text-text-0"
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="font-mono text-text-2">Priority</span>
            <select
              value={newPrio}
              onChange={(e) => setNewPrio(e.target.value as EVPriority)}
              className="w-full rounded-sm border border-line bg-bg-0 px-3 py-2 font-mono text-text-0"
            >
              <option value="normal">normal</option>
              <option value="high">high</option>
              <option value="critical">critical</option>
            </select>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="rounded-sm border border-line px-3 py-2 font-mono text-text-1"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-sm bg-accent px-4 py-2 font-display font-semibold text-bg-0"
            >
              Plug In & Re-optimize
            </button>
          </div>
        </form>
      </dialog>
    </MotionPage>
  );
}
