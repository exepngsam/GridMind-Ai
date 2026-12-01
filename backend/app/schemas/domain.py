from __future__ import annotations

from enum import Enum
from typing import Literal

from pydantic import BaseModel, Field


class SiteMode(str, Enum):
    RESIDENTIAL = "residential"
    IT_PARK = "it_park"


class ChargerType(str, Enum):
    AC = "AC"
    DC = "DC"


class ChargerStatus(str, Enum):
    AVAILABLE = "available"
    CHARGING = "charging"
    FAULTED = "faulted"
    OFFLINE = "offline"


class EVPriority(str, Enum):
    NORMAL = "normal"
    HIGH = "high"
    CRITICAL = "critical"


class BatteryStrategy(str, Enum):
    SELF_CONSUMPTION = "self_consumption"
    PEAK_SHAVING = "peak_shaving"
    TARIFF_ARBITRAGE = "tariff_arbitrage"
    BACKUP_RESERVE = "backup_reserve"


class UserRole(str, Enum):
    VIEWER = "viewer"
    OPERATOR = "operator"
    ADMIN = "admin"


class ScenarioId(str, Enum):
    NORMAL = "normal"
    SUDDEN_ARRIVALS = "sudden_arrivals"
    CAPACITY_REDUCTION = "capacity_reduction"
    CHARGER_FAILURE = "charger_failure"
    PEAK_DEMAND = "peak_demand"
    GRID_OUTAGE = "grid_outage"
    SOLAR_SURPLUS = "solar_surplus"
    MASS_DEPARTURE = "mass_departure"


class TariffBand(BaseModel):
    start_hour: int = Field(ge=0, le=23)
    end_hour: int = Field(ge=1, le=24)
    rate_per_kwh: float = Field(gt=0)
    label: str


class ObjectiveWeights(BaseModel):
    energy_cost: float = Field(default=1.0, ge=0.0, le=10.0)
    peak_demand: float = Field(default=2.5, ge=0.0, le=20.0)
    unmet_energy: float = Field(default=18.0, ge=1.0, le=100.0)
    fairness: float = Field(default=3.0, ge=0.0, le=20.0)
    carbon: float = Field(default=0.25, ge=0.0, le=10.0)


class SiteSettings(BaseModel):
    site_id: str = "site-res-01"
    mode: SiteMode = SiteMode.RESIDENTIAL
    transformer_rating_kva: float = Field(default=500.0, ge=50.0, le=10000.0)
    power_factor: float = Field(default=0.95, ge=0.7, le=1.0)
    safe_margin: float = Field(default=0.80, ge=0.3, le=1.0)
    ac_efficiency: float = Field(default=0.92, ge=0.7, le=1.0)
    dc_efficiency: float = Field(default=0.94, ge=0.7, le=1.0)
    currency: str = "INR"
    tariff: list[TariffBand] = Field(
        default_factory=lambda: [
            TariffBand(start_hour=0, end_hour=6, rate_per_kwh=5.5, label="Off-Peak"),
            TariffBand(start_hour=6, end_hour=17, rate_per_kwh=8.0, label="Standard"),
            TariffBand(start_hour=17, end_hour=22, rate_per_kwh=12.5, label="Peak"),
            TariffBand(start_hour=22, end_hour=24, rate_per_kwh=6.5, label="Shoulder"),
        ]
    )
    grid_emission_factor_kg_per_kwh: float = Field(default=0.716, ge=0.0, le=2.0)
    emission_factor_source: str = "CEA India CO2 Baseline Database v19 (estimated grid mix)"
    seed: int = Field(default=42, ge=0, le=999999)
    solar_kwp: float = Field(default=60.0, ge=0.0, le=2000.0)
    battery_kwh: float = Field(default=100.0, ge=0.0, le=5000.0)
    battery_max_kw: float = Field(default=40.0, ge=0.0, le=1000.0)
    battery_strategy: BatteryStrategy = BatteryStrategy.PEAK_SHAVING
    speed: int = Field(default=1)
    weights: ObjectiveWeights = Field(default_factory=ObjectiveWeights)
    notifications_enabled: bool = True

    @property
    def safe_import_kw(self) -> float:
        return round(self.transformer_rating_kva * self.power_factor * self.safe_margin, 2)


