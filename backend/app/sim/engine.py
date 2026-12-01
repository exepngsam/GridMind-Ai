"""Authoritative GRIDMIND simulation engine (single source of truth)."""

from __future__ import annotations

import asyncio
import json
import math
import time
import uuid
from datetime import datetime, timezone
from typing import Any

import numpy as np
from sklearn.ensemble import IsolationForest

from app.agents.bus import AgentEventBus
from app.forecast.forecaster import ForecastService
from app.optimize.solver import optimize_schedule, tariff_rate_for_interval
from app.schemas.domain import (
    BatteryState,
    BatteryStrategy,
    ChargerState,
    ChargerStatus,
    ChargerType,
    ComparisonMetrics,
    CreateEVRequest,
    DistributionPanelState,
    EVPriority,
    EVState,
    ForecastResponse,
    LiveTelemetrySample,
    ScenarioId,
    Schedule,
    SiteMode,
    SiteOverview,
    SiteSettings,
    SolarState,
    TariffBand,
    TransformerState,
)
from app.validator.safety import build_safe_equal_share_schedule, validate_schedule


def default_settings_for_mode(mode: SiteMode, seed: int = 42) -> SiteSettings:
    if mode == SiteMode.RESIDENTIAL:
        return SiteSettings(
            site_id="site-res-01",
            mode=SiteMode.RESIDENTIAL,
            transformer_rating_kva=500.0,
            power_factor=0.95,
            safe_margin=0.80,
            solar_kwp=60.0,
            battery_kwh=100.0,
            battery_max_kw=40.0,
            battery_strategy=BatteryStrategy.PEAK_SHAVING,
            seed=seed,
            speed=1,
        )
    return SiteSettings(
        site_id="site-itp-01",
        mode=SiteMode.IT_PARK,
        transformer_rating_kva=1500.0,
        power_factor=0.95,
        safe_margin=0.80,
        solar_kwp=350.0,
        battery_kwh=500.0,
        battery_max_kw=180.0,
        battery_strategy=BatteryStrategy.SELF_CONSUMPTION,
        seed=seed,
        speed=1,
        tariff=[
            TariffBand(start_hour=0, end_hour=6, rate_per_kwh=5.5, label="Off-Peak"),
            TariffBand(start_hour=6, end_hour=17, rate_per_kwh=8.2, label="Standard"),
            TariffBand(start_hour=17, end_hour=22, rate_per_kwh=13.5, label="Peak"),
            TariffBand(start_hour=22, end_hour=24, rate_per_kwh=6.8, label="Shoulder"),
        ],
    )


