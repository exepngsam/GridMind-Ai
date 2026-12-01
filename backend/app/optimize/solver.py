"""OR-Tools GLOP linear optimization engine with deterministic greedy EDF fallback."""

from __future__ import annotations

import time
from datetime import datetime, timezone

from ortools.linear_solver import pywraplp

from app.schemas.domain import (
    BatteryState,
    BatteryStrategy,
    ChargerState,
    ChargerStatus,
    ChargerType,
    ComparisonMetrics,
    EVPriority,
    EVState,
    Schedule,
    ScheduleExplanation,
    ScheduleInterval,
    SiteSettings,
    UnmetEVRecord,
    ValidationResult,
)

PRIORITY_WEIGHT = {
    EVPriority.NORMAL: 1.0,
    EVPriority.HIGH: 1.8,
    EVPriority.CRITICAL: 3.2,
}


def tariff_rate_for_interval(interval_idx: int, settings: SiteSettings) -> float:
    hour = ((interval_idx % 96) * 15) // 60
    for band in settings.tariff:
        if band.start_hour <= hour < band.end_hour:
            return band.rate_per_kwh
    return 8.0


def jains_fairness(ratios: list[float]) -> float:
    if not ratios:
        return 1.0
    n = len(ratios)
    s = sum(ratios)
    s_sq = sum(r * r for r in ratios)
    if s_sq <= 1e-9:
        return 1.0
    return round(min(1.0, max(0.0, (s * s) / (n * s_sq))), 4)


def compute_uncoordinated_baseline(
    horizon_intervals: int,
    building_profile: list[float],
    solar_profile: list[float],
    chargers: list[ChargerState],
    evs: list[EVState],
    settings: SiteSettings,
    safe_limit_kw: float,
    grid_outage: bool = False,
) -> dict[str, float | int]:
    """Simulate naive plug-and-charge (no coordination) for honest comparison."""
    charger_map = {c.id: c for c in chargers}
    remaining = {e.id: max(0.0, (e.target_soc - e.current_soc) * e.battery_kwh) for e in evs}
    delivered = {e.id: 0.0 for e in evs}
    requested = {e.id: remaining[e.id] for e in evs}

    peak_kw = 0.0
    total_cost = 0.0
    overloads = 0
    total_grid_kwh = 0.0

    for t in range(horizon_intervals):
        b_load = building_profile[t]
        s_gen = solar_profile[t]
        ev_kw = 0.0
        for e in evs:
            if not (e.arrival_interval <= t < e.departure_interval):
                continue
            if e.charger_id not in charger_map:
                continue
            ch = charger_map[e.charger_id]
            if ch.status in (ChargerStatus.FAULTED, ChargerStatus.OFFLINE):
                continue
            if remaining[e.id] <= 0.01:
                continue
            eff = settings.dc_efficiency if ch.charger_type == ChargerType.DC else settings.ac_efficiency
            max_p = min(e.max_charge_kw, ch.max_kw, remaining[e.id] / (0.25 * eff))
            ev_kw += max_p
            e_added = max_p * 0.25 * eff
            remaining[e.id] = max(0.0, remaining[e.id] - e_added)
            delivered[e.id] += e_added

        grid_imp = b_load + ev_kw - s_gen
        peak_kw = max(peak_kw, grid_imp)
        if grid_imp > (0.0 if grid_outage else safe_limit_kw) + 1e-2:
            overloads += 1
        rate = tariff_rate_for_interval(t, settings)
        imp_pos = max(0.0, grid_imp)
        total_grid_kwh += imp_pos * 0.25
        total_cost += imp_pos * 0.25 * rate

    ratios = [min(1.0, delivered[e.id] / requested[e.id]) if requested[e.id] > 0.05 else 1.0 for e in evs]
    tot_req = sum(requested.values())
    tot_del = sum(delivered.values())
    del_pct = (tot_del / tot_req * 100.0) if tot_req > 0.05 else 100.0

    return {
        "peak_kw": round(peak_kw, 2),
        "cost": round(total_cost, 2),
        "delivered_pct": round(min(100.0, del_pct), 1),
        "fairness": jains_fairness(ratios),
        "overloads": overloads,
        "carbon_kg": round(total_grid_kwh * settings.grid_emission_factor_kg_per_kwh, 2),
    }


