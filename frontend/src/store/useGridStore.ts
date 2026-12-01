import { create } from 'zustand';

export type UserRole = 'viewer' | 'operator' | 'admin';
export type SiteMode = 'residential' | 'it_park';
export type WsStatus = 'connecting' | 'connected' | 'offline';
export type ChargerStatus = 'available' | 'charging' | 'faulted' | 'offline';
export type EVPriority = 'normal' | 'high' | 'critical';
export type BatteryStrategy =
  | 'self_consumption'
  | 'peak_shaving'
  | 'tariff_arbitrage'
  | 'backup_reserve';

export interface TransformerState {
  id: string;
  name: string;
  rating_kva: number;
  power_factor: number;
  safe_margin: number;
  safe_import_kw: number;
  current_load_kw: number;
  utilization_pct: number;
  status: 'ok' | 'warn' | 'crit';
}

export interface DistributionPanelState {
  id: string;
  name: string;
  max_kw: number;
  current_kw: number;
  charger_ids: string[];
}

export interface ChargerState {
  id: string;
  panel_id: string;
  label: string;
  charger_type: 'AC' | 'DC';
  max_kw: number;
  efficiency: number;
  status: ChargerStatus;
  current_power_kw: number;
  expected_power_kw: number;
  assigned_ev_id: string | null;
  anomaly_score: number;
  position: [number, number, number];
}

export interface EVState {
  id: string;
  label: string;
  charger_id: string | null;
  battery_kwh: number;
  current_soc: number;
  target_soc: number;
  max_charge_kw: number;
  arrival_interval: number;
  departure_interval: number;
  priority: EVPriority;
  delivered_kwh: number;
  requested_kwh: number;
  scheduled_power_kw: number;
  eta_intervals: number | null;
  delay_reason: string | null;
  v2g_enabled: boolean;
}

export interface SolarState {
  capacity_kwp: number;
  current_generation_kw: number;
  irradiance_profile: number[];
}

export interface BatteryState {
  capacity_kwh: number;
  max_charge_kw: number;
  max_discharge_kw: number;
  min_soc: number;
  max_soc: number;
  current_soc: number;
  round_trip_efficiency: number;
  current_power_kw: number;
  strategy: BatteryStrategy;
}

export interface SimEvent {
  id: string;
  timestamp: string;
  interval_idx: number;
  agent: string;
  severity: 'info' | 'warn' | 'crit';
  title: string;
  detail: string;
  acknowledged: boolean;
}

export interface LiveTelemetrySample {
  timestamp_label: string;
  building_load_kw: number;
  ev_load_kw: number;
  solar_generation_kw: number;
  battery_power_kw: number;
  grid_import_kw: number;
  safe_import_kw: number;
}

export interface ComparisonMetrics {
  baseline_peak_kw: number;
  optimized_peak_kw: number;
  peak_reduction_kw: number;
  peak_reduction_pct: number;
  baseline_cost: number;
  optimized_cost: number;
  cost_savings: number;
  cost_savings_pct: number;
  baseline_delivered_pct: number;
  optimized_delivered_pct: number;
  baseline_fairness: number;
  optimized_fairness: number;
  baseline_overloads: number;
  optimized_overloads: number;
  currency: string;
  estimated_carbon_kg_baseline: number;
  estimated_carbon_kg_optimized: number;
  emission_factor_source: string;
}

export interface SiteOverview {
  site_id: string;
  site_name: string;
  mode: SiteMode;
  scale_assumptions: string;
  simulated_badge: string;
  sim_running: boolean;
  speed: number;
  current_interval: number;
  sim_clock_label: string;
  grid_outage: boolean;
  capacity_factor: number;
  active_scenario: string;
  scenario_step: string;
  evs_present: number;
  active_sessions: number;
  building_load_kw: number;
  ev_load_kw: number;
  solar_generation_kw: number;
  battery_power_kw: number;
  grid_import_kw: number;
  safe_import_kw: number;
  transformer_utilization_pct: number;
  renewable_share_pct: number;
  cost_today: number;
  currency: string;
  estimated_carbon_today_kg: number;
  system_status: 'nominal' | 'warning' | 'critical' | 'outage';
  transformer: TransformerState;
  panels: DistributionPanelState[];
  solar: SolarState;
  battery: BatteryState;
  chargers: ChargerState[];
  evs: EVState[];
  events: SimEvent[];
  live_samples: LiveTelemetrySample[];
  comparison: ComparisonMetrics;
  forecast_mode: 'xgboost_ml' | 'seasonal_naive_baseline' | 'conservative_p90_fallback';
}

