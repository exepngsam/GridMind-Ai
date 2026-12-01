import { lazy, Suspense, useEffect, useState } from 'react';
import { Box, Layers } from 'lucide-react';
import { api } from '@/api/client';
import { StateNotice } from '@/components/EmptyErrorState';
import { SingleLineDiagram2D } from '@/components/SingleLineDiagram2D';
import { StatusBadge } from '@/components/StatusBadge';
import { formatKw, formatPct } from '@/lib/format';
import { isWebGLAvailable } from '@/lib/webgl';
import { MotionPage } from '@/motion/MotionPage';
import { useGridStore } from '@/store/useGridStore';
import { ThreeErrorBoundary } from '@/three/ThreeErrorBoundary';

const DigitalTwinCanvas = lazy(() =>
  import('@/three/DigitalTwinCanvas').then((m) => ({ default: m.DigitalTwinCanvas }))
);

export function DigitalTwinPage() {
  const overview = useGridStore((s) => s.overview);
  const role = useGridStore((s) => s.role);
  const reducedMotion = useGridStore((s) => s.reducedMotion);
  const selectedTwinId = useGridStore((s) => s.selectedTwinId);
  const setSelectedTwinId = useGridStore((s) => s.setSelectedTwinId);
  const setOverview = useGridStore((s) => s.setOverview);
  const setSchedule = useGridStore((s) => s.setSchedule);

  const isSmallScreen = typeof window !== 'undefined' && window.innerWidth < 768;
  const webglOk = isWebGLAvailable();

  const [viewMode, setViewMode] = useState<'3d' | '2d'>(webglOk && !isSmallScreen ? '3d' : '2d');
  const [downgradedMsg, setDowngradedMsg] = useState<string | null>(
    !webglOk ? 'WebGL unavailable — switched to 2D Single-Line Diagram.' : null
  );
  const [layers, setLayers] = useState({
    power: true,
    chargers: true,
    renewables: true,
    labels: true,
  });

  useEffect(() => {
    if (!selectedTwinId && overview) {
      setSelectedTwinId(overview.transformer.id);
    }
  }, [overview, selectedTwinId, setSelectedTwinId]);

  if (!overview) {
    return <StateNotice kind="loading" title="Loading Digital Twin..." />;
  }

  const selectedCharger = overview.chargers.find((c) => c.id === selectedTwinId);
  const selectedPanel = overview.panels.find((p) => p.id === selectedTwinId);

  async function triggerQuickScenario(id: string) {
    const res = await api.triggerScenario(id);
    setOverview(res.overview);
    setSchedule(res.schedule);
  }

  return (
    <MotionPage className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold text-text-0">Site Digital Twin</h1>
          <p className="text-xs text-text-1">
            Live spatial power distribution synchronized with the backend state store.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-sm border border-line bg-bg-1 p-0.5 font-mono text-xs">
            <button
              type="button"
              disabled={!webglOk}
              onClick={() => setViewMode('3d')}
              className={`px-3 py-1.5 rounded-xs ${
                viewMode === '3d' ? 'bg-accent text-bg-0 font-semibold' : 'text-text-1'
              } disabled:opacity-40`}
            >
              3D Scene
            </button>
            <button
              type="button"
              onClick={() => setViewMode('2d')}
              className={`px-3 py-1.5 rounded-xs ${
                viewMode === '2d' ? 'bg-accent text-bg-0 font-semibold' : 'text-text-1'
              }`}
            >
              2D Diagram
            </button>
          </div>
          <button
            type="button"
            disabled={role === 'viewer'}
            onClick={() => void triggerQuickScenario('sudden_arrivals')}
            className="rounded-sm border border-warn/50 bg-warn/10 px-3 py-1.5 font-mono text-xs text-warn hover:bg-warn/20 disabled:opacity-40 min-h-[38px]"
          >
            Trigger +30 EVs
          </button>
        </div>
      </div>

      {downgradedMsg && <StatusBadge tone="warn" label={downgradedMsg} />}

      {/* Layer Toggles */}
      <div className="panel-surface p-2.5 flex flex-wrap items-center gap-3 text-xs">
        <span className="inline-flex items-center gap-1.5 font-mono text-text-2 uppercase">
          <Layers className="h-3.5 w-3.5" aria-hidden="true" /> Layers:
        </span>
        {(['power', 'chargers', 'renewables', 'labels'] as const).map((k) => (
          <label key={k} className="inline-flex items-center gap-1.5 cursor-pointer font-mono">
            <input
              type="checkbox"
              checked={layers[k]}
              onChange={() => setLayers((prev) => ({ ...prev, [k]: !prev[k] }))}
              className="accent-cyan-400"
            />
            <span className="capitalize text-text-1">{k}</span>
          </label>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-9">
          {viewMode === '3d' && webglOk ? (
            <ThreeErrorBoundary
              onError={() => {
                setViewMode('2d');
                setDowngradedMsg('WebGL context unavailable — switched to 2D Single-Line Diagram.');
              }}
              fallback={
                <SingleLineDiagram2D
                  overview={overview}
                  selectedId={selectedTwinId}
                  onSelect={setSelectedTwinId}
                  showPowerLayer={layers.power}
                  showRenewablesLayer={layers.renewables}
                  showLabels={layers.labels}
                />
              }
            >
              <Suspense fallback={<StateNotice kind="loading" title="Loading 3D scene..." />}>
                <DigitalTwinCanvas
                  overview={overview}
                  selectedId={selectedTwinId}
                  onSelect={setSelectedTwinId}
                  showPowerLayer={layers.power}
                  showChargersLayer={layers.chargers}
                  showRenewablesLayer={layers.renewables}
                  showLabels={layers.labels}
                  reducedMotion={reducedMotion}
                  onFpsDrop={() => {
                    setViewMode('2d');
                    setDowngradedMsg('Measured FPS < 30 for 3s — switched to 2D fallback.');
                  }}
                />
              </Suspense>
            </ThreeErrorBoundary>
          ) : (
            <SingleLineDiagram2D
              overview={overview}
              selectedId={selectedTwinId}
              onSelect={setSelectedTwinId}
              showPowerLayer={layers.power}
              showRenewablesLayer={layers.renewables}
              showLabels={layers.labels}
            />
          )}
        </div>

        {/* Component Inspector */}
        <aside className="xl:col-span-3 panel-surface p-4 space-y-3">
          <div className="flex items-center gap-2 border-b border-line pb-2">
            <Box className="h-4 w-4 text-accent" aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold text-text-0">Component Inspector</h2>
          </div>

          {selectedCharger ? (
            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-text-2">Port</span>
                <span className="mono-data font-semibold text-text-0">{selectedCharger.label}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-text-2">Status</span>
                <StatusBadge
                  tone={
                    selectedCharger.status === 'faulted'
                      ? 'crit'
                      : selectedCharger.status === 'charging'
                        ? 'ok'
                        : 'neutral'
                  }
                  label={selectedCharger.status}
                />
              </div>
              <div className="flex justify-between">
                <span className="text-text-2">Power</span>
                <span className="mono-data text-accent">
                  {formatKw(selectedCharger.current_power_kw)} / {selectedCharger.max_kw} kW
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-text-2">Assigned EV</span>
                <span className="mono-data text-text-0">
                  {selectedCharger.assigned_ev_id ?? 'None'}
                </span>
              </div>
            </div>
          ) : selectedPanel ? (
            <div className="space-y-2 text-xs">
              <div className="font-semibold text-text-0">{selectedPanel.name}</div>
              <div className="flex justify-between">
                <span className="text-text-2">Load</span>
                <span className="mono-data text-accent">
                  {formatKw(selectedPanel.current_kw)} / {selectedPanel.max_kw} kW
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-text-2">Connected Ports</span>
                <span className="mono-data text-text-0">{selectedPanel.charger_ids.length}</span>
              </div>
            </div>
          ) : selectedTwinId === 'SOLAR' ? (
            <div className="space-y-2 text-xs">
              <div className="font-semibold text-ok">Rooftop Solar PV Array</div>
              <div className="flex justify-between">
                <span className="text-text-2">Capacity</span>
                <span className="mono-data">{overview.solar.capacity_kwp} kWp</span>
              </div>
              <div className="flex justify-between">
                <span className="text-text-2">Output Now</span>
                <span className="mono-data text-ok">+{formatKw(overview.solar_generation_kw)}</span>
              </div>
            </div>
          ) : selectedTwinId === 'BATTERY' ? (
            <div className="space-y-2 text-xs">
              <div className="font-semibold text-accent">BESS Storage</div>
              <div className="flex justify-between">
                <span className="text-text-2">SOC</span>
                <span className="mono-data">{formatPct(overview.battery.current_soc * 100)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-text-2">Power</span>
                <span className="mono-data">{formatKw(overview.battery_power_kw)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-text-2">Strategy</span>
                <span className="mono-data">{overview.battery.strategy}</span>
              </div>
            </div>
          ) : (
            <div className="space-y-2 text-xs">
              <div className="font-semibold text-text-0">{overview.transformer.name}</div>
              <div className="flex justify-between">
                <span className="text-text-2">Rating</span>
                <span className="mono-data">{overview.transformer.rating_kva} kVA</span>
              </div>
              <div className="flex justify-between">
                <span className="text-text-2">Safe Limit</span>
                <span className="mono-data text-accent">{formatKw(overview.safe_import_kw)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-text-2">Utilization</span>
                <span className="mono-data">{formatPct(overview.transformer_utilization_pct)}</span>
              </div>
            </div>
          )}
        </aside>
      </div>
    </MotionPage>
  );
}