def optimize_schedule(
    site_id: str,
    current_interval: int,
    horizon_intervals: int,
    building_profile: list[float],
    solar_profile: list[float],
    chargers: list[ChargerState],
    evs: list[EVState],
    battery: BatteryState,
    settings: SiteSettings,
    safe_limit_kw: float | None = None,
    grid_outage: bool = False,
    time_limit_ms: int = 1800,
) -> tuple[Schedule, ComparisonMetrics]:
    """Run OR-Tools GLOP LP optimization, falling back to greedy EDF if solver fails."""
    t0 = time.perf_counter()
    limit_kw = safe_limit_kw if safe_limit_kw is not None else settings.safe_import_kw

    baseline = compute_uncoordinated_baseline(
        horizon_intervals=horizon_intervals,
        building_profile=building_profile,
        solar_profile=solar_profile,
        chargers=chargers,
        evs=evs,
        settings=settings,
        safe_limit_kw=limit_kw,
        grid_outage=grid_outage,
    )

    try:
        schedule = _solve_glop(
            site_id=site_id,
            current_interval=current_interval,
            horizon_intervals=horizon_intervals,
            building_profile=building_profile,
            solar_profile=solar_profile,
            chargers=chargers,
            evs=evs,
            battery=battery,
            settings=settings,
            limit_kw=limit_kw,
            grid_outage=grid_outage,
            baseline_peak=float(baseline["peak_kw"]),
            time_limit_ms=time_limit_ms,
        )
    except Exception:
        schedule = _greedy_edf(
            site_id=site_id,
            current_interval=current_interval,
            horizon_intervals=horizon_intervals,
            building_profile=building_profile,
            solar_profile=solar_profile,
            chargers=chargers,
            evs=evs,
            battery=battery,
            settings=settings,
            limit_kw=limit_kw,
            grid_outage=grid_outage,
            baseline_peak=float(baseline["peak_kw"]),
            elapsed_ms=(time.perf_counter() - t0) * 1000.0,
        )

    comparison = _build_comparison(schedule, evs, chargers, baseline, settings, limit_kw, grid_outage)
    return schedule, comparison


