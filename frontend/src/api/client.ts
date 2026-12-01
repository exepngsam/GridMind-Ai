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
import { standaloneSim } from './standaloneSim';

const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') ?? '';
const PREFER_STANDALONE =
  !API_BASE &&
  typeof window !== 'undefined' &&
  window.location.hostname !== 'localhost' &&
  window.location.hostname !== '127.0.0.1';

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

async function requestJson<T>(url: string, init?: RequestInit, fallback?: () => T): Promise<T> {
  if (PREFER_STANDALONE && fallback) {
    return fallback();
  }
  const fullUrl = API_BASE ? `${API_BASE}${url}` : url;
  try {
    const res = await fetch(fullUrl, {
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
      ...init,
    });
    const ct = res.headers.get('content-type') ?? '';
    // On static hosts with SPA rewrites, /api/* returns HTML 200 or 404/405 -> fall back cleanly
    if (
      fallback &&
      (res.status === 404 ||
        res.status === 405 ||
        res.status >= 502 ||
        !ct.includes('application/json'))
    ) {
      return fallback();
    }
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
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (fallback) return fallback();
    throw err;
  }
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
  getOverview: (siteId = 'active') =>
    requestJson<SiteOverview>(`/api/v1/sites/${siteId}/overview`, undefined, () =>
      standaloneSim.getOverview()
    ),
  switchMode: (mode: SiteMode) =>
    requestJson<SiteOverview>(`/api/v1/sites/mode?mode=${mode}`, { method: 'POST' }, () =>
      standaloneSim.switchMode(mode)
    ),
  getSchedule: () =>
    requestJson<Schedule>('/api/v1/schedules/current', undefined, () =>
      standaloneSim.getSchedule()
    ),
  runOptimization: (weights?: ObjectiveWeights) =>
    requestJson<Schedule>(
      '/api/v1/optimization/run',
      {
        method: 'POST',
        body: JSON.stringify(weights ? { weights } : {}),
      },
      () => standaloneSim.getSchedule()
    ),
  getForecast: (horizon = 96, fallback?: string) =>
    requestJson<ForecastResponse>(
      `/api/v1/forecast?site_id=active&horizon=${horizon}${fallback ? `&fallback=${fallback}` : ''}`,
      undefined,
      () => standaloneSim.getForecast(horizon, fallback)
    ),
  updateCharger: (chargerId: string, status: ChargerStatus) =>
    requestJson<ChargerState>(
      `/api/v1/chargers/${chargerId}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      },
      () => standaloneSim.updateCharger(chargerId, status)
    ),
  updateEvPriority: (evId: string, priority: EVPriority) =>
    requestJson<EVState>(
      `/api/v1/evs/${evId}/priority`,
      {
        method: 'PATCH',
        body: JSON.stringify({ priority }),
      },
      () => standaloneSim.updateEvPriority(evId, priority)
    ),
  addEv: (payload: {
    label: string;
    battery_kwh: number;
    current_soc: number;
    target_soc: number;
    max_charge_kw: number;
    priority: EVPriority;
  }) =>
    requestJson<EVState>(
      '/api/v1/evs',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      () => standaloneSim.addEv(payload)
    ),
  startSim: (speed?: number) =>
    requestJson<{ sim_running: boolean; speed: number }>(
      `/api/v1/simulation/start${speed ? `?speed=${speed}` : ''}`,
      { method: 'POST' },
      () => standaloneSim.startSim(speed)
    ),
  pauseSim: () =>
    requestJson<{ sim_running: boolean; speed: number }>(
      '/api/v1/simulation/pause',
      { method: 'POST' },
      () => standaloneSim.pauseSim()
    ),
  resetSim: (mode?: SiteMode) =>
    requestJson<SiteOverview>(
      `/api/v1/simulation/reset${mode ? `?mode=${mode}` : ''}`,
      { method: 'POST' },
      () => standaloneSim.triggerScenario('reset').overview
    ),
  triggerScenario: (scenario: string) =>
    requestJson<{
      scenario: string;
      steps_trace: string[];
      overview: SiteOverview;
      schedule: Schedule;
    }>(
      '/api/v1/simulation/scenario',
      {
        method: 'POST',
        body: JSON.stringify({ scenario }),
      },
      () => standaloneSim.triggerScenario(scenario)
    ),
  ackEvent: (eventId: string) =>
    requestJson<{ acknowledged: boolean }>(
      `/api/v1/events/${eventId}/ack`,
      { method: 'POST' },
      () => standaloneSim.ackEvent(eventId)
    ),
  setBatteryStrategy: (strategy: BatteryStrategy) =>
    requestJson<BatteryState>(
      `/api/v1/energy/battery-strategy?strategy=${strategy}`,
      { method: 'POST' },
      () => standaloneSim.setBatteryStrategy(strategy)
    ),
  getAnalyticsCompare: () =>
    requestJson<{
      run_a: string;
      run_b: string;
      comparison: ComparisonMetrics;
      history: Array<Record<string, unknown>>;
    }>('/api/v1/analytics/compare', undefined, () => ({
      run_a: 'Baseline Uncoordinated',
      run_b: 'GRIDMIND Validated LP',
      comparison: standaloneSim.getOverview().comparison,
      history: [],
    })),
  getSettings: () =>
    requestJson<SiteSettings>('/api/v1/settings', undefined, () => standaloneSim.getSettings()),
  saveSettings: (settings: SiteSettings) =>
    requestJson<SiteSettings>(
      '/api/v1/settings',
      {
        method: 'PUT',
        body: JSON.stringify(settings),
      },
      () => standaloneSim.saveSettings(settings)
    ),
  queryCopilot: (query: string, role: UserRole) =>
    requestJson<CopilotResponse>(
      '/api/v1/copilot/query',
      {
        method: 'POST',
        body: JSON.stringify({ query, role }),
      },
      () => standaloneSim.queryCopilot(query)
    ),
};
