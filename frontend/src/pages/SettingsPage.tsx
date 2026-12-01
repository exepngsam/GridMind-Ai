import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { api, SiteSettings } from '@/api/client';
import { StateNotice } from '@/components/EmptyErrorState';
import { StatusBadge } from '@/components/StatusBadge';
import { MotionPage } from '@/motion/MotionPage';
import { SiteMode, useGridStore } from '@/store/useGridStore';

export function SettingsPage() {
  const role = useGridStore((s) => s.role);
  const setOverview = useGridStore((s) => s.setOverview);
  const setSchedule = useGridStore((s) => s.setSchedule);
  const [form, setForm] = useState<SiteSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'crit'; text: string } | null>(null);

  useEffect(() => {
    void api.getSettings().then(setForm);
  }, []);

  if (!form) {
    return <StateNotice kind="loading" title="Loading site configuration..." />;
  }

  const computedSafeKw =
    Math.round(form.transformer_rating_kva * form.power_factor * form.safe_margin * 10) / 10;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setMsg(null);
    try {
      const updated = await api.saveSettings(form);
      setForm(updated);
      const [ov, sc] = await Promise.all([api.getOverview(), api.getSchedule()]);
      setOverview(ov);
      setSchedule(sc);
      setMsg({ tone: 'ok', text: 'Settings validated, saved, and applied to simulator.' });
    } catch (err) {
      setMsg({ tone: 'crit', text: err instanceof Error ? err.message : 'Validation error' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <MotionPage>
      <form onSubmit={(e) => void handleSave(e)} className="space-y-5 max-w-4xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-semibold text-text-0">
              Site & Model Settings
            </h1>
            <p className="text-xs text-text-1">
              All parameters represent configurable demo assumptions. Admin role required to save.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge
              tone={role === 'admin' ? 'ok' : 'warn'}
              label={role === 'admin' ? 'ADMIN ACCESS' : `ROLE: ${role.toUpperCase()} (READ ONLY)`}
            />
            <button
              type="submit"
              disabled={role !== 'admin' || saving}
              className="inline-flex items-center gap-1.5 rounded-sm bg-accent px-4 py-2 font-display text-xs font-semibold text-bg-0 hover:brightness-110 disabled:opacity-40 min-h-[44px]"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </div>

        {msg && <StatusBadge tone={msg.tone} label={msg.text} />}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <section className="panel-surface p-4 space-y-3 text-xs">
            <h2 className="font-display text-sm font-semibold text-text-0 border-b border-line pb-2">
              Electrical & Transformer Limits
            </h2>
            <label className="block space-y-1">
              <span className="font-mono text-text-2">Operating Mode</span>
              <select
                value={form.mode}
                onChange={(e) => setForm({ ...form, mode: e.target.value as SiteMode })}
                className="w-full rounded-sm border border-line bg-bg-0 px-3 py-2 font-mono text-text-0"
              >
                <option value="residential">Residential (500 kVA default)</option>
                <option value="it_park">IT Park (1500 kVA default)</option>
              </select>
            </label>
            <div className="grid grid-cols-3 gap-2">
              <label className="block space-y-1">
                <span className="font-mono text-text-2">Rating (kVA)</span>
                <input
                  type="number"
                  min={50}
                  max={10000}
                  value={form.transformer_rating_kva}
                  onChange={(e) =>
                    setForm({ ...form, transformer_rating_kva: Number(e.target.value) })
                  }
                  className="w-full rounded-sm border border-line bg-bg-0 px-2.5 py-2 font-mono text-text-0"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-mono text-text-2">Power Factor</span>
                <input
                  type="number"
                  step={0.01}
                  min={0.7}
                  max={1.0}
                  value={form.power_factor}
                  onChange={(e) => setForm({ ...form, power_factor: Number(e.target.value) })}
                  className="w-full rounded-sm border border-line bg-bg-0 px-2.5 py-2 font-mono text-text-0"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-mono text-text-2">Safe Margin</span>
                <input
                  type="number"
                  step={0.05}
                  min={0.3}
                  max={1.0}
                  value={form.safe_margin}
                  onChange={(e) => setForm({ ...form, safe_margin: Number(e.target.value) })}
                  className="w-full rounded-sm border border-line bg-bg-0 px-2.5 py-2 font-mono text-text-0"
                />
              </label>
            </div>
            <div className="rounded-sm border border-accent/30 bg-accent/10 px-3 py-2 font-mono text-accent">
              Computed safe_import_kW = {computedSafeKw} kW
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="font-mono text-text-2">AC Efficiency</span>
                <input
                  type="number"
                  step={0.01}
                  min={0.7}
                  max={1.0}
                  value={form.ac_efficiency}
                  onChange={(e) => setForm({ ...form, ac_efficiency: Number(e.target.value) })}
                  className="w-full rounded-sm border border-line bg-bg-0 px-2.5 py-2 font-mono text-text-0"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-mono text-text-2">DC Efficiency</span>
                <input
                  type="number"
                  step={0.01}
                  min={0.7}
                  max={1.0}
                  value={form.dc_efficiency}
                  onChange={(e) => setForm({ ...form, dc_efficiency: Number(e.target.value) })}
                  className="w-full rounded-sm border border-line bg-bg-0 px-2.5 py-2 font-mono text-text-0"
                />
              </label>
            </div>
          </section>

          <section className="panel-surface p-4 space-y-3 text-xs">
            <h2 className="font-display text-sm font-semibold text-text-0 border-b border-line pb-2">
              Tariff, Carbon & Simulation Seed
            </h2>
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="font-mono text-text-2">Currency</span>
                <input
                  value={form.currency}
                  onChange={(e) => setForm({ ...form, currency: e.target.value })}
                  className="w-full rounded-sm border border-line bg-bg-0 px-2.5 py-2 font-mono text-text-0"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-mono text-text-2">Random Seed</span>
                <input
                  type="number"
                  value={form.seed}
                  onChange={(e) => setForm({ ...form, seed: Number(e.target.value) })}
                  className="w-full rounded-sm border border-line bg-bg-0 px-2.5 py-2 font-mono text-text-0"
                />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="font-mono text-text-2">Grid Emission Factor (kg CO2e/kWh)</span>
              <input
                type="number"
                step={0.01}
                min={0}
                max={2}
                value={form.grid_emission_factor_kg_per_kwh}
                onChange={(e) =>
                  setForm({ ...form, grid_emission_factor_kg_per_kwh: Number(e.target.value) })
                }
                className="w-full rounded-sm border border-line bg-bg-0 px-2.5 py-2 font-mono text-text-0"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-mono text-text-2">Emission Factor Source</span>
              <input
                value={form.emission_factor_source}
                onChange={(e) => setForm({ ...form, emission_factor_source: e.target.value })}
                className="w-full rounded-sm border border-line bg-bg-0 px-2.5 py-2 font-mono text-text-0"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="font-mono text-text-2">Solar Array (kWp)</span>
                <input
                  type="number"
                  min={0}
                  max={2000}
                  value={form.solar_kwp}
                  onChange={(e) => setForm({ ...form, solar_kwp: Number(e.target.value) })}
                  className="w-full rounded-sm border border-line bg-bg-0 px-2.5 py-2 font-mono text-text-0"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-mono text-text-2">Battery (kWh)</span>
                <input
                  type="number"
                  min={0}
                  max={5000}
                  value={form.battery_kwh}
                  onChange={(e) => setForm({ ...form, battery_kwh: Number(e.target.value) })}
                  className="w-full rounded-sm border border-line bg-bg-0 px-2.5 py-2 font-mono text-text-0"
                />
              </label>
            </div>
          </section>
        </div>
      </form>
    </MotionPage>
  );
}