class TransformerState(BaseModel):
    id: str
    name: str
    rating_kva: float
    power_factor: float
    safe_margin: float
    safe_import_kw: float
    current_load_kw: float
    utilization_pct: float
    status: Literal["ok", "warn", "crit"]


class DistributionPanelState(BaseModel):
    id: str
    name: str
    max_kw: float
    current_kw: float
    charger_ids: list[str]


class ChargerState(BaseModel):
    id: str
    panel_id: str
    label: str
    charger_type: ChargerType
    max_kw: float
    efficiency: float
    status: ChargerStatus
    current_power_kw: float
    expected_power_kw: float = 0.0
    assigned_ev_id: str | None = None
    anomaly_score: float = 0.0
    position: tuple[float, float, float] = (0.0, 0.0, 0.0)


class EVState(BaseModel):
    id: str
    label: str
    charger_id: str | None = None
    battery_kwh: float
    current_soc: float = Field(ge=0.0, le=1.0)
    target_soc: float = Field(ge=0.0, le=1.0)
    max_charge_kw: float
    arrival_interval: int
    departure_interval: int
    priority: EVPriority = EVPriority.NORMAL
    delivered_kwh: float = 0.0
    requested_kwh: float = 0.0
    scheduled_power_kw: float = 0.0
    eta_intervals: int | None = None
    delay_reason: str | None = None
    v2g_enabled: bool = False


class CreateEVRequest(BaseModel):
    label: str
    battery_kwh: float = Field(default=60.0, gt=5.0, le=200.0)
    current_soc: float = Field(default=0.25, ge=0.05, le=0.95)
    target_soc: float = Field(default=0.85, ge=0.2, le=1.0)
    max_charge_kw: float = Field(default=11.0, gt=1.0, le=50.0)
    arrival_interval: int | None = None
    departure_interval: int | None = None
    priority: EVPriority = EVPriority.NORMAL


class UpdateChargerRequest(BaseModel):
    status: ChargerStatus | None = None
    max_kw: float | None = Field(default=None, gt=0.0, le=350.0)


class UpdateEVPriorityRequest(BaseModel):
    priority: EVPriority


class SolarState(BaseModel):
    capacity_kwp: float
    current_generation_kw: float
    irradiance_profile: list[float]


class BatteryState(BaseModel):
    capacity_kwh: float
    max_charge_kw: float
    max_discharge_kw: float
    min_soc: float = 0.10
    max_soc: float = 0.95
    current_soc: float
    round_trip_efficiency: float = 0.90
    current_power_kw: float  # >0 charging, <0 discharging
    strategy: BatteryStrategy


class ValidationResult(BaseModel):
    approved: bool
    violations: list[str] = Field(default_factory=list)
    checked_at: str


class UnmetEVRecord(BaseModel):
    ev_id: str
    label: str
    delivered_kwh: float
    requested_kwh: float
    shortfall_kwh: float
    reason: str


class ScheduleExplanation(BaseModel):
    solver_used: Literal["ortools_glop", "greedy_edf_fallback", "safe_equal_share"]
    solve_time_ms: float
    binding_constraints: list[str]
    peak_baseline_kw: float
    peak_optimized_kw: float
    peak_shaved_kw: float
    jains_fairness_index: float
    unmet_evs: list[UnmetEVRecord] = Field(default_factory=list)


class ScheduleInterval(BaseModel):
    interval_idx: int
    timestamp_label: str
    building_load_kw: float
    solar_generation_kw: float
    battery_charge_kw: float
    battery_discharge_kw: float
    ev_charging_kw: float
    grid_import_kw: float
    safe_import_kw: float
    transformer_utilization_pct: float
    ev_allocations: dict[str, float] = Field(default_factory=dict)
    charger_allocations: dict[str, float] = Field(default_factory=dict)