def _solve_glop(
    site_id: str,
    current_interval: int,
    horizon_intervals: int,
    building_profile: list[float],
    solar_profile: list[float],
    chargers: list[ChargerState],
    evs: list[EVState],
    battery: BatteryState,
    settings: SiteSettings,
    limit_kw: float,
    grid_outage: bool,
    baseline_peak: float,
    time_limit_ms: int,
) -> Schedule:
    t_start = time.perf_counter()
    solver = pywraplp.Solver.CreateSolver("GLOP")
    if solver is None:
        raise RuntimeError("GLOP solver unavailable")
    solver.SetTimeLimit(time_limit_ms)

    dt = 0.25
    charger_map = {c.id: c for c in chargers}
    active_evs = [e for e in evs if e.departure_interval > e.arrival_interval]

    # Per-EV per-interval charging power variables
    p_ev: dict[tuple[int, int], pywraplp.Variable] = {}
    ev_req: list[float] = []
    ev_eff: list[float] = []

    for ei, ev in enumerate(active_evs):
        req = max(0.0, (min(1.0, ev.target_soc) - ev.current_soc) * ev.battery_kwh)
        ev_req.append(req)
        ch = charger_map.get(ev.charger_id or "")
        if ch and ch.charger_type == ChargerType.DC:
            ev_eff.append(settings.dc_efficiency)
        else:
            ev_eff.append(settings.ac_efficiency)

        ch_ok = ch is not None and ch.status not in (
            ChargerStatus.FAULTED,
            ChargerStatus.OFFLINE,
        )
        upper_p = min(ev.max_charge_kw, ch.max_kw) if ch_ok and ch else 0.0

        for t in range(horizon_intervals):
            if ch_ok and ev.arrival_interval <= t < ev.departure_interval and req > 0.01:
                p_ev[(ei, t)] = solver.NumVar(0.0, upper_p, f"p_{ei}_{t}")

    # Battery variables
    has_bat = battery.capacity_kwh > 1.0 and battery.max_charge_kw > 0.1
    eta = battery.round_trip_efficiency**0.5
    b_chg = [solver.NumVar(0.0, battery.max_charge_kw if has_bat else 0.0, f"bc_{t}") for t in range(horizon_intervals)]
    b_dis = [
        solver.NumVar(0.0, battery.max_discharge_kw if has_bat else 0.0, f"bd_{t}") for t in range(horizon_intervals)
    ]
    b_soc = [
        solver.NumVar(
            battery.min_soc if has_bat else battery.current_soc,
            battery.max_soc if has_bat else battery.current_soc,
            f"bsoc_{t}",
        )
        for t in range(horizon_intervals + 1)
    ]
    solver.Add(b_soc[0] == battery.current_soc)
    if has_bat:
        for t in range(horizon_intervals):
            solver.Add(b_soc[t + 1] == b_soc[t] + (b_chg[t] * dt * eta - (b_dis[t] * dt) / eta) / battery.capacity_kwh)
        if battery.strategy == BatteryStrategy.BACKUP_RESERVE:
            for t in range(horizon_intervals):
                solver.Add(b_soc[t + 1] >= max(battery.min_soc, 0.60))

    # Grid import, solar curtailment (only during islanding), & peak demand variables
    grid_imp = [solver.NumVar(-5000.0, 0.0 if grid_outage else limit_kw, f"imp_{t}") for t in range(horizon_intervals)]
    s_curtail = [
        solver.NumVar(0.0, max(0.0, solar_profile[t]) if grid_outage else 0.0, f"scurt_{t}")
        for t in range(horizon_intervals)
    ]
    peak_var = solver.NumVar(0.0, 0.0 if grid_outage else limit_kw, "peak")

    for t in range(horizon_intervals):
        b_load = building_profile[t]
        s_gen = solar_profile[t]
        ev_terms = [p_ev[(ei, t)] for ei in range(len(active_evs)) if (ei, t) in p_ev]
        solver.Add(grid_imp[t] == b_load + solver.Sum(ev_terms) + b_chg[t] - (s_gen - s_curtail[t]) - b_dis[t])
        if grid_outage:
            solver.Add(grid_imp[t] == 0.0)
        solver.Add(peak_var >= grid_imp[t])

    # Per-charger capacity per interval
    charger_evs: dict[str, list[int]] = {}
    for ei, ev in enumerate(active_evs):
        if ev.charger_id:
            charger_evs.setdefault(ev.charger_id, []).append(ei)

    for cid, ev_indices in charger_evs.items():
        ch = charger_map.get(cid)
        if not ch or ch.status in (ChargerStatus.FAULTED, ChargerStatus.OFFLINE):
            continue
        for t in range(horizon_intervals):
            terms = [p_ev[(ei, t)] for ei in ev_indices if (ei, t) in p_ev]
            if terms:
                solver.Add(solver.Sum(terms) <= ch.max_kw)

    # Energy target & unmet variables + fairness min-ratio variable
    unmet_vars: list[pywraplp.Variable] = []
    min_ratio = solver.NumVar(0.0, 1.0, "min_ratio")
    for ei, ev in enumerate(active_evs):
        req = ev_req[ei]
        eff = ev_eff[ei]
        delivered_expr = solver.Sum([p_ev[(ei, t)] * dt * eff for t in range(horizon_intervals) if (ei, t) in p_ev])
        solver.Add(delivered_expr <= req)
        u = solver.NumVar(0.0, max(0.0, req), f"unmet_{ei}")
        solver.Add(u >= req - delivered_expr)
        unmet_vars.append(u)
        if req > 0.1:
            solver.Add(min_ratio <= delivered_expr / req)

    # Objective function
    w = settings.weights
    obj = solver.Objective()
    obj.SetMinimization()

    obj.SetCoefficient(peak_var, w.peak_demand * 15.0)
    obj.SetCoefficient(min_ratio, -w.fairness * 45.0)

    for ei, ev in enumerate(active_evs):
        pw = PRIORITY_WEIGHT[ev.priority]
        obj.SetCoefficient(unmet_vars[ei], w.unmet_energy * pw * 12.0)

    for t in range(horizon_intervals):
        rate = tariff_rate_for_interval(t, settings)
        carbon_cost = settings.grid_emission_factor_kg_per_kwh * w.carbon * 4.0
        obj.SetCoefficient(grid_imp[t], (w.energy_cost * rate + carbon_cost) * dt)
        # Tiny battery throughput regularization prevents simultaneous charge+discharge
        obj.SetCoefficient(b_chg[t], 0.02)
        obj.SetCoefficient(b_dis[t], 0.02)
        obj.SetCoefficient(s_curtail[t], 0.05)
        if battery.strategy == BatteryStrategy.SELF_CONSUMPTION:
            obj.SetCoefficient(b_chg[t], 0.005)
        # Slight preference for earlier completion among equal-tariff slots
        for ei in range(len(active_evs)):
            if (ei, t) in p_ev:
                obj.SetCoefficient(p_ev[(ei, t)], 0.0005 * t)

    status = solver.Solve()
    elapsed_ms = (time.perf_counter() - t_start) * 1000.0
    if status not in (pywraplp.Solver.OPTIMAL, pywraplp.Solver.FEASIBLE):
        raise RuntimeError(f"GLOP solver failed with status {status}")

    intervals: list[ScheduleInterval] = []
    ev_delivered = {e.id: 0.0 for e in active_evs}
    binding_notes: list[str] = []
    high_util_windows: list[str] = []

    for t in range(horizon_intervals):
        ev_alloc: dict[str, float] = {}
        ch_alloc: dict[str, float] = {}
        for ei, ev in enumerate(active_evs):
            if (ei, t) in p_ev:
                val = round(max(0.0, p_ev[(ei, t)].solution_value()), 2)
                if val > 0.02:
                    ev_alloc[ev.id] = val
                    ev_delivered[ev.id] += val * dt * ev_eff[ei]
                    if ev.charger_id:
                        ch_alloc[ev.charger_id] = round(ch_alloc.get(ev.charger_id, 0.0) + val, 2)

        bc = round(max(0.0, b_chg[t].solution_value()), 2)
        bd = round(max(0.0, b_dis[t].solution_value()), 2)
        # Clean numerical residual if both > 0
        if bc > 0 and bd > 0:
            net = bc - bd
            if net >= 0:
                bc, bd = round(net, 2), 0.0
            else:
                bc, bd = 0.0, round(-net, 2)

        ev_sum = round(sum(ev_alloc.values()), 2)
        b_load = round(building_profile[t], 2)
        s_gen = round(max(0.0, solar_profile[t] - s_curtail[t].solution_value()), 2)
        g_imp = round(b_load + ev_sum + bc - s_gen - bd, 2)
        util_pct = round((g_imp / limit_kw) * 100.0, 1) if limit_kw > 0 else 0.0
        hh = (t * 15) // 60
        mm = (t * 15) % 60
        ts = f"{hh:02d}:{mm:02d}"
        if util_pct >= 96.0:
            high_util_windows.append(ts)

        intervals.append(
            ScheduleInterval(
                interval_idx=t,
                timestamp_label=ts,
                building_load_kw=b_load,
                solar_generation_kw=s_gen,
                battery_charge_kw=bc,
                battery_discharge_kw=bd,
                ev_charging_kw=ev_sum,
                grid_import_kw=g_imp,
                safe_import_kw=round(limit_kw, 2),
                transformer_utilization_pct=util_pct,
                ev_allocations=ev_alloc,
                charger_allocations=ch_alloc,
            )
        )

    if high_util_windows:
        binding_notes.append(
            f"Transformer limit ({limit_kw:.1f} kW) binding at "
            f"{high_util_windows[0]}–{high_util_windows[-1]} ({len(high_util_windows)} intervals)"
        )
    if grid_outage:
        binding_notes.append("Grid outage constraint active: grid_import = 0.0 kW")
    faulted = [c.label for c in chargers if c.status in (ChargerStatus.FAULTED, ChargerStatus.OFFLINE)]
    if faulted:
        binding_notes.append(f"Offline/faulted chargers zeroed: {', '.join(faulted[:5])}")

    ratios: list[float] = []
    unmet_records: list[UnmetEVRecord] = []
    for ei, ev in enumerate(active_evs):
        req = ev_req[ei]
        deliv = round(ev_delivered[ev.id], 2)
        ratios.append(min(1.0, deliv / req) if req > 0.05 else 1.0)
        if req - deliv > 0.5:
            ch = charger_map.get(ev.charger_id or "")
            if not ch or ch.status in (ChargerStatus.FAULTED, ChargerStatus.OFFLINE):
                reason = f"Assigned charger {ch.label if ch else 'N/A'} is {ch.status.value if ch else 'unavailable'}"
            elif (ev.departure_interval - ev.arrival_interval) * dt * min(ev.max_charge_kw, ch.max_kw) * ev_eff[
                ei
            ] < req:
                reason = (
                    f"Dwell window ({(ev.departure_interval - ev.arrival_interval) * 15} min) "
                    f"too short for {req:.1f} kWh at {min(ev.max_charge_kw, ch.max_kw):.1f} kW"
                )
            else:
                reason = "Transformer safe import limit & peak tariff prioritization deferred lower-priority load"
            unmet_records.append(
                UnmetEVRecord(
                    ev_id=ev.id,
                    label=ev.label,
                    delivered_kwh=deliv,
                    requested_kwh=round(req, 2),
                    shortfall_kwh=round(req - deliv, 2),
                    reason=reason,
                )
            )

    peak_opt = max((i.grid_import_kw for i in intervals), default=0.0)
    return Schedule(
        id=f"sched-glop-{int(time.time() * 1000)}",
        site_id=site_id,
        created_at=datetime.now(timezone.utc).isoformat(),
        horizon_intervals=horizon_intervals,
        grid_outage=grid_outage,
        intervals=intervals,
        explanation=ScheduleExplanation(
            solver_used="ortools_glop",
            solve_time_ms=round(elapsed_ms, 2),
            binding_constraints=binding_notes or ["All EV requests satisfied below transformer ceiling"],
            peak_baseline_kw=baseline_peak,
            peak_optimized_kw=round(peak_opt, 2),
            peak_shaved_kw=round(max(0.0, baseline_peak - peak_opt), 2),
            jains_fairness_index=jains_fairness(ratios),
            unmet_evs=unmet_records,
        ),
        validation=ValidationResult(approved=False, violations=["Pending validator check"], checked_at=""),
    )


