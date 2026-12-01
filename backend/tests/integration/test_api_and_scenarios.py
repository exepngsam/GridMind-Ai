from fastapi.testclient import TestClient

from app.main import app
from app.schemas.domain import ChargerStatus, ScenarioId, SiteMode
from app.sim.engine import simulator


def test_all_scenarios_hold_constraints() -> None:
    simulator.reset_site(SiteMode.RESIDENTIAL, seed=42)

    # 1. Normal
    assert simulator.active_schedule is not None
    assert simulator.active_schedule.validation.approved is True
    for iv in simulator.active_schedule.intervals:
        assert iv.grid_import_kw <= simulator.settings.safe_import_kw + 0.05

    # 2. Sudden arrivals (+30 EVs)
    trace = simulator.trigger_scenario(ScenarioId.SUDDEN_ARRIVALS)
    assert "Applied" in trace
    assert simulator.active_schedule.validation.approved is True
    for iv in simulator.active_schedule.intervals:
        assert iv.grid_import_kw <= simulator.effective_safe_limit_kw + 0.05

    # 3. Capacity reduction 30%
    simulator.reset_site(SiteMode.RESIDENTIAL, seed=42)
    simulator.trigger_scenario(ScenarioId.CAPACITY_REDUCTION)
    assert simulator.capacity_factor == 0.70
    assert simulator.active_schedule.validation.approved is True
    for iv in simulator.active_schedule.intervals:
        assert iv.grid_import_kw <= simulator.effective_safe_limit_kw + 0.05

    # 4. Charger failure
    simulator.reset_site(SiteMode.RESIDENTIAL, seed=42)
    simulator.trigger_scenario(ScenarioId.CHARGER_FAILURE)
    faulted = [c for c in simulator.chargers if c.status == ChargerStatus.FAULTED]
    assert len(faulted) >= 1
    assert faulted[0].current_power_kw == 0.0
    assert simulator.active_schedule.validation.approved is True

    # 5. Grid outage
    simulator.reset_site(SiteMode.IT_PARK, seed=42)
    simulator.trigger_scenario(ScenarioId.GRID_OUTAGE)
    assert simulator.grid_outage is True
    assert simulator.active_schedule.validation.approved is True
    for iv in simulator.active_schedule.intervals:
        assert abs(iv.grid_import_kw) <= 0.05

    # 6. Solar surplus
    simulator.reset_site(SiteMode.IT_PARK, seed=42)
    simulator.trigger_scenario(ScenarioId.SOLAR_SURPLUS)
    assert simulator.active_schedule.validation.approved is True

    # 7. Reset returns to seed state
    simulator.reset_site(SiteMode.RESIDENTIAL, seed=42)
    assert simulator.grid_outage is False
    assert simulator.capacity_factor == 1.0
    assert len(simulator.evs) == 22


def test_rest_api_and_websocket_flow() -> None:
    with TestClient(app) as client:
        r = client.get("/health")
        assert r.status_code == 200
        assert r.json()["status"] == "ok"

        ov = client.get("/api/v1/sites/active/overview")
        assert ov.status_code == 200
        assert ov.json()["simulated_badge"] == "SIMULATED"

        fc_ml = client.get("/api/v1/forecast?horizon=96")
        assert fc_ml.status_code == 200
        assert fc_ml.json()["model_type"] == "xgboost_ml"

        fc_fallback = client.get("/api/v1/forecast?horizon=96&fallback=conservative_p90")
        assert fc_fallback.status_code == 200
        assert fc_fallback.json()["model_type"] == "conservative_p90_fallback"
        assert fc_fallback.json()["fallback_reason"] is not None

        cop = client.post(
            "/api/v1/copilot/query",
            json={"query": "Why did EV-14 get delayed?", "role": "operator"},
        )
        assert cop.status_code == 200
        assert "EV-14" in cop.json()["answer"]

        with client.websocket_connect("/ws/live") as ws:
            msg = ws.receive_json()
            assert msg["type"] == "snapshot"
            assert msg["overview"]["site_id"] == ov.json()["site_id"]
