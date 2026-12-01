from hypothesis import given
from hypothesis import settings as hyp_settings
from hypothesis import strategies as st

from app.optimize.solver import optimize_schedule
from app.schemas.domain import (
    BatteryState,
    BatteryStrategy,
    ChargerState,
    ChargerStatus,
    ChargerType,
    EVPriority,
    EVState,
    SiteSettings,
)
from app.validator.safety import build_safe_equal_share_schedule, validate_schedule


@hyp_settings(max_examples=20, deadline=None)
@given(
    n_evs=st.integers(min_value=1, max_value=18),
    safe_margin=st.floats(min_value=0.45, max_value=0.95),
    target_soc=st.floats(min_value=0.55, max_value=0.95),
    overload_kw=st.floats(min_value=10.0, max_value=200.0),
)
def test_property_optimizer_always_approved_and_overload_always_rejected(
    n_evs: int,
    safe_margin: float,
    target_soc: float,
    overload_kw: float,
) -> None:
    cfg = SiteSettings(safe_margin=safe_margin)
    chargers = [
        ChargerState(
            id=f"C-{i}",
            panel_id="P-1",
            label=f"C-{i}",
            charger_type=ChargerType.AC,
            max_kw=7.4,
            efficiency=0.92,
            status=ChargerStatus.AVAILABLE,
            current_power_kw=0.0,
        )
        for i in range(n_evs)
    ]
    evs = [
        EVState(
            id=f"E-{i}",
            label=f"E-{i}",
            charger_id=f"C-{i}",
            battery_kwh=60.0,
            current_soc=0.2,
            target_soc=target_soc,
            max_charge_kw=7.4,
            arrival_interval=10,
            departure_interval=60,
            priority=EVPriority.NORMAL,
            requested_kwh=(target_soc - 0.2) * 60.0,
        )
        for i in range(n_evs)
    ]
    bat = BatteryState(
        capacity_kwh=100.0,
        max_charge_kw=40.0,
        max_discharge_kw=40.0,
        current_soc=0.5,
        current_power_kw=0.0,
        strategy=BatteryStrategy.PEAK_SHAVING,
    )
    b_prof = [80.0] * 96
    s_prof = [20.0] * 96

    sched, _ = optimize_schedule(
        site_id=cfg.site_id,
        current_interval=0,
        horizon_intervals=96,
        building_profile=b_prof,
        solar_profile=s_prof,
        chargers=chargers,
        evs=evs,
        battery=bat,
        settings=cfg,
    )
    res = validate_schedule(sched, chargers, evs, bat, cfg)
    assert res.approved is True, f"Optimizer produced invalid schedule: {res.violations}"

    # Property 2: safe equal-share fallback is always approved
    safe_sched = build_safe_equal_share_schedule(
        site_id=cfg.site_id,
        start_interval=0,
        horizon_intervals=96,
        building_profile=b_prof,
        solar_profile=s_prof,
        chargers=chargers,
        evs=evs,
        battery=bat,
        settings=cfg,
    )
    assert safe_sched.validation.approved is True

    # Property 3: injecting any overload above safe_import_kw MUST be rejected
    tampered = sched.model_copy(deep=True)
    tampered.intervals[20].ev_allocations[evs[0].id] = (
        tampered.intervals[20].ev_allocations.get(evs[0].id, 0.0) + cfg.safe_import_kw + overload_kw
    )
    tampered.intervals[20].ev_charging_kw += cfg.safe_import_kw + overload_kw
    tampered.intervals[20].grid_import_kw += cfg.safe_import_kw + overload_kw
    tampered_res = validate_schedule(tampered, chargers, evs, bat, cfg)
    assert tampered_res.approved is False