def _greedy_edf(
    site_id: str,
    current_interval: int,
    horizon_intervals: int,
    building_profile: list[float],
    solar_profile: list[float],
    chargers: list[ChargerState],
    evs: list[EVState],
    battery: BatteryState,
    settings: SiteSettings,
    limit_kw: float,
    grid_outage: bool,
    baseline_peak: float,
    elapsed_ms: float,
) -> Schedule:
    """Earliest-Deadline-First deterministic fallback allocator."""
    dt = 0.25
    charger_map = {c.id: c for c in chargers}
    remaining = {e.id: max(0.0, (min(1.0, e.target_soc) - e.current_soc) * e.battery_kwh) for e in evs}
    delivered = {e.id: 0.0 for e in evs}
    sorted_evs = sorted(
        evs,
        key=lambda e: (-PRIORITY_WEIGHT[e.priority], e.departure_interval, e.id),
    )

    bat_soc = battery.current_soc
    eta = battery.round_trip_efficiency**0.5
    intervals: list[ScheduleInterval] = []

    for t in range(horizon_intervals):
        b_load = building_profile[t]
        s_gen = solar_profile[t]
        max_grid = 0.0 if grid_outage else limit_kw

        # Simple battery discharge if needed for headroom
        bd = 0.0
        bc = 0.0
        headroom = max_grid + s_gen - b_load
        if headroom < 0 and battery.capacity_kwh > 0 and bat_soc > battery.min_soc:
            avail_kwh = (bat_soc - battery.min_soc) * battery.capacity_kwh * eta
            bd = min(battery.max_discharge_kw, -headroom, avail_kwh / dt)
            bat_soc -= (bd * dt) / (eta * battery.capacity_kwh)
            headroom += bd

        headroom = max(0.0, headroom)
        ev_alloc: dict[str, float] = {}
        ch_alloc: dict[str, float] = {}

        for ev in sorted_evs:
            if headroom <= 0.05:
                break
            if not (ev.arrival_interval <= t < ev.departure_interval):
                continue
            if remaining[ev.id] <= 0.05 or not ev.charger_id:
                continue
            ch = charger_map.get(ev.charger_id)
            if not ch or ch.status in (ChargerStatus.FAULTED, ChargerStatus.OFFLINE):
                continue
            eff = settings.dc_efficiency if ch.charger_type == ChargerType.DC else settings.ac_efficiency
            ch_rem = max(0.0, ch.max_kw - ch_alloc.get(ch.id, 0.0))
            pwr = round(min(headroom, ev.max_charge_kw, ch_rem, remaining[ev.id] / (dt * eff)), 2)
            if pwr > 0.02:
                ev_alloc[ev.id] = pwr
                ch_alloc[ch.id] = round(ch_alloc.get(ch.id, 0.0) + pwr, 2)
                added = pwr * dt * eff
                remaining[ev.id] = max(0.0, remaining[ev.id] - added)
                delivered[ev.id] += added
                headroom -= pwr

        ev_sum = round(sum(ev_alloc.values()), 2)
        g_imp = round(b_load + ev_sum + bc - s_gen - bd, 2)
        hh = (t * 15) // 60
        mm = (t * 15) % 60
        intervals.append(
            ScheduleInterval(
                interval_idx=t,
                timestamp_label=f"{hh:02d}:{mm:02d}",
                building_load_kw=round(b_load, 2),
                solar_generation_kw=round(s_gen, 2),
                battery_charge_kw=round(bc, 2),
                battery_discharge_kw=round(bd, 2),
                ev_charging_kw=ev_sum,
                grid_import_kw=g_imp,
                safe_import_kw=round(limit_kw, 2),
                transformer_utilization_pct=round((g_imp / limit_kw) * 100.0, 1) if limit_kw > 0 else 0.0,
                ev_allocations=ev_alloc,
                charger_allocations=ch_alloc,
            )
        )

    ratios: list[float] = []
    unmet_records: list[UnmetEVRecord] = []
    for ev in evs:
        req = max(0.0, (min(1.0, ev.target_soc) - ev.current_soc) * ev.battery_kwh)
        deliv = round(delivered[ev.id], 2)
        ratios.append(min(1.0, deliv / req) if req > 0.05 else 1.0)
        if req - deliv > 0.5:
            unmet_records.append(
                UnmetEVRecord(
                    ev_id=ev.id,
                    label=ev.label,
                    delivered_kwh=deliv,
                    requested_kwh=round(req, 2),
                    shortfall_kwh=round(req - deliv, 2),
                    reason="Greedy EDF fallback prioritized earlier departures under capacity ceiling",
                )
            )

    peak_opt = max((i.grid_import_kw for i in intervals), default=0.0)
    return Schedule(
        id=f"sched-edf-{int(time.time() * 1000)}",
        site_id=site_id,
        created_at=datetime.now(timezone.utc).isoformat(),
        horizon_intervals=horizon_intervals,
        grid_outage=grid_outage,
        intervals=intervals,
        explanation=ScheduleExplanation(
            solver_used="greedy_edf_fallback",
            solve_time_ms=round(elapsed_ms, 2),
            binding_constraints=["Greedy Earliest-Deadline-First fallback active"],
            peak_baseline_kw=baseline_peak,
            peak_optimized_kw=round(peak_opt, 2),
            peak_shaved_kw=round(max(0.0, baseline_peak - peak_opt), 2),
            jains_fairness_index=jains_fairness(ratios),
            unmet_evs=unmet_records,
        ),
        validation=ValidationResult(approved=False, violations=["Pending validator check"], checked_at=""),
    )