class GridSimulator:
    """Owns site electrical topology, EV fleet, simulation clock, and validated schedule."""

    def __init__(self) -> None:
        self.settings: SiteSettings = default_settings_for_mode(SiteMode.RESIDENTIAL)
        self.forecaster = ForecastService()
        self.bus = AgentEventBus()
        self.sim_running: bool = True
        now = datetime.now().astimezone()
        self.sim_seconds_of_day: float = float(now.hour * 3600 + now.minute * 60 + now.second)
        self.current_interval: int = int(self.sim_seconds_of_day // 900) % 96
        self.grid_outage: bool = False
        self.capacity_factor: float = 1.0
        self.active_scenario: ScenarioId = ScenarioId.NORMAL
        self.scenario_step: str = "Steady state"
        self.forecast_fallback_mode: str | None = None

        self.building_profile: list[float] = []
        self.solar_profile: list[float] = []
        self.panels: list[DistributionPanelState] = []
        self.chargers: list[ChargerState] = []
        self.evs: list[EVState] = []
        self.solar: SolarState = SolarState(capacity_kwp=60.0, current_generation_kw=0.0, irradiance_profile=[0.0] * 96)
        self.battery: BatteryState = BatteryState(
            capacity_kwh=100.0,
            max_charge_kw=40.0,
            max_discharge_kw=40.0,
            current_soc=0.55,
            current_power_kw=0.0,
            strategy=BatteryStrategy.PEAK_SHAVING,
        )

        self.active_schedule: Schedule | None = None
        self.last_approved_schedule: Schedule | None = None
        self.comparison: ComparisonMetrics | None = None
        self.cost_today: float = 0.0
        self.carbon_today_kg: float = 0.0
        self.history_runs: list[dict[str, Any]] = []
        self.live_samples: list[LiveTelemetrySample] = []
        self.live_building_kw: float = 0.0
        self.live_ev_kw: float = 0.0
        self.live_solar_kw: float = 0.0
        self.live_battery_kw: float = 0.0
        self.live_grid_import_kw: float = 0.0
        self._live_rng = np.random.default_rng(101)

        self._ws_queues: set[asyncio.Queue[str]] = set()
        self._lock = asyncio.Lock()
        self._anomaly_detector = IsolationForest(contamination=0.05, random_state=42)
        self._fit_anomaly_detector()
        self.reset_site(SiteMode.RESIDENTIAL)

    def _fit_anomaly_detector(self) -> None:
        # Train simple isolation forest on normal (expected_kw, actual_kw, delta_kw) residuals
        rng = np.random.default_rng(42)
        exp = rng.uniform(0.0, 30.0, size=300)
        act = np.clip(exp + rng.normal(0.0, 0.25, size=300), 0.0, 35.0)
        X = np.column_stack([exp, act, np.abs(exp - act)])
        self._anomaly_detector.fit(X)

    @property
    def effective_safe_limit_kw(self) -> float:
        if self.grid_outage:
            return 0.0
        return round(self.settings.safe_import_kw * self.capacity_factor, 2)

    def reset_site(self, mode: SiteMode | None = None, seed: int | None = None) -> None:
        target_mode = mode or self.settings.mode
        target_seed = seed if seed is not None else self.settings.seed
        self.settings = default_settings_for_mode(target_mode, seed=target_seed)
        self.grid_outage = False
        self.capacity_factor = 1.0
        self.active_scenario = ScenarioId.NORMAL
        self.scenario_step = "Applied"
        self.forecast_fallback_mode = None
        self.bus.clear()
        self.cost_today = 0.0
        self.carbon_today_kg = 0.0
        self.live_samples = []

        rng = np.random.default_rng(target_seed)
        t_arr = np.arange(96, dtype=float)

        # Solar irradiance curve (sunrise 06:00 -> peak 12:30 -> sunset 18:30)
        irr = np.clip(np.sin(np.pi * (t_arr - 24.0) / 50.0), 0.0, 1.0) ** 1.35
        self.solar_profile = [round(float(x * self.settings.solar_kwp), 2) for x in irr]
        self.solar = SolarState(
            capacity_kwp=self.settings.solar_kwp,
            current_generation_kw=0.0,
            irradiance_profile=self.solar_profile,
        )

        now = datetime.now().astimezone()
        self.sim_seconds_of_day = float(now.hour * 3600 + now.minute * 60 + now.second)
        self.current_interval = int(self.sim_seconds_of_day // 900) % 96

        if target_mode == SiteMode.RESIDENTIAL:
            b_curve = (
                75.0
                + 50.0 * np.exp(-0.5 * ((t_arr - 32) / 6.0) ** 2)
                + 135.0 * np.exp(-0.5 * ((t_arr - 78) / 7.5) ** 2)
                + rng.normal(0.0, 4.0, 96)
            )
            self.building_profile = [round(float(max(30.0, x)), 2) for x in b_curve]
            self.battery = BatteryState(
                capacity_kwh=self.settings.battery_kwh,
                max_charge_kw=self.settings.battery_max_kw,
                max_discharge_kw=self.settings.battery_max_kw,
                current_soc=0.60,
                current_power_kw=0.0,
                strategy=self.settings.battery_strategy,
            )
            self._build_residential_assets(rng)
        else:
            b_curve = 190.0 + 490.0 * np.exp(-0.5 * ((t_arr - 52) / 14.0) ** 2) + rng.normal(0.0, 12.0, 96)
            self.building_profile = [round(float(max(90.0, x)), 2) for x in b_curve]
            self.battery = BatteryState(
                capacity_kwh=self.settings.battery_kwh,
                max_charge_kw=self.settings.battery_max_kw,
                max_discharge_kw=self.settings.battery_max_kw,
                current_soc=0.52,
                current_power_kw=0.0,
                strategy=self.settings.battery_strategy,
            )
            self._build_it_park_assets(rng)

        self.bus.publish(
            agent="SiteAgent",
            severity="info",
            title="Site initialized",
            detail=(
                f"{target_mode.value.upper()} initialized with seed={target_seed}, "
                f"safe limit {self.settings.safe_import_kw} kW"
            ),
            interval_idx=self.current_interval,
        )
        self.reoptimize(reason="Initial site schedule")
        self._apply_interval_telemetry()
        self.sample_realtime_telemetry()

    def _build_residential_assets(self, rng: np.random.Generator) -> None:
        # 30 AC ports @ 7.4 kW across 3 distribution panels (10 each)
        self.chargers = []
        self.panels = []
        for p_idx in range(3):
            c_ids: list[str] = []
            for j in range(10):
                num = p_idx * 10 + j + 1
                cid = f"CHG-R-{num:02d}"
                c_ids.append(cid)
                self.chargers.append(
                    ChargerState(
                        id=cid,
                        panel_id=f"PNL-R-{p_idx + 1}",
                        label=f"R-{num:02d}",
                        charger_type=ChargerType.AC,
                        max_kw=7.4,
                        efficiency=self.settings.ac_efficiency,
                        status=ChargerStatus.AVAILABLE,
                        current_power_kw=0.0,
                        position=((j - 4.5) * 2.4, 0.0, (p_idx - 1) * 6.0),
                    )
                )
            self.panels.append(
                DistributionPanelState(
                    id=f"PNL-R-{p_idx + 1}",
                    name=f"Block {chr(65 + p_idx)} Feeder",
                    max_kw=150.0,
                    current_kw=0.0,
                    charger_ids=c_ids,
                )
            )

        # Seed 22 resident EVs arriving evening and departing morning (next day wrapped into 0..95 or evening-night)
        # Model 22 EVs anchored around the active real-time window so live telemetry is active at any hour.
        self.evs = []
        base_iv = min(82, max(2, self.current_interval))
        for i in range(1, 23):
            ch = self.chargers[i - 1]
            if i == 14:
                arr = max(0, base_iv - 2)
                dep = min(95, arr + 10)
                bat_kwh, cur_soc, tgt_soc = 75.0, 0.18, 0.90
                prio = EVPriority.NORMAL
            elif i <= 14:
                arr = max(0, base_iv - int(rng.integers(1, 6)))
                dep = min(95, base_iv + int(rng.integers(8, 20)))
                bat_kwh = float(rng.choice([45.0, 60.0, 75.0]))
                cur_soc = round(float(rng.uniform(0.18, 0.45)), 2)
                tgt_soc = round(float(rng.uniform(0.80, 0.92)), 2)
                prio = EVPriority.HIGH if i % 6 == 0 else EVPriority.NORMAL
            else:
                arr = min(88, base_iv + int(rng.integers(1, 6)))
                dep = min(95, arr + int(rng.integers(7, 16)))
                bat_kwh = float(rng.choice([45.0, 60.0, 75.0]))
                cur_soc = round(float(rng.uniform(0.20, 0.45)), 2)
                tgt_soc = round(float(rng.uniform(0.80, 0.92)), 2)
                prio = EVPriority.HIGH if i % 6 == 0 else EVPriority.NORMAL
            req = round(max(0.0, (tgt_soc - cur_soc) * bat_kwh), 2)
            ev = EVState(
                id=f"EV-{i:02d}",
                label=f"EV-{i:02d}",
                charger_id=ch.id,
                battery_kwh=bat_kwh,
                current_soc=cur_soc,
                target_soc=tgt_soc,
                max_charge_kw=7.4,
                arrival_interval=arr,
                departure_interval=dep,
                priority=prio,
                requested_kwh=req,
            )
            ch.assigned_ev_id = ev.id
            self.evs.append(ev)

    def _build_it_park_assets(self, rng: np.random.Generator) -> None:
        # 90 AC ports @ 11 kW + 10 DC ports @ 30 kW = 100 ports across 5 panels
        self.chargers = []
        self.panels = []
        for p_idx in range(5):
            c_ids: list[str] = []
            for j in range(20):
                num = p_idx * 20 + j + 1
                is_dc = num > 90
                cid = f"CHG-I-{num:03d}"
                c_ids.append(cid)
                self.chargers.append(
                    ChargerState(
                        id=cid,
                        panel_id=f"PNL-I-{p_idx + 1}",
                        label=f"{'DC' if is_dc else 'AC'}-{num:03d}",
                        charger_type=ChargerType.DC if is_dc else ChargerType.AC,
                        max_kw=30.0 if is_dc else 11.0,
                        efficiency=self.settings.dc_efficiency if is_dc else self.settings.ac_efficiency,
                        status=ChargerStatus.AVAILABLE,
                        current_power_kw=0.0,
                        position=((j - 9.5) * 2.2, 0.0, (p_idx - 2) * 5.5),
                    )
                )
            self.panels.append(
                DistributionPanelState(
                    id=f"PNL-I-{p_idx + 1}",
                    name=f"Zone {p_idx + 1} Busbar",
                    max_kw=360.0,
                    current_kw=0.0,
                    charger_ids=c_ids,
                )
            )

        # 65 workplace EVs anchored around active real-time window
        self.evs = []
        base_iv = min(80, max(2, self.current_interval))
        for i in range(1, 66):
            ch = self.chargers[i - 1]
            if i == 14:
                arr = max(0, base_iv - 2)
                dep = min(95, arr + 12)
                bat_kwh, cur_soc, tgt_soc = 82.0, 0.15, 0.92
                prio = EVPriority.NORMAL
            elif i <= 42:
                arr = max(0, base_iv - int(rng.integers(1, 7)))
                dep = min(95, base_iv + int(rng.integers(10, 26)))
                bat_kwh = float(rng.choice([50.0, 65.0, 80.0]))
                cur_soc = round(float(rng.uniform(0.20, 0.48)), 2)
                tgt_soc = round(float(rng.uniform(0.80, 0.90)), 2)
                prio = EVPriority.CRITICAL if i % 15 == 0 else (EVPriority.HIGH if i % 5 == 0 else EVPriority.NORMAL)
            else:
                arr = min(86, base_iv + int(rng.integers(1, 8)))
                dep = min(95, arr + int(rng.integers(8, 22)))
                bat_kwh = float(rng.choice([50.0, 65.0, 80.0]))
                cur_soc = round(float(rng.uniform(0.20, 0.48)), 2)
                tgt_soc = round(float(rng.uniform(0.80, 0.90)), 2)
                prio = EVPriority.CRITICAL if i % 15 == 0 else (EVPriority.HIGH if i % 5 == 0 else EVPriority.NORMAL)
            req = round(max(0.0, (tgt_soc - cur_soc) * bat_kwh), 2)
            ev = EVState(
                id=f"EV-{i:02d}",
                label=f"EV-{i:02d}",
                charger_id=ch.id,
                battery_kwh=bat_kwh,
                current_soc=cur_soc,
                target_soc=tgt_soc,
                max_charge_kw=ch.max_kw,
                arrival_interval=arr,
                departure_interval=dep,
                priority=prio,
                requested_kwh=req,
            )
            ch.assigned_ev_id = ev.id
            self.evs.append(ev)

    def reoptimize(self, reason: str = "Rolling interval") -> Schedule:
        """Optimize schedule, validate with pure safety validator, and apply only if approved."""
        self.bus.publish(
            agent="SiteAgent",
            severity="info",
            title="Optimization triggered",
            detail=f"Running OR-Tools GLOP ({reason}) for {len(self.evs)} EVs",
            interval_idx=self.current_interval,
        )

        # EnergyAgent adjusts effective building profile during grid outage
        eff_building = list(self.building_profile)
        if self.grid_outage:
            # Critical load shedding to match available solar + island battery reserve
            eta = self.battery.round_trip_efficiency**0.5
            sim_soc = self.battery.current_soc
            shed_profile: list[float] = []
            for t in range(96):
                s_gen = self.solar_profile[t]
                avail_bat_kwh = max(0.0, (sim_soc - self.battery.min_soc) * self.battery.capacity_kwh) * eta
                # Pace battery discharge during zero-solar hours so it lasts until sunrise
                max_night_draw = min(self.battery.max_discharge_kw * 0.4, avail_bat_kwh * 0.12 / 0.25)
                crit_load = min(eff_building[t] * 0.25, s_gen + max_night_draw)
                crit_load = round(max(0.0, crit_load), 2)
                shed_profile.append(crit_load)
                net = crit_load - s_gen
                if net > 0 and self.battery.capacity_kwh > 0:
                    sim_soc = max(self.battery.min_soc, sim_soc - (net * 0.25) / (eta * self.battery.capacity_kwh))
                elif net < 0 and self.battery.capacity_kwh > 0:
                    chg = min(self.battery.max_charge_kw, -net)
                    sim_soc = min(self.battery.max_soc, sim_soc + (chg * 0.25 * eta) / self.battery.capacity_kwh)
            eff_building = shed_profile

        candidate, comparison = optimize_schedule(
            site_id=self.settings.site_id,
            current_interval=self.current_interval,
            horizon_intervals=96,
            building_profile=eff_building,
            solar_profile=self.solar_profile,
            chargers=self.chargers,
            evs=self.evs,
            battery=self.battery,
            settings=self.settings,
            safe_limit_kw=self.settings.safe_import_kw * self.capacity_factor,
            grid_outage=self.grid_outage,
        )

        val = validate_schedule(
            schedule=candidate,
            chargers=self.chargers,
            evs=self.evs,
            battery=self.battery,
            settings=self.settings,
            safe_import_kw_override=self.settings.safe_import_kw * self.capacity_factor,
        )
        candidate.validation = val

        if val.approved:
            self.active_schedule = candidate
            self.last_approved_schedule = candidate
            self.comparison = comparison
            self._sync_ev_explanations(candidate)
            self.bus.publish(
                agent="EnergyAgent",
                severity="info",
                title="Schedule validated & applied",
                detail=(
                    f"Solver={candidate.explanation.solver_used} "
                    f"({candidate.explanation.solve_time_ms:.1f} ms) · "
                    f"Peak {comparison.optimized_peak_kw:.1f} kW (shaved {comparison.peak_reduction_kw:.1f} kW) · "
                    f"Jain={comparison.optimized_fairness:.3f}"
                ),
                interval_idx=self.current_interval,
            )
            self._record_history_snapshot(comparison)
        else:
            self.bus.publish(
                agent="SiteAgent",
                severity="crit",
                title="Schedule rejected by validator",
                detail=f"Violations: {'; '.join(val.violations[:3])}",
                interval_idx=self.current_interval,
            )
            if self.last_approved_schedule is not None:
                self.active_schedule = self.last_approved_schedule
            else:
                safe_sched = build_safe_equal_share_schedule(
                    site_id=self.settings.site_id,
                    start_interval=self.current_interval,
                    horizon_intervals=96,
                    building_profile=eff_building,
                    solar_profile=self.solar_profile,
                    chargers=self.chargers,
                    evs=self.evs,
                    battery=self.battery,
                    settings=self.settings,
                    safe_import_kw_override=self.settings.safe_import_kw * self.capacity_factor,
                    grid_outage=self.grid_outage,
                )
                self.active_schedule = safe_sched
        return self.active_schedule

    def inject_candidate_schedule(self, candidate: Schedule) -> bool:
        """Run validator on an externally injected schedule. Rejects and preserves last approved if invalid."""
        val = validate_schedule(
            schedule=candidate,
            chargers=self.chargers,
            evs=self.evs,
            battery=self.battery,
            settings=self.settings,
            safe_import_kw_override=self.settings.safe_import_kw * self.capacity_factor,
        )
        candidate.validation = val
        if not val.approved:
            self.bus.publish(
                agent="SiteAgent",
                severity="crit",
                title="Injected schedule REJECTED by safety validator",
                detail=f"{len(val.violations)} violation(s): {val.violations[0]}",
                interval_idx=self.current_interval,
            )
            return False
        self.active_schedule = candidate
        self.last_approved_schedule = candidate
        return True

    def _sync_ev_explanations(self, sched: Schedule) -> None:
        unmet_map = {u.ev_id: u for u in sched.explanation.unmet_evs}
        for ev in self.evs:
            if ev.id in unmet_map:
                ev.delay_reason = unmet_map[ev.id].reason
            else:
                ev.delay_reason = None

    def _record_history_snapshot(self, comp: ComparisonMetrics) -> None:
        self.history_runs.insert(
            0,
            {
                "id": f"run-{int(time.time() * 1000)}",
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "mode": self.settings.mode.value,
                "scenario": self.active_scenario.value,
                "seed": self.settings.seed,
                "baseline_peak_kw": comp.baseline_peak_kw,
                "optimized_peak_kw": comp.optimized_peak_kw,
                "peak_reduction_pct": comp.peak_reduction_pct,
                "baseline_cost": comp.baseline_cost,
                "optimized_cost": comp.optimized_cost,
                "cost_savings": comp.cost_savings,
                "delivered_pct": comp.optimized_delivered_pct,
                "fairness": comp.optimized_fairness,
                "carbon_kg": comp.estimated_carbon_kg_optimized,
            },
        )
        self.history_runs = self.history_runs[:30]

    def _apply_interval_telemetry(self) -> None:
        if not self.active_schedule:
            return
        idx = self.current_interval % 96
        iv = self.active_schedule.intervals[idx]
        charger_map = {c.id: c for c in self.chargers}

        for ch in self.chargers:
            if ch.status in (ChargerStatus.FAULTED, ChargerStatus.OFFLINE):
                ch.current_power_kw = 0.0
                ch.expected_power_kw = 0.0
                ch.anomaly_score = 0.0
                continue
            pwr = iv.charger_allocations.get(ch.id, 0.0)
            ch.current_power_kw = round(pwr, 2)
            ch.expected_power_kw = round(pwr, 2)
            ch.status = ChargerStatus.CHARGING if pwr > 0.05 else ChargerStatus.AVAILABLE
            # Isolation forest anomaly check on residual
            pred = self._anomaly_detector.decision_function(
                np.array([[ch.expected_power_kw, ch.current_power_kw, 0.0]])
            )[0]
            ch.anomaly_score = round(float(max(0.0, -pred)), 3)

        for ev in self.evs:
            pwr = iv.ev_allocations.get(ev.id, 0.0)
            ev.scheduled_power_kw = round(pwr, 2)
            if pwr > 0.05:
                ch = charger_map.get(ev.charger_id or "")
                eff = (
                    self.settings.dc_efficiency
                    if ch and ch.charger_type == ChargerType.DC
                    else self.settings.ac_efficiency
                )
                rem_kwh = max(0.0, (ev.target_soc - ev.current_soc) * ev.battery_kwh)
                ev.eta_intervals = max(1, math.ceil(rem_kwh / (pwr * 0.25 * eff)))
            else:
                ev.eta_intervals = None

        for panel in self.panels:
            panel.current_kw = round(
                sum(charger_map[cid].current_power_kw for cid in panel.charger_ids if cid in charger_map),
                2,
            )

        self.solar.current_generation_kw = iv.solar_generation_kw
        self.battery.current_power_kw = round(iv.battery_charge_kw - iv.battery_discharge_kw, 2)

    def step_interval(self) -> None:
        """Advance simulation by one 15-minute interval and update EV/battery SOCs."""
        if not self.active_schedule:
            return
        idx = self.current_interval % 96
        iv = self.active_schedule.intervals[idx]
        dt = 0.25
        charger_map = {c.id: c for c in self.chargers}

        # Advance EV SOCs
        for ev in self.evs:
            pwr = iv.ev_allocations.get(ev.id, 0.0)
            if pwr > 0.05 and ev.battery_kwh > 0:
                ch = charger_map.get(ev.charger_id or "")
                eff = (
                    self.settings.dc_efficiency
                    if ch and ch.charger_type == ChargerType.DC
                    else self.settings.ac_efficiency
                )
                added = pwr * dt * eff
                max_add = max(0.0, (ev.target_soc - ev.current_soc) * ev.battery_kwh)
                actual_add = min(added, max_add)
                ev.delivered_kwh = round(ev.delivered_kwh + actual_add, 2)
                ev.current_soc = round(min(ev.target_soc, ev.current_soc + actual_add / ev.battery_kwh), 4)

        # Advance battery SOC
        if self.battery.capacity_kwh > 0:
            eta = self.battery.round_trip_efficiency**0.5
            delta_kwh = iv.battery_charge_kw * dt * eta - (iv.battery_discharge_kw * dt) / eta
            self.battery.current_soc = round(
                min(
                    self.battery.max_soc,
                    max(self.battery.min_soc, self.battery.current_soc + delta_kwh / self.battery.capacity_kwh),
                ),
                4,
            )

        imp_pos = max(0.0, iv.grid_import_kw)
        rate = tariff_rate_for_interval(idx, self.settings)
        self.cost_today = round(self.cost_today + imp_pos * dt * rate, 2)
        self.carbon_today_kg = round(
            self.carbon_today_kg + imp_pos * dt * self.settings.grid_emission_factor_kg_per_kwh,
            2,
        )

        self.current_interval = (self.current_interval + 1) % 96
        self.sim_seconds_of_day = float(self.current_interval * 900)
        self._apply_interval_telemetry()

    def trigger_scenario(self, scenario: ScenarioId | str) -> list[str]:
        """Execute a deterministic scenario through Event -> Risk -> Optimize -> Validate -> Applied."""
        scenario = ScenarioId(scenario)
        steps_trace: list[str] = []
        self.active_scenario = scenario
        rng = np.random.default_rng(self.settings.seed + 77)

        if scenario == ScenarioId.NORMAL:
            self.reset_site(self.settings.mode, self.settings.seed)
            steps_trace = ["Event", "Optimizing", "Validating", "Applied"]
            self.scenario_step = "Applied"
            return steps_trace

        self.scenario_step = "Event"
        steps_trace.append("Event")

        if scenario == ScenarioId.SUDDEN_ARRIVALS:
            # Add +30 EVs (or up to available chargers) immediately at current_interval
            available_chargers = [
                c
                for c in self.chargers
                if c.assigned_ev_id is None and c.status not in (ChargerStatus.FAULTED, ChargerStatus.OFFLINE)
            ]
            # Add 30 arrival requests across free or shared ports to model queue contention.
            to_add = 30
            added_count = 0
            for k in range(1, to_add + 1):
                if available_chargers:
                    ch = available_chargers.pop(0)
                else:
                    # Pick an existing AC port to demonstrate queue / contention sharing under panel limit
                    ch = self.chargers[(k - 1) % len(self.chargers)]
                ev_num = len(self.evs) + 1
                arr = self.current_interval
                dep = min(95, arr + int(rng.integers(10, 22)))
                bat = float(rng.choice([55.0, 70.0, 82.0]))
                soc = round(float(rng.uniform(0.15, 0.35)), 2)
                tgt = 0.88
                ev = EVState(
                    id=f"EV-S{ev_num:02d}",
                    label=f"EV-S{ev_num:02d}",
                    charger_id=ch.id,
                    battery_kwh=bat,
                    current_soc=soc,
                    target_soc=tgt,
                    max_charge_kw=ch.max_kw,
                    arrival_interval=arr,
                    departure_interval=dep,
                    priority=EVPriority.HIGH if k <= 5 else EVPriority.NORMAL,
                    requested_kwh=round((tgt - soc) * bat, 2),
                )
                if ch.assigned_ev_id is None:
                    ch.assigned_ev_id = ev.id
                self.evs.append(ev)
                added_count += 1

            self.bus.publish(
                agent="ChargerAgent",
                severity="warn",
                title="Sudden arrival surge (+30 EVs)",
                detail=f"{added_count} EVs plugged in simultaneously at {self._clock_label()}",
                interval_idx=self.current_interval,
            )

        elif scenario == ScenarioId.CAPACITY_REDUCTION:
            self.capacity_factor = 0.70
            self.bus.publish(
                agent="EnergyAgent",
                severity="crit",
                title="Transformer derate: Capacity reduced 30%",
                detail=(
                    f"Safe import ceiling dropped from {self.settings.safe_import_kw} kW "
                    f"to {self.effective_safe_limit_kw} kW"
                ),
                interval_idx=self.current_interval,
            )

        elif scenario == ScenarioId.CHARGER_FAILURE:
            target = next(
                (c for c in self.chargers if c.current_power_kw > 0.1),
                self.chargers[0],
            )
            ev_id = target.assigned_ev_id
            target.status = ChargerStatus.FAULTED
            target.current_power_kw = 0.0
            self.bus.publish(
                agent="ChargerAgent",
                severity="crit",
                title=f"Charger fault detected: {target.label}",
                detail=f"{target.label} tripped offline (0 kW); attempting EV reassignment",
                interval_idx=self.current_interval,
            )
            # Reassign affected EV to a healthy free charger if available
            if ev_id:
                ev = next((e for e in self.evs if e.id == ev_id), None)
                free_ch = next(
                    (
                        c
                        for c in self.chargers
                        if c.id != target.id
                        and c.assigned_ev_id is None
                        and c.status in (ChargerStatus.AVAILABLE, ChargerStatus.CHARGING)
                    ),
                    None,
                )
                if ev and free_ch:
                    ev.charger_id = free_ch.id
                    free_ch.assigned_ev_id = ev.id
                    target.assigned_ev_id = None
                    self.bus.publish(
                        agent="ChargerAgent",
                        severity="info",
                        title=f"Reassigned {ev.label} → {free_ch.label}",
                        detail=f"Moved session off faulted {target.label} onto healthy bay {free_ch.label}",
                        interval_idx=self.current_interval,
                    )

        elif scenario == ScenarioId.PEAK_DEMAND:
            # Spike building load during 17:00-21:00
            for t in range(68, 86):
                self.building_profile[t] = round(self.building_profile[t] * 1.45, 2)
            self.bus.publish(
                agent="EnergyAgent",
                severity="warn",
                title="Peak building HVAC surge detected",
                detail="Building baseline load +45% during peak tariff window (17:00–21:30)",
                interval_idx=self.current_interval,
            )

        elif scenario == ScenarioId.GRID_OUTAGE:
            self.grid_outage = True
            self.bus.publish(
                agent="EnergyAgent",
                severity="crit",
                title="GRID OUTAGE — Islanding mode active",
                detail="Utility import forced to 0.0 kW; supplying critical loads via Solar + Battery only",
                interval_idx=self.current_interval,
            )

        elif scenario == ScenarioId.SOLAR_SURPLUS:
            self.current_interval = 46  # 11:30 midday surplus
            self.solar_profile = [round(x * 1.55, 2) for x in self.solar_profile]
            self.solar.irradiance_profile = self.solar_profile
            for ev in self.evs[:12]:
                ev.arrival_interval = min(ev.arrival_interval, 44)
                ev.departure_interval = max(ev.departure_interval, 68)
            self.bus.publish(
                agent="EnergyAgent",
                severity="info",
                title="Solar surplus window (+55% PV irradiance)",
                detail="Shifting EV charging & battery charge into midday solar peak",
                interval_idx=self.current_interval,
            )

        elif scenario == ScenarioId.MASS_DEPARTURE:
            deadline = min(95, self.current_interval + 8)
            for ev in self.evs[:15]:
                ev.departure_interval = max(self.current_interval + 2, min(ev.departure_interval, deadline))
            self.bus.publish(
                agent="SiteAgent",
                severity="warn",
                title="Mass departure compression",
                detail=f"15 EVs compressed to depart within 2 hours (interval {deadline})",
                interval_idx=self.current_interval,
            )

        steps_trace.extend(["Load rises", "Risk detected", "Optimizing", "Validating", "Applied"])
        self.reoptimize(reason=f"Scenario: {scenario.value}")
        self._apply_interval_telemetry()
        self.sample_realtime_telemetry()
        self.scenario_step = "Applied"
        return steps_trace

    def update_charger(
        self, charger_id: str, status: ChargerStatus | None = None, max_kw: float | None = None
    ) -> ChargerState | None:
        ch = next((c for c in self.chargers if c.id == charger_id), None)
        if not ch:
            return None
        if status is not None:
            ch.status = status
            if status in (ChargerStatus.FAULTED, ChargerStatus.OFFLINE):
                ch.current_power_kw = 0.0
                self.bus.publish(
                    agent="ChargerAgent",
                    severity="crit",
                    title=f"Operator marked {ch.label} {status.value}",
                    detail=f"{ch.label} output forced to 0 kW; triggering re-optimization",
                    interval_idx=self.current_interval,
                )
            else:
                self.bus.publish(
                    agent="ChargerAgent",
                    severity="info",
                    title=f"Charger {ch.label} restored to {status.value}",
                    detail="Re-enabling port in optimization pool",
                    interval_idx=self.current_interval,
                )
        if max_kw is not None:
            ch.max_kw = max_kw
        self.reoptimize(reason=f"Charger {ch.label} updated")
        self._apply_interval_telemetry()
        return ch

    def add_ev(self, req: CreateEVRequest) -> EVState:
        free_ch = next(
            (
                c
                for c in self.chargers
                if c.assigned_ev_id is None and c.status not in (ChargerStatus.FAULTED, ChargerStatus.OFFLINE)
            ),
            self.chargers[0],
        )
        arr = req.arrival_interval if req.arrival_interval is not None else self.current_interval
        dep = req.departure_interval if req.departure_interval is not None else min(95, arr + 16)
        if dep <= arr:
            dep = min(95, arr + 4)
        ev = EVState(
            id=f"EV-{uuid.uuid4().hex[:4].upper()}",
            label=req.label,
            charger_id=free_ch.id,
            battery_kwh=req.battery_kwh,
            current_soc=req.current_soc,
            target_soc=req.target_soc,
            max_charge_kw=min(req.max_charge_kw, free_ch.max_kw),
            arrival_interval=arr,
            departure_interval=dep,
            priority=req.priority,
            requested_kwh=round(max(0.0, (req.target_soc - req.current_soc) * req.battery_kwh), 2),
        )
        if free_ch.assigned_ev_id is None:
            free_ch.assigned_ev_id = ev.id
        self.evs.append(ev)
        self.bus.publish(
            agent="ChargerAgent",
            severity="info",
            title=f"New EV arrived: {ev.label}",
            detail=f"Connected to {free_ch.label}, requesting {ev.requested_kwh} kWh by {self._clock_label(dep)}",
            interval_idx=self.current_interval,
        )
        self.reoptimize(reason=f"EV {ev.label} arrival")
        self._apply_interval_telemetry()
        return ev

    def update_ev_priority(self, ev_id: str, priority: EVPriority) -> EVState | None:
        ev = next((e for e in self.evs if e.id == ev_id), None)
        if not ev:
            return None
        ev.priority = priority
        self.bus.publish(
            agent="SiteAgent",
            severity="info",
            title=f"Priority updated: {ev.label} -> {priority.value}",
            detail="Re-optimizing fleet allocations",
            interval_idx=self.current_interval,
        )
        self.reoptimize(reason=f"EV {ev.label} priority -> {priority.value}")
        self._apply_interval_telemetry()
        return ev

    def update_settings(self, new_settings: SiteSettings) -> SiteSettings:
        mode_changed = new_settings.mode != self.settings.mode
        seed_changed = new_settings.seed != self.settings.seed
        self.settings = new_settings
        self.battery.strategy = new_settings.battery_strategy
        self.battery.capacity_kwh = new_settings.battery_kwh
        self.battery.max_charge_kw = new_settings.battery_max_kw
        self.battery.max_discharge_kw = new_settings.battery_max_kw
        if mode_changed or seed_changed:
            self.reset_site(new_settings.mode, new_settings.seed)
        else:
            self.reoptimize(reason="Settings updated")
            self._apply_interval_telemetry()
        return self.settings

    def set_battery_strategy(self, strategy: BatteryStrategy) -> BatteryState:
        self.settings.battery_strategy = strategy
        self.battery.strategy = strategy
        self.bus.publish(
            agent="EnergyAgent",
            severity="info",
            title=f"Battery strategy -> {strategy.value}",
            detail="Re-optimizing BESS charge/discharge dispatch",
            interval_idx=self.current_interval,
        )
        self.reoptimize(reason=f"Battery strategy {strategy.value}")
        self._apply_interval_telemetry()
        return self.battery

    def get_forecast(self, horizon_intervals: int = 96, fallback: str | None = None) -> ForecastResponse:
        actual_ev = [0.0] * 96
        if self.active_schedule:
            actual_ev = [iv.ev_charging_kw for iv in self.active_schedule.intervals]
        return self.forecaster.predict(
            settings=self.settings,
            horizon_intervals=horizon_intervals,
            actual_building_so_far=self.building_profile,
            actual_ev_so_far=actual_ev,
            current_interval=self.current_interval,
            force_fallback=fallback or self.forecast_fallback_mode,
        )

    def _clock_label(self, interval_idx: int | None = None) -> str:
        if interval_idx is None:
            secs = int(self.sim_seconds_of_day) % 86400
            hh = secs // 3600
            mm = (secs % 3600) // 60
            ss = secs % 60
            return f"{hh:02d}:{mm:02d}:{ss:02d}"
        idx = interval_idx % 96
        return f"{(idx * 15) // 60:02d}:{(idx * 15) % 60:02d}"

    def sync_realtime_clock(self) -> bool:
        """Sync clock to local OS time; returns True if the 15-min interval changed."""
        now = datetime.now().astimezone()
        self.sim_seconds_of_day = float(now.hour * 3600 + now.minute * 60 + now.second)
        new_iv = int(self.sim_seconds_of_day // 900) % 96
        if new_iv != self.current_interval:
            self.step_interval()
            self.current_interval = new_iv
            self._apply_interval_telemetry()
            return True
        return False

    def sample_realtime_telemetry(self) -> None:
        """Sample 1-Hz sub-interval meter readings strictly within validator limits."""
        idx = self.current_interval % 96
        iv = self.active_schedule.intervals[idx] if self.active_schedule else None
        base_b = iv.building_load_kw if iv else self.building_profile[idx]
        base_ev = iv.ev_charging_kw if iv else 0.0
        base_s = iv.solar_generation_kw if iv else self.solar_profile[idx]
        bat_pwr = (iv.battery_charge_kw - iv.battery_discharge_kw) if iv else 0.0
        safe_kw = self.effective_safe_limit_kw

        if self.grid_outage:
            b_live = base_b
            ev_live = base_ev
            s_live = base_s
            g_live = 0.0
        else:
            b_jitter = float(self._live_rng.normal(0.0, max(0.3, base_b * 0.012)))
            s_jitter = float(self._live_rng.normal(0.0, max(0.0, base_s * 0.015))) if base_s > 0.2 else 0.0
            ev_jitter = float(self._live_rng.normal(0.0, max(0.0, base_ev * 0.008))) if base_ev > 0.2 else 0.0
            b_live = round(max(5.0, base_b + b_jitter), 2)
            s_live = round(max(0.0, base_s + s_jitter), 2)
            ev_live = round(max(0.0, base_ev + ev_jitter), 2)
            g_raw = b_live + ev_live + bat_pwr - s_live
            if g_raw > safe_kw:
                excess = g_raw - safe_kw
                ev_live = round(max(0.0, ev_live - excess), 2)
                g_raw = b_live + ev_live + bat_pwr - s_live
            g_live = round(min(safe_kw, g_raw), 2)

        self.live_building_kw = b_live
        self.live_ev_kw = ev_live
        self.live_solar_kw = s_live
        self.live_battery_kw = round(bat_pwr, 2)
        self.live_grid_import_kw = g_live

        sample = LiveTelemetrySample(
            timestamp_label=self._clock_label(),
            building_load_kw=b_live,
            ev_load_kw=ev_live,
            solar_generation_kw=s_live,
            battery_power_kw=self.live_battery_kw,
            grid_import_kw=g_live,
            safe_import_kw=round(safe_kw if not self.grid_outage else 0.0, 2),
        )
        self.live_samples.append(sample)
        if len(self.live_samples) > 60:
            self.live_samples = self.live_samples[-60:]

    def get_overview(self) -> SiteOverview:
        idx = self.current_interval % 96
        if not self.live_samples:
            self.sample_realtime_telemetry()
        b_load = self.live_building_kw
        ev_load = self.live_ev_kw
        s_gen = self.live_solar_kw
        bat_pwr = self.live_battery_kw
        g_imp = self.live_grid_import_kw
        safe_kw = self.effective_safe_limit_kw
        util = round((g_imp / self.settings.safe_import_kw) * 100.0, 1) if self.settings.safe_import_kw > 0 else 0.0
        total_demand = max(1.0, b_load + ev_load)
        ren_share = round(min(100.0, (s_gen / total_demand) * 100.0), 1)

        if self.grid_outage:
            sys_status = "outage"
            tx_status = "crit"
        elif util >= 95.0 or any(c.status == ChargerStatus.FAULTED for c in self.chargers):
            sys_status = "critical" if util > 100.0 else "warning"
            tx_status = "crit" if util >= 95.0 else "warn"
        elif util >= 80.0:
            sys_status = "warning"
            tx_status = "warn"
        else:
            sys_status = "nominal"
            tx_status = "ok"

        present_evs = [e for e in self.evs if e.arrival_interval <= idx < e.departure_interval]
        active_sess = sum(1 for c in self.chargers if c.current_power_kw > 0.05)

        scale_text = (
            "Demo assumptions: 120 apartments, 30 AC ports @ 7.4 kW, 500 kVA transformer"
            if self.settings.mode == SiteMode.RESIDENTIAL
            else "Demo assumptions: 3,000 employees, 90 AC @ 11 kW + 10 DC @ 30 kW, 1,500 kVA transformer"
        )

        return SiteOverview(
            site_id=self.settings.site_id,
            site_name="GRIDMIND Residential Alpha"
            if self.settings.mode == SiteMode.RESIDENTIAL
            else "GRIDMIND Tech Park Campus",
            mode=self.settings.mode,
            scale_assumptions=scale_text,
            sim_running=self.sim_running,
            speed=self.settings.speed,
            current_interval=idx,
            sim_clock_label=self._clock_label(),
            grid_outage=self.grid_outage,
            capacity_factor=self.capacity_factor,
            active_scenario=self.active_scenario,
            scenario_step=self.scenario_step,
            evs_present=len(present_evs),
            active_sessions=active_sess,
            building_load_kw=round(b_load, 2),
            ev_load_kw=round(ev_load, 2),
            solar_generation_kw=round(s_gen, 2),
            battery_power_kw=round(bat_pwr, 2),
            grid_import_kw=round(g_imp, 2),
            safe_import_kw=round(safe_kw if not self.grid_outage else 0.0, 2),
            transformer_utilization_pct=util,
            renewable_share_pct=ren_share,
            cost_today=self.cost_today,
            currency=self.settings.currency,
            estimated_carbon_today_kg=self.carbon_today_kg,
            system_status=sys_status,
            transformer=TransformerState(
                id="TX-MAIN-01",
                name="Main Step-Down Transformer",
                rating_kva=self.settings.transformer_rating_kva,
                power_factor=self.settings.power_factor,
                safe_margin=self.settings.safe_margin,
                safe_import_kw=round(self.settings.safe_import_kw * self.capacity_factor, 2),
                current_load_kw=round(g_imp, 2),
                utilization_pct=util,
                status=tx_status,
            ),
            panels=self.panels,
            solar=self.solar,
            battery=self.battery,
            chargers=self.chargers,
            evs=self.evs,
            events=self.bus.list_events(),
            live_samples=list(self.live_samples),
            comparison=self.comparison
            or ComparisonMetrics(
                baseline_peak_kw=0.0,
                optimized_peak_kw=0.0,
                peak_reduction_kw=0.0,
                peak_reduction_pct=0.0,
                baseline_cost=0.0,
                optimized_cost=0.0,
                cost_savings=0.0,
                cost_savings_pct=0.0,
                baseline_delivered_pct=100.0,
                optimized_delivered_pct=100.0,
                baseline_fairness=1.0,
                optimized_fairness=1.0,
                baseline_overloads=0,
                optimized_overloads=0,
                currency=self.settings.currency,
                estimated_carbon_kg_baseline=0.0,
                estimated_carbon_kg_optimized=0.0,
                emission_factor_source=self.settings.emission_factor_source,
            ),
            forecast_mode=self.forecast_fallback_mode or "xgboost_ml",  # type: ignore[arg-type]
        )

    async def broadcast_snapshot(self, msg_type: str = "delta") -> None:
        if not self._ws_queues:
            return
        payload = json.dumps({"type": msg_type, "overview": self.get_overview().model_dump()})
        dead: list[asyncio.Queue[str]] = []
        for q in self._ws_queues:
            try:
                if q.qsize() > 4:
                    q.get_nowait()
                q.put_nowait(payload)
            except Exception:
                dead.append(q)
        for q in dead:
            self._ws_queues.discard(q)

    def subscribe_ws(self) -> asyncio.Queue[str]:
        q: asyncio.Queue[str] = asyncio.Queue(maxsize=8)
        self._ws_queues.add(q)
        return q

    def unsubscribe_ws(self, q: asyncio.Queue[str]) -> None:
        self._ws_queues.discard(q)


simulator = GridSimulator()
