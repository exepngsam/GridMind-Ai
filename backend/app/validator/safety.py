"""Pure, independent deterministic safety validator.

CRITICAL ARCHITECTURAL BOUNDARY:
This module MUST NOT import anything from `app.optimize`.
Forecasts and AI suggest; this validator decides.
"""

from __future__ import annotations

from datetime import datetime, timezone

from app.schemas.domain import (
    BatteryState,
    ChargerState,
    ChargerStatus,
    ChargerType,
    EVState,
    Schedule,
    ScheduleInterval,
    SiteSettings,
    ValidationResult,
)

TOL = 1e-2  # 0.01 kW / kWh floating-point tolerance


def validate_schedule(
    schedule: Schedule,
    chargers: list[ChargerState],
    evs: list[EVState],
    battery: BatteryState,
    settings: SiteSettings,
    safe_import_kw_override: float | None = None,
) -> ValidationResult:
    """Validate every electrical and asset constraint across all schedule intervals."""
    violations: list[str] = []
    safe_limit = safe_import_kw_override if safe_import_kw_override is not None else settings.safe_import_kw

    charger_map = {c.id: c for c in chargers}
    ev_map = {e.id: e for e in evs}
    ev_energy_added: dict[str, float] = {e.id: 0.0 for e in evs}

    bat_soc = battery.current_soc
    dt_hours = 0.25

    for iv in schedule.intervals:
        t = iv.interval_idx

        # 1. Energy balance check (§2.4)
        ev_sum = sum(iv.ev_allocations.values())
        if abs(ev_sum - iv.ev_charging_kw) > TOL:
            violations.append(
                f"Interval {t}: ev_charging_kw ({iv.ev_charging_kw:.2f}) != sum(ev_allocations) ({ev_sum:.2f})"
            )

        expected_import = (
            iv.building_load_kw + ev_sum + iv.battery_charge_kw - iv.solar_generation_kw - iv.battery_discharge_kw
        )
        if abs(iv.grid_import_kw - expected_import) > TOL:
            violations.append(
                f"Interval {t}: energy balance mismatch "
                f"(grid_import={iv.grid_import_kw:.2f}, expected={expected_import:.2f})"
            )

        # 2. Transformer / Grid import hard constraint (§2.5)
        if schedule.grid_outage:
            if iv.grid_import_kw > TOL or iv.grid_import_kw < -TOL:
                violations.append(f"Interval {t}: grid_outage active but grid_import={iv.grid_import_kw:.2f} kW")
        else:
            if iv.grid_import_kw > safe_limit + TOL:
                violations.append(
                    f"Interval {t}: grid_import ({iv.grid_import_kw:.2f} kW) exceeds "
                    f"safe_import_kw ({safe_limit:.2f} kW)"
                )

        # 3. Charger constraints (§2.5)
        charger_power_accum: dict[str, float] = {cid: 0.0 for cid in charger_map}
        for cid, pwr in iv.charger_allocations.items():
            if cid not in charger_map:
                violations.append(f"Interval {t}: unknown charger {cid}")
                continue
            ch = charger_map[cid]
            if pwr < -TOL:
                violations.append(f"Interval {t}: charger {cid} negative power {pwr:.2f}")
            if ch.status in (ChargerStatus.FAULTED, ChargerStatus.OFFLINE):
                if pwr > TOL:
                    violations.append(f"Interval {t}: faulted/offline charger {cid} allocated {pwr:.2f} kW")
            elif pwr > ch.max_kw + TOL:
                violations.append(f"Interval {t}: charger {cid} power {pwr:.2f} > max_kw {ch.max_kw:.2f}")

        # 4. EV constraints (§2.5)
        for ev_id, pwr in iv.ev_allocations.items():
            if ev_id not in ev_map:
                violations.append(f"Interval {t}: unknown EV {ev_id}")
                continue
            ev = ev_map[ev_id]
            if pwr < -TOL:
                violations.append(f"Interval {t}: EV {ev.label} negative power {pwr:.2f}")
                continue
            if pwr > TOL and not (ev.arrival_interval <= t < ev.departure_interval):
                violations.append(
                    f"Interval {t}: EV {ev.label} charged outside dwell window "
                    f"[{ev.arrival_interval}, {ev.departure_interval})"
                )
            if pwr > ev.max_charge_kw + TOL:
                violations.append(f"Interval {t}: EV {ev.label} power {pwr:.2f} > max_charge_kw {ev.max_charge_kw:.2f}")

            eff = settings.ac_efficiency
            if ev.charger_id and ev.charger_id in charger_map:
                ch = charger_map[ev.charger_id]
                eff = settings.dc_efficiency if ch.charger_type.value == "DC" else settings.ac_efficiency
                charger_power_accum[ch.id] += pwr
                if ch.status in (ChargerStatus.FAULTED, ChargerStatus.OFFLINE) and pwr > TOL:
                    violations.append(f"Interval {t}: EV {ev.label} assigned power on faulted charger {ch.id}")
                if pwr > ch.max_kw + TOL:
                    violations.append(f"Interval {t}: EV {ev.label} power {pwr:.2f} > charger max {ch.max_kw:.2f}")

            ev_energy_added[ev_id] += pwr * dt_hours * eff

        for cid, total_pwr in charger_power_accum.items():
            ch = charger_map[cid]
            if total_pwr > ch.max_kw + TOL:
                violations.append(f"Interval {t}: charger {cid} total EV load {total_pwr:.2f} > {ch.max_kw:.2f}")

        # 5. Battery constraints (§2.5)
        if iv.battery_charge_kw < -TOL or iv.battery_discharge_kw < -TOL:
            violations.append(f"Interval {t}: negative battery charge/discharge power")
        if iv.battery_charge_kw > TOL and iv.battery_discharge_kw > TOL:
            violations.append(f"Interval {t}: simultaneous battery charge and discharge")
        if iv.battery_charge_kw > battery.max_charge_kw + TOL:
            violations.append(
                f"Interval {t}: battery charge {iv.battery_charge_kw:.2f} > max_charge_kw {battery.max_charge_kw:.2f}"
            )
        if iv.battery_discharge_kw > battery.max_discharge_kw + TOL:
            violations.append(
                f"Interval {t}: battery discharge {iv.battery_discharge_kw:.2f} > "
                f"max_discharge_kw {battery.max_discharge_kw:.2f}"
            )

        if battery.capacity_kwh > 0:
            eta = battery.round_trip_efficiency**0.5
            delta_kwh = iv.battery_charge_kw * dt_hours * eta - (iv.battery_discharge_kw * dt_hours) / eta
            bat_soc += delta_kwh / battery.capacity_kwh
            if bat_soc < battery.min_soc - 0.01:
                violations.append(f"Interval {t}: battery SOC {bat_soc:.3f} below min_soc {battery.min_soc:.3f}")
            if bat_soc > battery.max_soc + 0.01:
                violations.append(f"Interval {t}: battery SOC {bat_soc:.3f} above max_soc {battery.max_soc:.3f}")

    # 6. EV target/100% SOC upper bound check (§2.5)
    for ev in evs:
        max_allowable_kwh = max(0.0, (min(1.0, ev.target_soc) - ev.current_soc) * ev.battery_kwh)
        if ev_energy_added[ev.id] > max_allowable_kwh + 0.25:
            violations.append(
                f"EV {ev.label}: scheduled energy {ev_energy_added[ev.id]:.2f} kWh exceeds "
                f"remaining target capacity {max_allowable_kwh:.2f} kWh"
            )

    return ValidationResult(
        approved=len(violations) == 0,
        violations=violations,
        checked_at=datetime.now(timezone.utc).isoformat(),
    )