def _build_comparison(
    schedule: Schedule,
    evs: list[EVState],
    chargers: list[ChargerState],
    baseline: dict[str, float | int],
    settings: SiteSettings,
    limit_kw: float,
    grid_outage: bool,
) -> ComparisonMetrics:
    dt = 0.25
    charger_map = {c.id: c for c in chargers}
    ev_map = {e.id: e for e in evs}
    delivered = {e.id: 0.0 for e in evs}
    opt_cost = 0.0
    opt_grid_kwh = 0.0
    opt_overloads = 0

    for iv in schedule.intervals:
        rate = tariff_rate_for_interval(iv.interval_idx, settings)
        imp_pos = max(0.0, iv.grid_import_kw)
        opt_cost += imp_pos * dt * rate
        opt_grid_kwh += imp_pos * dt
        if iv.grid_import_kw > (0.0 if grid_outage else limit_kw) + 1e-2:
            opt_overloads += 1
        for ev_id, pwr in iv.ev_allocations.items():
            ev = ev_map.get(ev_id)
            if not ev:
                continue
            ch = charger_map.get(ev.charger_id or "")
            eff = settings.dc_efficiency if ch and ch.charger_type == ChargerType.DC else settings.ac_efficiency
            delivered[ev_id] += pwr * dt * eff

    tot_req = sum(max(0.0, (min(1.0, e.target_soc) - e.current_soc) * e.battery_kwh) for e in evs)
    tot_del = sum(delivered.values())
    opt_del_pct = min(100.0, (tot_del / tot_req * 100.0) if tot_req > 0.05 else 100.0)

    b_peak = float(baseline["peak_kw"])
    o_peak = schedule.explanation.peak_optimized_kw
    peak_red = max(0.0, b_peak - o_peak)
    peak_red_pct = (peak_red / b_peak * 100.0) if b_peak > 0.1 else 0.0

    b_cost = float(baseline["cost"])
    cost_sav = b_cost - opt_cost
    cost_sav_pct = (cost_sav / b_cost * 100.0) if b_cost > 0.1 else 0.0

    return ComparisonMetrics(
        baseline_peak_kw=round(b_peak, 2),
        optimized_peak_kw=round(o_peak, 2),
        peak_reduction_kw=round(peak_red, 2),
        peak_reduction_pct=round(peak_red_pct, 1),
        baseline_cost=round(b_cost, 2),
        optimized_cost=round(opt_cost, 2),
        cost_savings=round(cost_sav, 2),
        cost_savings_pct=round(cost_sav_pct, 1),
        baseline_delivered_pct=float(baseline["delivered_pct"]),
        optimized_delivered_pct=round(opt_del_pct, 1),
        baseline_fairness=float(baseline["fairness"]),
        optimized_fairness=schedule.explanation.jains_fairness_index,
        baseline_overloads=int(baseline["overloads"]),
        optimized_overloads=opt_overloads,
        currency=settings.currency,
        estimated_carbon_kg_baseline=float(baseline["carbon_kg"]),
        estimated_carbon_kg_optimized=round(opt_grid_kwh * settings.grid_emission_factor_kg_per_kwh, 2),
        emission_factor_source=settings.emission_factor_source,
    )
