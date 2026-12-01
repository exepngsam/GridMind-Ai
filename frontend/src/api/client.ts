import {
  BatteryState,
  BatteryStrategy,
  ChargerState,
  ChargerStatus,
  ComparisonMetrics,
  EVPriority,
  EVState,
  ForecastResponse,
  Schedule,
  SiteMode,
  SiteOverview,
  UserRole,
} from '@/store/useGridStore';

export interface ApiErrorShape {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

export class ApiError extends Error {
  code: string;
  details?: Record<string, unknown>;

  constructor(shape: ApiErrorShape) {
    super(shape.message);
    this.code = shape.code;
    this.details = shape.details;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    let err: ApiErrorShape = { code: `HTTP_${res.status}`, message: res.statusText };
    try {
      const body = await res.json();
      if (body && typeof body.message === 'string') {
        err = body;
      }
    } catch {
      // ignore non-json
    }
    throw new ApiError(err);
  }
  return (await res.json()) as T;
}

export interface TariffBand {
  start_hour: number;
  end_hour: number;
  rate_per_kwh: number;
  label: string;
}

export interface ObjectiveWeights {
  energy_cost: number;
  peak_demand: number;
  unmet_energy: number;
  fairness: number;
  carbon: number;
}

export interface SiteSettings {
  site_id: string;
  mode: SiteMode;
  transformer_rating_kva: number;
  power_factor: number;
  safe_margin: number;
  ac_efficiency: number;
  dc_efficiency: number;
  currency: string;
  tariff: TariffBand[];
  grid_emission_factor_kg_per_kwh: number;
  emission_factor_source: string;
  seed: number;
  solar_kwp: number;
  battery_kwh: number;
  battery_max_kw: number;
  battery_strategy: BatteryStrategy;
  speed: number;
  weights: ObjectiveWeights;
  notifications_enabled: boolean;
}

export interface CopilotResponse {
  answer: string;
  citations: string[];
  mode: 'llm_tool_calling' | 'deterministic_intent_matcher';
  tools_called: string[];
  proposed_action: {
    action_type: 'run_optimization' | 'trigger_scenario';
    label: string;
    payload: Record<string, string>;
  } | null;
}

export const api = {
  getOverview: (siteId = 'active') => requestJson<SiteOverview>(`/api/v1/sites/${siteId}/overview`),
  switchMode: (mode: SiteMode) =>
    requestJson<SiteOverview>(`/api/v1/sites/mode?mode=${mode}`, { method: 'POST' }),
  getSchedule: () => requestJson<Schedule>('/api/v1/schedules/current'),
  runOptimization: (weights?: ObjectiveWeights) =>
    requestJson<Schedule>('/api/v1/optimization/run', {
      method: 'POST',
      body: JSON.stringify(weights ? { weights } : {}),
    }),
  getForecast: (horizon = 96, fallback?: string) =>
    requestJson<ForecastResponse>(
      `/api/v1/forecast?site_id=active&horizon=${horizon}${fallback ? `&fallback=${fallback}` : ''}`
    ),
  updateCharger: (chargerId: string, status: ChargerStatus) =>
    requestJson<ChargerState>(`/api/v1/chargers/${chargerId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  updateEvPriority: (evId: string, priority: EVPriority) =>
    requestJson<EVState>(`/api/v1/evs/${evId}/priority`, {
      method: 'PATCH',
      body: JSON.stringify({ priority }),
    }),
  addEv: (payload: {
    label: string;
    battery_kwh: number;
    current_soc: number;
    target_soc: number;
    max_charge_kw: number;
    priority: EVPriority;
  }) =>
    requestJson<EVState>('/api/v1/evs', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  startSim: (speed?: number) =>
    requestJson<{ sim_running: boolean; speed: number }>(
      `/api/v1/simulation/start${speed ? `?speed=${speed}` : ''}`,
      { method: 'POST' }
    ),
  pauseSim: () =>
    requestJson<{ sim_running: boolean; speed: number }>('/api/v1/simulation/pause', {
      method: 'POST',
    }),
  resetSim: (mode?: SiteMode) =>
    requestJson<SiteOverview>(`/api/v1/simulation/reset${mode ? `?mode=${mode}` : ''}`, {
      method: 'POST',
    }),
  triggerScenario: (scenario: string) =>
    requestJson<{
      scenario: string;
      steps_trace: string[];
      overview: SiteOverview;
      schedule: Schedule;
    }>('/api/v1/simulation/scenario', {
      method: 'POST',
      body: JSON.stringify({ scenario }),
    }),
  ackEvent: (eventId: string) =>
    requestJson<{ acknowledged: boolean }>(`/api/v1/events/${eventId}/ack`, { method: 'POST' }),
  setBatteryStrategy: (strategy: BatteryStrategy) =>
    requestJson<BatteryState>(`/api/v1/energy/battery-strategy?strategy=${strategy}`, {
      method: 'POST',
    }),
  getAnalyticsCompare: () =>
    requestJson<{
      run_a: string;
      run_b: string;
      comparison: ComparisonMetrics;
      history: Array<Record<string, unknown>>;
    }>('/api/v1/analytics/compare'),
  getSettings: () => requestJson<SiteSettings>('/api/v1/settings'),
  saveSettings: (settings: SiteSettings) =>
    requestJson<SiteSettings>('/api/v1/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),
  queryCopilot: (query: string, role: UserRole) =>
    requestJson<CopilotResponse>('/api/v1/copilot/query', {
      method: 'POST',
      body: JSON.stringify({ query, role }),
    }),
};