export interface ScheduleInterval {
  interval_idx: number;
  timestamp_label: string;
  building_load_kw: number;
  solar_generation_kw: number;
  battery_charge_kw: number;
  battery_discharge_kw: number;
  ev_charging_kw: number;
  grid_import_kw: number;
  safe_import_kw: number;
  transformer_utilization_pct: number;
  ev_allocations: Record<string, number>;
  charger_allocations: Record<string, number>;
}

export interface ValidationResult {
  approved: boolean;
  violations: string[];
  checked_at: string;
}

export interface UnmetEVRecord {
  ev_id: string;
  label: string;
  delivered_kwh: number;
  requested_kwh: number;
  shortfall_kwh: number;
  reason: string;
}

export interface ScheduleExplanation {
  solver_used: 'ortools_glop' | 'greedy_edf_fallback' | 'safe_equal_share';
  solve_time_ms: number;
  binding_constraints: string[];
  peak_baseline_kw: number;
  peak_optimized_kw: number;
  peak_shaved_kw: number;
  jains_fairness_index: number;
  unmet_evs: UnmetEVRecord[];
}

export interface Schedule {
  id: string;
  site_id: string;
  created_at: string;
  horizon_intervals: number;
  grid_outage: boolean;
  intervals: ScheduleInterval[];
  explanation: ScheduleExplanation;
  validation: ValidationResult;
}

export interface ForecastPoint {
  interval_idx: number;
  timestamp_label: string;
  predicted_building_kw: number;
  p10_building_kw: number;
  p90_building_kw: number;
  predicted_ev_kw: number;
  predicted_total_kw: number;
  p10_total_kw: number;
  p90_total_kw: number;
  actual_total_kw: number | null;
  safe_import_kw: number;
  is_peak_window: boolean;
}

export interface ForecastResponse {
  site_id: string;
  horizon_intervals: number;
  model_type: 'xgboost_ml' | 'seasonal_naive_baseline' | 'conservative_p90_fallback';
  training_label: string;
  mae_kw: number;
  mape_pct: number;
  baseline_mae_kw: number;
  baseline_mape_pct: number;
  fallback_reason: string | null;
  points: ForecastPoint[];
}

interface GridState {
  overview: SiteOverview | null;
  schedule: Schedule | null;
  forecast: ForecastResponse | null;
  wsStatus: WsStatus;
  role: UserRole;
  reducedMotion: boolean;
  startupDone: boolean;
  selectedTwinId: string | null;
  lastError: string | null;
  setOverview: (overview: SiteOverview) => void;
  applyDelta: (delta: Partial<SiteOverview>) => void;
  setSchedule: (schedule: Schedule) => void;
  setForecast: (forecast: ForecastResponse) => void;
  setWsStatus: (status: WsStatus) => void;
  setRole: (role: UserRole) => void;
  toggleReducedMotion: () => void;
  setStartupDone: () => void;
  setSelectedTwinId: (id: string | null) => void;
  setLastError: (err: string | null) => void;
}

const prefersReduced =
  typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;

const initialStartupDone =
  typeof window !== 'undefined' && window.sessionStorage
    ? window.sessionStorage.getItem('gridmind_startup_seen') === '1'
    : true;

export const useGridStore = create<GridState>((set) => ({
  overview: null,
  schedule: null,
  forecast: null,
  wsStatus: 'connecting',
  role: 'operator',
  reducedMotion: prefersReduced,
  startupDone: initialStartupDone,
  selectedTwinId: null,
  lastError: null,

  setOverview: (overview) => set({ overview, lastError: null }),
  applyDelta: (delta) =>
    set((state) => ({
      overview: state.overview ? { ...state.overview, ...delta } : state.overview,
    })),
  setSchedule: (schedule) => set({ schedule }),
  setForecast: (forecast) => set({ forecast }),
  setWsStatus: (wsStatus) => set({ wsStatus }),
  setRole: (role) => set({ role }),
  toggleReducedMotion: () =>
    set((state) => {
      const next = !state.reducedMotion;
      if (typeof document !== 'undefined') {
        document.documentElement.setAttribute('data-reduced-motion', String(next));
      }
      return { reducedMotion: next };
    }),
  setStartupDone: () => {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem('gridmind_startup_seen', '1');
    }
    set({ startupDone: true });
  },
  setSelectedTwinId: (selectedTwinId) => set({ selectedTwinId }),
  setLastError: (lastError) => set({ lastError }),
}));