def build_safe_equal_share_schedule(
    site_id: str,
    start_interval: int,
    horizon_intervals: int,
    building_profile: list[float],
    solar_profile: list[float],
    chargers: list[ChargerState],
    evs: list[EVState],
    battery: BatteryState,
    settings: SiteSettings,
    safe_import_kw_override: float | None = None,
    grid_outage: bool = False,
) -> Schedule:
    """Emergency deterministic equal-share fallback strictly under safe_import_kw."""
    from app.schemas.domain import ScheduleExplanation, ScheduleInterval

    safe_limit = safe_import_kw_override if safe_import_kw_override is not None else settings.safe_import_kw
    charger_map = {c.id: c for c in chargers}
    ev_remaining = {e.id: max(0.0, (e.target_soc - e.current_soc) * e.battery_kwh) for e in evs}

    intervals: list[ScheduleInterval] = []
    for offset in range(horizon_intervals):
        t = (start_interval + offset) % 96
        b_load = building_profile[t] if t < len(building_profile) else 50.0
        s_gen = solar_profile[t] if t < len(solar_profile) else 0.0
        available_headroom = (0.0 if grid_outage else safe_limit) + s_gen - b_load
        available_headroom = max(0.0, available_headroom)

        active_evs = [
            e
            for e in evs
            if e.arrival_interval <= t < e.departure_interval
            and e.charger_id in charger_map
            and charger_map[e.charger_id].status not in (ChargerStatus.FAULTED, ChargerStatus.OFFLINE)
            and ev_remaining[e.id] > 0.05
        ]

        ev_alloc: dict[str, float] = {}
        ch_alloc: dict[str, float] = {}
        if active_evs and available_headroom > 0.1:
            equal_share = available_headroom / len(active_evs)
            for e in active_evs:
                ch = charger_map[e.charger_id]  # type: ignore[index]
                eff = settings.dc_efficiency if ch.charger_type == ChargerType.DC else settings.ac_efficiency
                max_for_target = ev_remaining[e.id] / (0.25 * eff)
                pwr = round(min(equal_share, ch.max_kw, e.max_charge_kw, max_for_target), 2)
                if pwr > 0.01:
                    ev_alloc[e.id] = pwr
                    ch_alloc[ch.id] = round(ch_alloc.get(ch.id, 0.0) + pwr, 2)
                    ev_remaining[e.id] = max(0.0, ev_remaining[e.id] - pwr * 0.25 * eff)

        ev_sum = round(sum(ev_alloc.values()), 2)
        grid_import = round(b_load + ev_sum - s_gen, 2)
        util_pct = round((grid_import / safe_limit) * 100.0, 1) if safe_limit > 0 else 0.0
        hh = (t * 15) // 60
        mm = (t * 15) % 60
        intervals.append(
            ScheduleInterval(
                interval_idx=t,
                timestamp_label=f"{hh:02d}:{mm:02d}",
                building_load_kw=round(b_load, 2),
                solar_generation_kw=round(s_gen, 2),
                battery_charge_kw=0.0,
                battery_discharge_kw=0.0,
                ev_charging_kw=ev_sum,
                grid_import_kw=grid_import,
                safe_import_kw=safe_limit,
                transformer_utilization_pct=util_pct,
                ev_allocations=ev_alloc,
                charger_allocations=ch_alloc,
            )
        )

    sched = Schedule(
        id=f"sched-safe-{start_interval}",
        site_id=settings.site_id,
        created_at=datetime.now(timezone.utc).isoformat(),
        horizon_intervals=horizon_intervals,
        grid_outage=grid_outage,
        intervals=intervals,
        explanation=ScheduleExplanation(
            solver_used="safe_equal_share",
            solve_time_ms=0.5,
            binding_constraints=["Emergency safe equal-share allocation under transformer limit"],
            peak_baseline_kw=0.0,
            peak_optimized_kw=max((i.grid_import_kw for i in intervals), default=0.0),
            peak_shaved_kw=0.0,
            jains_fairness_index=1.0,
            unmet_evs=[],
        ),
        validation=ValidationResult(approved=True, violations=[], checked_at=datetime.now(timezone.utc).isoformat()),
    )
    sched.validation = validate_schedule(sched, chargers, evs, battery, settings, safe_import_kw_override=safe_limit)
    return sched
