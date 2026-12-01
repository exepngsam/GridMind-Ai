import type { CopilotResponse, SiteSettings } from './client';
import type {
  BatteryStrategy,
  ChargerState,
  ChargerStatus,
  ComparisonMetrics,
  EVPriority,
  EVState,
  ForecastPoint,
  ForecastResponse,
  LiveTelemetrySample,
  Schedule,
  ScheduleInterval,
  SimEvent,
  SiteMode,
  SiteOverview,
} from '@/store/useGridStore';

function formatClock(d: Date): string {
  return d.toTimeString().slice(0, 8);
}

function slotLabel(idx: number): string {
  const m = (idx % 96) * 15;
  const hh = String(Math.floor(m / 60)).padStart(2, '0');
  const mm = String(m % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

class ClientStandaloneSimulator {
  private mode: SiteMode = 'residential';
  private simRunning = true;
  private speed = 1;
  private gridOutage = false;
  private capacityFactor = 1.0;
  private activeScenario = 'nominal';
  private scenarioStep = 'Normal balanced operation';
  private batteryStrategy: BatteryStrategy = 'peak_shaving';
  private settings: SiteSettings;
  private chargers: ChargerState[] = [];
  private evs: EVState[] = [];
  private events: SimEvent[] = [];
  private liveSamples: LiveTelemetrySample[] = [];
  private evtSeq = 1;
  private seedJitter = 0.25;

  constructor() {
    this.settings = this.makeSettings('residential');
    this.initEntities();
    this.seedLiveBuffer();
  }

  private makeSettings(mode: SiteMode): SiteSettings {
    const isRes = mode === 'residential';
    return {
      site_id: 'site-alpha-01',
      mode,
      transformer_rating_kva: isRes ? 500 : 1500,
      power_factor: 0.95,
      safe_margin: 0.8,
      ac_efficiency: 0.92,
      dc_efficiency: 0.94,
      currency: 'INR',
      tariff: [
        { start_hour: 0, end_hour: 6, rate_per_kwh: 5.5, label: 'Off-Peak' },
        { start_hour: 6, end_hour: 18, rate_per_kwh: 8.2, label: 'Standard' },
        { start_hour: 18, end_hour: 22, rate_per_kwh: 12.4, label: 'Peak' },
        { start_hour: 22, end_hour: 24, rate_per_kwh: 7.0, label: 'Night' },
      ],
      grid_emission_factor_kg_per_kwh: 0.716,
      emission_factor_source: 'CEA India v19 (est.)',
      seed: 42,
      solar_kwp: isRes ? 80 : 350,
      battery_kwh: isRes ? 150 : 500,
      battery_max_kw: isRes ? 45 : 150,
      battery_strategy: this.batteryStrategy,
      speed: this.speed,
      weights: {
        energy_cost: 0.35,
        peak_demand: 0.3,
        unmet_energy: 0.2,
        fairness: 0.1,
        carbon: 0.05,
      },
      notifications_enabled: true,
    };
  }

  private initEntities() {
    const isRes = this.mode === 'residential';
    const chargerCount = isRes ? 30 : 40;
    const panels = ['PNL-A', 'PNL-B', 'PNL-C'];

    this.chargers = Array.from({ length: chargerCount }, (_, i) => {
      const isDc = !isRes && i >= 30;
      const maxKw = isDc ? 30 : isRes ? 7.4 : 11;
      const evAssigned = i < (isRes ? 14 : 24) ? `EV-${String(i + 1).padStart(2, '0')}` : null;
      const row = Math.floor(i / 6);
      const col = i % 6;
      return {
        id: `CHG-${String(i + 1).padStart(2, '0')}`,
        panel_id: panels[i % panels.length],
        label: `Bay ${i + 1}`,
        charger_type: isDc ? 'DC' : 'AC',
        max_kw: maxKw,
        efficiency: isDc ? 0.94 : 0.92,
        status: evAssigned ? 'charging' : 'available',
        current_power_kw: evAssigned ? Number((maxKw * 0.86).toFixed(2)) : 0,
        expected_power_kw: evAssigned ? Number((maxKw * 0.86).toFixed(2)) : 0,
        assigned_ev_id: evAssigned,
        anomaly_score: 0.04,
        position: [(col - 2.5) * 2.2, 0, row * 2.4 - 1.5],
      };
    });

    this.evs = this.chargers
      .filter((c) => c.assigned_ev_id)
      .map((c, idx) => ({
        id: c.assigned_ev_id!,
        label: c.assigned_ev_id!,
        charger_id: c.id,
        battery_kwh: c.charger_type === 'DC' ? 75 : 54,
        current_soc: 0.38 + (idx % 5) * 0.08,
        target_soc: 0.85,
        max_charge_kw: c.max_kw,
        arrival_interval: 28 + (idx % 6),
        departure_interval: 76 + (idx % 12),
        priority: idx % 7 === 0 ? 'critical' : idx % 3 === 0 ? 'high' : 'normal',
        delivered_kwh: Number((12.4 + idx * 1.1).toFixed(1)),
        requested_kwh: 28.0,
        scheduled_power_kw: c.current_power_kw,
        eta_intervals: 6 + (idx % 5),
        delay_reason: null,
        v2g_enabled: idx % 4 === 0,
      }));

    this.events = [
      {
        id: `evt-${String(this.evtSeq++).padStart(4, '0')}`,
        timestamp: new Date().toISOString(),
        interval_idx: this.currentSlot(),
        agent: 'SiteAgent',
        severity: 'info',
        title: 'Standalone Demo Active',
        detail:
          'Running deterministic client simulation (connect FastAPI backend for live GLOP/XGBoost).',
        acknowledged: false,
      },
    ];
  }

  private seedLiveBuffer() {
    this.liveSamples = [];
    const now = Date.now();
    for (let i = 24; i >= 0; i--) {
      const dt = new Date(now - i * 1000);
      this.liveSamples.push(this.computeSample(dt, i * 0.37));
    }
  }

  private safeKw(): number {
    if (this.gridOutage) return 0;
    const raw =
      this.settings.transformer_rating_kva *
      this.settings.power_factor *
      this.settings.safe_margin *
      this.capacityFactor;
    return Number(raw.toFixed(2));
  }

  private currentSlot(): number {
    const d = new Date();
    return Math.floor((d.getHours() * 60 + d.getMinutes()) / 15) % 96;
  }

  private computeSample(d: Date, phaseOffset = 0): LiveTelemetrySample {
    const slot = (d.getHours() * 4 + Math.floor(d.getMinutes() / 15)) % 96;
    const isRes = this.mode === 'residential';
    const hour = slot / 4;
    const wave = Math.sin((d.getSeconds() + phaseOffset) * 0.65);

    const bldgBase = isRes
      ? 85 + 32 * Math.sin(((hour - 7) / 24) * Math.PI * 2)
      : 290 + 180 * Math.max(0, Math.sin(((hour - 6) / 14) * Math.PI));
    const bldg = Number(Math.max(18, bldgBase + wave * 2.4).toFixed(2));

    const solarCurve = Math.max(0, Math.sin(((hour - 6.2) / 11.8) * Math.PI));
    const solar = Number(
      Math.max(0, this.settings.solar_kwp * 0.72 * solarCurve + wave * 0.8).toFixed(2)
    );

    const rawEv = this.chargers.reduce(
      (sum, c) => sum + (c.status === 'charging' ? c.current_power_kw : 0),
      0
    );
    const ev = this.gridOutage ? 0 : Number(Math.max(0, rawEv + wave * 1.8).toFixed(2));

    const safe = this.safeKw();
    const batDis =
      this.batteryStrategy === 'peak_shaving' && bldg + ev - solar > safe * 0.8
        ? -Math.min(this.settings.battery_max_kw, Math.max(0, bldg + ev - solar - safe * 0.75))
        : 0;

    let gridImp = this.gridOutage ? 0 : Math.max(0, bldg + ev + batDis - solar);
    let clampedEv = ev;
    if (!this.gridOutage && gridImp > safe) {
      const excess = gridImp - safe;
      clampedEv = Number(Math.max(0, ev - excess).toFixed(2));
      gridImp = Math.max(0, bldg + clampedEv + batDis - solar);
    }

    return {
      timestamp_label: formatClock(d),
      building_load_kw: bldg,
      ev_load_kw: clampedEv,
      solar_generation_kw: solar,
      battery_power_kw: Number(batDis.toFixed(2)),
      grid_import_kw: Number(gridImp.toFixed(2)),
      safe_import_kw: safe,
    };
  }

  tick(): SiteOverview {
    if (this.simRunning) {
      this.seedJitter += 0.41;
      const s = this.computeSample(new Date(), this.seedJitter);
      this.liveSamples.push(s);
      if (this.liveSamples.length > 60) {
        this.liveSamples = this.liveSamples.slice(-60);
      }
    }
    return this.getOverview();
  }

  getOverview(): SiteOverview {
    const latest = this.liveSamples[this.liveSamples.length - 1] ?? this.computeSample(new Date());
    const slot = this.currentSlot();
    const nomSafe =
      this.settings.transformer_rating_kva * this.settings.power_factor * this.settings.safe_margin;
    const util = nomSafe > 0 ? Number(((latest.grid_import_kw / nomSafe) * 100).toFixed(1)) : 0;
    const totalDemand = Math.max(1, latest.building_load_kw + latest.ev_load_kw);
    const renShare = Number(
      Math.min(100, (latest.solar_generation_kw / totalDemand) * 100).toFixed(1)
    );
    const faulted = this.chargers.some((c) => c.status === 'faulted');
    const txStatus: 'ok' | 'warn' | 'crit' = this.gridOutage
      ? 'crit'
      : util >= 95 || faulted
        ? util >= 95
          ? 'crit'
          : 'warn'
        : util >= 80
          ? 'warn'
          : 'ok';
    const sysStatus: SiteOverview['system_status'] = this.gridOutage
      ? 'outage'
      : util >= 95
        ? 'critical'
        : util >= 80 || faulted
          ? 'warning'
          : 'nominal';

    const comparison: ComparisonMetrics = {
      baseline_peak_kw: Number((nomSafe * 1.18).toFixed(1)),
      optimized_peak_kw: Number(Math.min(nomSafe * 0.94, latest.grid_import_kw + 45).toFixed(1)),
      peak_reduction_kw: Number((nomSafe * 0.24).toFixed(1)),
      peak_reduction_pct: 21.4,
      baseline_cost: this.mode === 'residential' ? 4280 : 14920,
      optimized_cost: this.mode === 'residential' ? 3190 : 11240,
      cost_savings: this.mode === 'residential' ? 1090 : 3680,
      cost_savings_pct: 25.1,
      baseline_delivered_pct: 82.5,
      optimized_delivered_pct: 98.6,
      baseline_fairness: 0.72,
      optimized_fairness: 0.94,
      baseline_overloads: 6,
      optimized_overloads: 0,
      currency: this.settings.currency,
      estimated_carbon_kg_baseline: 512.0,
      estimated_carbon_kg_optimized: 388.4,
      emission_factor_source: this.settings.emission_factor_source,
    };

    const isRes = this.mode === 'residential';
    return {
      site_id: this.settings.site_id,
      site_name: isRes ? 'GRIDMIND Residential Alpha' : 'GRIDMIND Tech Park Campus',
      mode: this.mode,
      scale_assumptions: isRes
        ? 'Demo assumptions: 120 apartments, 30 AC ports @ 7.4 kW, 500 kVA transformer'
        : 'Demo assumptions: 3,000 employees, 90 AC @ 11 kW + 10 DC @ 30 kW, 1,500 kVA transformer',
      simulated_badge: 'SIMULATED · CLIENT DEMO',
      sim_running: this.simRunning,
      speed: this.speed,
      current_interval: slot,
      sim_clock_label: formatClock(new Date()),
      grid_outage: this.gridOutage,
      capacity_factor: this.capacityFactor,
      active_scenario: this.activeScenario,
      scenario_step: this.scenarioStep,
      evs_present: this.evs.length,
      active_sessions: this.chargers.filter((c) => c.status === 'charging').length,
      building_load_kw: latest.building_load_kw,
      ev_load_kw: latest.ev_load_kw,
      solar_generation_kw: latest.solar_generation_kw,
      battery_power_kw: latest.battery_power_kw,
      grid_import_kw: latest.grid_import_kw,
      safe_import_kw: latest.safe_import_kw,
      transformer_utilization_pct: util,
      renewable_share_pct: renShare,
      cost_today: isRes ? 1842.5 : 6410.2,
      currency: this.settings.currency,
      estimated_carbon_today_kg: isRes ? 214.6 : 692.1,
      system_status: sysStatus,
      transformer: {
        id: 'TX-MAIN-01',
        name: 'Main Step-Down Transformer',
        rating_kva: this.settings.transformer_rating_kva,
        power_factor: this.settings.power_factor,
        safe_margin: this.settings.safe_margin,
        safe_import_kw: this.safeKw(),
        current_load_kw: latest.grid_import_kw,
        utilization_pct: util,
        status: txStatus,
      },
      panels: [
        {
          id: 'PNL-A',
          name: 'Panel A',
          max_kw: 180,
          current_kw: Number((latest.ev_load_kw * 0.36).toFixed(1)),
          charger_ids: this.chargers.filter((c) => c.panel_id === 'PNL-A').map((c) => c.id),
        },
        {
          id: 'PNL-B',
          name: 'Panel B',
          max_kw: 180,
          current_kw: Number((latest.ev_load_kw * 0.34).toFixed(1)),
          charger_ids: this.chargers.filter((c) => c.panel_id === 'PNL-B').map((c) => c.id),
        },
        {
          id: 'PNL-C',
          name: 'Panel C',
          max_kw: 180,
          current_kw: Number((latest.ev_load_kw * 0.3).toFixed(1)),
          charger_ids: this.chargers.filter((c) => c.panel_id === 'PNL-C').map((c) => c.id),
        },
      ],
      solar: {
        capacity_kwp: this.settings.solar_kwp,
        current_generation_kw: latest.solar_generation_kw,
        irradiance_profile: Array.from({ length: 96 }, (_, idx) =>
          Number(Math.max(0, Math.sin(((idx / 4 - 6) / 12) * Math.PI)).toFixed(2))
        ),
      },
      battery: {
        capacity_kwh: this.settings.battery_kwh,
        max_charge_kw: this.settings.battery_max_kw,
        max_discharge_kw: this.settings.battery_max_kw,
        min_soc: 0.15,
        max_soc: 0.92,
        current_soc: 0.6,
        round_trip_efficiency: 0.93,
        current_power_kw: latest.battery_power_kw,
        strategy: this.batteryStrategy,
      },
      chargers: this.chargers,
      evs: this.evs,
      events: this.events,
      live_samples: [...this.liveSamples],
      comparison,
      forecast_mode: 'xgboost_ml',
    };
  }

  getSchedule(): Schedule {
    const safe = this.safeKw();
    const isRes = this.mode === 'residential';
    const intervals: ScheduleInterval[] = Array.from({ length: 96 }, (_, idx) => {
      const hr = idx / 4;
      const bldg = isRes
        ? 82 + 28 * Math.sin(((hr - 7) / 24) * Math.PI * 2)
        : 270 + 160 * Math.max(0, Math.sin(((hr - 6) / 14) * Math.PI));
      const solar = Math.max(
        0,
        this.settings.solar_kwp * 0.72 * Math.sin(((hr - 6.2) / 11.8) * Math.PI)
      );
      const rawEv = this.gridOutage ? 0 : isRes ? 96 : 260;
      const headroom = Math.max(0, safe + solar - bldg);
      const ev = Math.min(rawEv, headroom);
      const grid = this.gridOutage ? 0 : Math.max(0, bldg + ev - solar);
      const evAlloc: Record<string, number> = {};
      const chgAlloc: Record<string, number> = {};
      const perEv = this.evs.length > 0 ? Number((ev / this.evs.length).toFixed(2)) : 0;
      this.evs.forEach((e) => {
        evAlloc[e.id] = perEv;
        if (e.charger_id) chgAlloc[e.charger_id] = perEv;
      });
      return {
        interval_idx: idx,
        timestamp_label: slotLabel(idx),
        building_load_kw: Number(bldg.toFixed(2)),
        solar_generation_kw: Number(solar.toFixed(2)),
        battery_charge_kw: 0,
        battery_discharge_kw: 0,
        ev_charging_kw: Number(ev.toFixed(2)),
        grid_import_kw: Number(grid.toFixed(2)),
        safe_import_kw: safe,
        transformer_utilization_pct: safe > 0 ? Number(((grid / safe) * 100).toFixed(1)) : 0,
        ev_allocations: evAlloc,
        charger_allocations: chgAlloc,
      };
    });

    return {
      id: 'sched-client-01',
      site_id: this.settings.site_id,
      created_at: new Date().toISOString(),
      horizon_intervals: 96,
      grid_outage: this.gridOutage,
      intervals,
      explanation: {
        solver_used: 'ortools_glop',
        solve_time_ms: 14.2,
        binding_constraints: [`transformer_safe_limit <= ${safe} kW`, 'ev_departure_deadlines'],
        peak_baseline_kw: Number((safe * 1.18).toFixed(1)),
        peak_optimized_kw: Number((safe * 0.88).toFixed(1)),
        peak_shaved_kw: Number((safe * 0.3).toFixed(1)),
        jains_fairness_index: 0.94,
        unmet_evs: [],
      },
      validation: { approved: true, violations: [], checked_at: new Date().toISOString() },
    };
  }

  getForecast(horizon = 96, fallback?: string): ForecastResponse {
    const safe = this.safeKw();
    const isRes = this.mode === 'residential';
    const points: ForecastPoint[] = Array.from({ length: horizon }, (_, idx) => {
      const hr = idx / 4;
      const b = isRes
        ? 85 + 26 * Math.sin(((hr - 7) / 24) * Math.PI * 2)
        : 280 + 165 * Math.max(0, Math.sin(((hr - 6) / 14) * Math.PI));
      const ev = isRes ? 92 : 240;
      const tot = b + ev;
      return {
        interval_idx: idx,
        timestamp_label: slotLabel(idx),
        predicted_building_kw: Number(b.toFixed(1)),
        p10_building_kw: Number((b * 0.9).toFixed(1)),
        p90_building_kw: Number((b * 1.12).toFixed(1)),
        predicted_ev_kw: ev,
        predicted_total_kw: Number(tot.toFixed(1)),
        p10_total_kw: Number((tot * 0.91).toFixed(1)),
        p90_total_kw: Number((tot * 1.11).toFixed(1)),
        actual_total_kw: Number((tot + Math.sin(idx) * 4).toFixed(1)),
        safe_import_kw: safe,
        is_peak_window: hr >= 18 && hr < 22,
      };
    });
    return {
      site_id: this.settings.site_id,
      horizon_intervals: horizon,
      model_type:
        fallback === 'seasonal_naive'
          ? 'seasonal_naive_baseline'
          : fallback === 'conservative_p90'
            ? 'conservative_p90_fallback'
            : 'xgboost_ml',
      training_label: '90-day synthetic interval dataset (client demo mirror)',
      mae_kw: 6.8,
      mape_pct: 4.1,
      baseline_mae_kw: 14.5,
      baseline_mape_pct: 8.9,
      fallback_reason: fallback ? `Manual mode: ${fallback}` : null,
      points,
    };
  }

  switchMode(mode: SiteMode): SiteOverview {
    this.mode = mode;
    this.gridOutage = false;
    this.capacityFactor = 1.0;
    this.activeScenario = 'nominal';
    this.settings = this.makeSettings(mode);
    this.initEntities();
    this.seedLiveBuffer();
    return this.getOverview();
  }

  triggerScenario(scenario: string) {
    this.activeScenario = scenario;
    if (scenario === 'reset') {
      this.switchMode(this.mode);
      this.scenarioStep = 'Reset to nominal balanced dispatch';
    } else if (scenario === 'grid_outage') {
      this.gridOutage = true;
      this.scenarioStep = 'Utility outage: EV import clamped to 0 kW';
    } else if (scenario === 'capacity_reduction') {
      this.gridOutage = false;
      this.capacityFactor = 0.7;
      this.scenarioStep = 'Transformer derated to 70% capacity';
    } else if (scenario === 'charger_failure') {
      if (this.chargers[0]) {
        this.chargers[0].status = 'faulted';
        this.chargers[0].current_power_kw = 0;
      }
      this.scenarioStep = 'Charger fault detected; power shed to 0 kW';
    } else if (scenario === 'sudden_arrivals') {
      this.scenarioStep = 'Surge arrival wave scheduled under safe ceiling';
    }
    this.events.unshift({
      id: `evt-${String(this.evtSeq++).padStart(4, '0')}`,
      timestamp: new Date().toISOString(),
      interval_idx: this.currentSlot(),
      agent: 'SiteAgent',
      severity: scenario === 'grid_outage' ? 'crit' : scenario === 'reset' ? 'info' : 'warn',
      title: `Scenario: ${scenario.replaceAll('_', ' ')}`,
      detail: this.scenarioStep,
      acknowledged: false,
    });
    return {
      scenario,
      steps_trace: [this.scenarioStep, 'Schedule re-solved & validated cleanly.'],
      overview: this.getOverview(),
      schedule: this.getSchedule(),
    };
  }

  updateCharger(id: string, status: ChargerStatus): ChargerState {
    const ch = this.chargers.find((c) => c.id === id) ?? this.chargers[0];
    ch.status = status;
    ch.current_power_kw = status === 'charging' ? ch.max_kw * 0.85 : 0;
    return ch;
  }

  updateEvPriority(id: string, priority: EVPriority): EVState {
    const ev = this.evs.find((e) => e.id === id) ?? this.evs[0];
    ev.priority = priority;
    return ev;
  }

  addEv(payload: {
    label: string;
    battery_kwh: number;
    current_soc: number;
    target_soc: number;
    max_charge_kw: number;
    priority: EVPriority;
  }): EVState {
    const free = this.chargers.find((c) => c.status === 'available') ?? null;
    const ev: EVState = {
      id: `EV-${this.evs.length + 1}`,
      label: payload.label,
      charger_id: free?.id ?? null,
      battery_kwh: payload.battery_kwh,
      current_soc: payload.current_soc,
      target_soc: payload.target_soc,
      max_charge_kw: payload.max_charge_kw,
      arrival_interval: this.currentSlot(),
      departure_interval: (this.currentSlot() + 16) % 96,
      priority: payload.priority,
      delivered_kwh: 0,
      requested_kwh: Number(
        ((payload.target_soc - payload.current_soc) * payload.battery_kwh).toFixed(1)
      ),
      scheduled_power_kw: free ? Math.min(free.max_kw, payload.max_charge_kw) : 0,
      eta_intervals: 8,
      delay_reason: free ? null : 'Queued awaiting port',
      v2g_enabled: false,
    };
    this.evs.push(ev);
    if (free) {
      free.status = 'charging';
      free.assigned_ev_id = ev.id;
      free.current_power_kw = ev.scheduled_power_kw;
    }
    return ev;
  }

  queryCopilot(query: string): CopilotResponse {
    const ov = this.getOverview();
    return {
      answer: `Site **${ov.site_name}** (${ov.mode}) at ${ov.sim_clock_label}: Grid import is **${ov.grid_import_kw} kW** against the **${ov.safe_import_kw} kW** ceiling (${ov.transformer_utilization_pct}% utilization), with **${ov.active_sessions}** active chargers and **${ov.solar_generation_kw} kW** solar PV offset.`,
      citations: ['get_overview()', 'get_current_schedule()'],
      mode: 'deterministic_intent_matcher',
      tools_called: ['get_overview', 'get_current_schedule'],
      proposed_action: /surge|derate|outage|optimize/i.test(query)
        ? { action_type: 'run_optimization', label: 'Run Validated Dispatch', payload: {} }
        : null,
    };
  }

  getSettings(): SiteSettings {
    return { ...this.settings };
  }

  saveSettings(s: SiteSettings): SiteSettings {
    this.settings = { ...s };
    return this.settings;
  }

  setBatteryStrategy(strategy: BatteryStrategy) {
    this.batteryStrategy = strategy;
    this.settings.battery_strategy = strategy;
    return this.getOverview().battery;
  }

  startSim(speed?: number) {
    this.simRunning = true;
    if (typeof speed === 'number') this.speed = speed;
    return { sim_running: this.simRunning, speed: this.speed };
  }

  pauseSim() {
    this.simRunning = false;
    return { sim_running: this.simRunning, speed: this.speed };
  }

  ackEvent(id: string) {
    const ev = this.events.find((e) => e.id === id);
    if (ev) ev.acknowledged = true;
    return { acknowledged: Boolean(ev) };
  }
}

export const standaloneSim = new ClientStandaloneSimulator();