class Schedule(BaseModel):
    id: str
    site_id: str
    created_at: str
    horizon_intervals: int = 96
    grid_outage: bool = False
    intervals: list[ScheduleInterval]
    explanation: ScheduleExplanation
    validation: ValidationResult


class SimEvent(BaseModel):
    id: str
    timestamp: str
    interval_idx: int
    agent: str
    severity: Literal["info", "warn", "crit"]
    title: str
    detail: str
    acknowledged: bool = False


class LiveTelemetrySample(BaseModel):
    timestamp_label: str
    building_load_kw: float
    ev_load_kw: float
    solar_generation_kw: float
    battery_power_kw: float
    grid_import_kw: float
    safe_import_kw: float


class ComparisonMetrics(BaseModel):
    baseline_peak_kw: float
    optimized_peak_kw: float
    peak_reduction_kw: float
    peak_reduction_pct: float
    baseline_cost: float
    optimized_cost: float
    cost_savings: float
    cost_savings_pct: float
    baseline_delivered_pct: float
    optimized_delivered_pct: float
    baseline_fairness: float
    optimized_fairness: float
    baseline_overloads: int
    optimized_overloads: int
    currency: str
    estimated_carbon_kg_baseline: float
    estimated_carbon_kg_optimized: float
    emission_factor_source: str


class SiteOverview(BaseModel):
    site_id: str
    site_name: str
    mode: SiteMode
    scale_assumptions: str
    simulated_badge: str = "SIMULATED"
    sim_running: bool
    speed: int
    current_interval: int
    sim_clock_label: str
    grid_outage: bool
    capacity_factor: float
    active_scenario: ScenarioId
    scenario_step: str
    evs_present: int
    active_sessions: int
    building_load_kw: float
    ev_load_kw: float
    solar_generation_kw: float
    battery_power_kw: float
    grid_import_kw: float
    safe_import_kw: float
    transformer_utilization_pct: float
    renewable_share_pct: float
    cost_today: float
    currency: str
    estimated_carbon_today_kg: float
    system_status: Literal["nominal", "warning", "critical", "outage"]
    transformer: TransformerState
    panels: list[DistributionPanelState]
    solar: SolarState
    battery: BatteryState
    chargers: list[ChargerState]
    evs: list[EVState]
    events: list[SimEvent]
    live_samples: list[LiveTelemetrySample] = Field(default_factory=list)
    comparison: ComparisonMetrics
    forecast_mode: Literal["xgboost_ml", "seasonal_naive_baseline", "conservative_p90_fallback"]


class ForecastPoint(BaseModel):
    interval_idx: int
    timestamp_label: str
    predicted_building_kw: float
    p10_building_kw: float
    p90_building_kw: float
    predicted_ev_kw: float
    predicted_total_kw: float
    p10_total_kw: float
    p90_total_kw: float
    actual_total_kw: float | None = None
    safe_import_kw: float
    is_peak_window: bool


class ForecastResponse(BaseModel):
    site_id: str
    horizon_intervals: int
    model_type: Literal["xgboost_ml", "seasonal_naive_baseline", "conservative_p90_fallback"]
    training_label: str = "Trained on synthetic data (90 days seeded history)"
    mae_kw: float
    mape_pct: float
    baseline_mae_kw: float
    baseline_mape_pct: float
    fallback_reason: str | None = None
    points: list[ForecastPoint]


class OptimizationRunRequest(BaseModel):
    site_id: str | None = None
    weights: ObjectiveWeights | None = None


class ScenarioRequest(BaseModel):
    scenario: ScenarioId


class CopilotRequest(BaseModel):
    query: str
    role: UserRole = UserRole.OPERATOR


class CopilotProposedAction(BaseModel):
    action_type: Literal["run_optimization", "trigger_scenario"]
    label: str
    payload: dict[str, str]


class CopilotResponse(BaseModel):
    answer: str
    citations: list[str]
    mode: Literal["llm_tool_calling", "deterministic_intent_matcher"]
    tools_called: list[str]
    proposed_action: CopilotProposedAction | None = None


class ErrorEnvelope(BaseModel):
    code: str
    message: str
    details: dict[str, object] = Field(default_factory=dict)
