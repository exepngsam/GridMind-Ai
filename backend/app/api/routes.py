"""FastAPI REST routes matching §8 API contract."""

from __future__ import annotations

import csv
import io

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import StreamingResponse

from app.copilot.service import answer_copilot_query
from app.schemas.domain import (
    BatteryState,
    BatteryStrategy,
    ChargerState,
    CopilotRequest,
    CopilotResponse,
    CreateEVRequest,
    EVState,
    ForecastResponse,
    OptimizationRunRequest,
    ScenarioRequest,
    Schedule,
    SiteMode,
    SiteOverview,
    SiteSettings,
    UpdateChargerRequest,
    UpdateEVPriorityRequest,
)
from app.sim.engine import simulator

router = APIRouter(prefix="/api/v1")


def _err(status: int, code: str, message: str, details: dict | None = None) -> HTTPException:
    return HTTPException(
        status_code=status,
        detail={"code": code, "message": message, "details": details or {}},
    )


@router.get("/sites")
async def list_sites() -> list[dict]:
    ov = simulator.get_overview()
    return [
        {
            "site_id": ov.site_id,
            "site_name": ov.site_name,
            "mode": ov.mode.value,
            "safe_import_kw": ov.safe_import_kw,
            "scale_assumptions": ov.scale_assumptions,
        }
    ]


@router.post("/sites/mode", response_model=SiteOverview)
async def switch_site_mode(mode: SiteMode) -> SiteOverview:
    simulator.reset_site(mode=mode)
    await simulator.broadcast_snapshot("snapshot")
    return simulator.get_overview()


@router.get("/sites/{site_id}/overview", response_model=SiteOverview)
async def get_site_overview(site_id: str) -> SiteOverview:
    ov = simulator.get_overview()
    if site_id not in (ov.site_id, "active"):
        raise _err(404, "SITE_NOT_FOUND", f"Site {site_id} not found")
    return ov


@router.get("/evs", response_model=list[EVState])
async def list_evs() -> list[EVState]:
    return simulator.evs


@router.post("/evs", response_model=EVState, status_code=201)
async def create_ev(req: CreateEVRequest) -> EVState:
    ev = simulator.add_ev(req)
    await simulator.broadcast_snapshot("delta")
    return ev


@router.patch("/evs/{ev_id}/priority", response_model=EVState)
async def patch_ev_priority(ev_id: str, req: UpdateEVPriorityRequest) -> EVState:
    ev = simulator.update_ev_priority(ev_id, req.priority)
    if not ev:
        raise _err(404, "EV_NOT_FOUND", f"EV {ev_id} not found")
    await simulator.broadcast_snapshot("delta")
    return ev


@router.get("/chargers", response_model=list[ChargerState])
async def list_chargers() -> list[ChargerState]:
    return simulator.chargers


@router.patch("/chargers/{charger_id}", response_model=ChargerState)
async def patch_charger(charger_id: str, req: UpdateChargerRequest) -> ChargerState:
    ch = simulator.update_charger(charger_id, status=req.status, max_kw=req.max_kw)
    if not ch:
        raise _err(404, "CHARGER_NOT_FOUND", f"Charger {charger_id} not found")
    await simulator.broadcast_snapshot("delta")
    return ch


@router.get("/forecast", response_model=ForecastResponse)
async def get_forecast(
    site_id: str = Query(default="active"),
    horizon: int = Query(default=96, ge=12, le=96),
    fallback: str | None = Query(default=None),
) -> ForecastResponse:
    return simulator.get_forecast(horizon_intervals=horizon, fallback=fallback)


@router.post("/optimization/run", response_model=Schedule)
async def run_optimization(req: OptimizationRunRequest | None = None) -> Schedule:
    if req and req.weights:
        simulator.settings.weights = req.weights
    sched = simulator.reoptimize(reason="Manual operator run")
    await simulator.broadcast_snapshot("delta")
    return sched


@router.get("/schedules/current", response_model=Schedule)
async def get_current_schedule() -> Schedule:
    if not simulator.active_schedule:
        raise _err(404, "SCHEDULE_UNAVAILABLE", "No active schedule yet")
    return simulator.active_schedule


@router.get("/energy/overview")
async def get_energy_overview() -> dict:
    ov = simulator.get_overview()
    sched = simulator.active_schedule
    return {
        "site_id": ov.site_id,
        "solar": ov.solar,
        "battery": ov.battery,
        "renewable_share_pct": ov.renewable_share_pct,
        "grid_import_kw": ov.grid_import_kw,
        "safe_import_kw": ov.safe_import_kw,
        "intervals": [
            {
                "timestamp_label": iv.timestamp_label,
                "solar_generation_kw": iv.solar_generation_kw,
                "battery_charge_kw": iv.battery_charge_kw,
                "battery_discharge_kw": iv.battery_discharge_kw,
                "building_load_kw": iv.building_load_kw,
                "ev_charging_kw": iv.ev_charging_kw,
                "grid_import_kw": iv.grid_import_kw,
            }
            for iv in (sched.intervals if sched else [])
        ],
    }


@router.post("/energy/battery-strategy", response_model=BatteryState)
async def set_battery_strategy(strategy: BatteryStrategy) -> BatteryState:
    bat = simulator.set_battery_strategy(strategy)
    await simulator.broadcast_snapshot("delta")
    return bat


@router.get("/analytics/compare")
async def compare_runs(
    run_a: str | None = Query(default=None),
    run_b: str | None = Query(default=None),
) -> dict:
    ov = simulator.get_overview()
    return {
        "run_a": run_a or "uncoordinated_baseline",
        "run_b": run_b or "gridmind_optimized",
        "comparison": ov.comparison,
        "history": simulator.history_runs,
    }


@router.get("/analytics/export.csv")
async def export_analytics_csv() -> StreamingResponse:
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "interval_idx",
            "time",
            "building_kw",
            "ev_kw",
            "solar_kw",
            "battery_charge_kw",
            "battery_discharge_kw",
            "grid_import_kw",
            "safe_limit_kw",
            "utilization_pct",
        ]
    )
    if simulator.active_schedule:
        for iv in simulator.active_schedule.intervals:
            writer.writerow(
                [
                    iv.interval_idx,
                    iv.timestamp_label,
                    iv.building_load_kw,
                    iv.ev_charging_kw,
                    iv.solar_generation_kw,
                    iv.battery_charge_kw,
                    iv.battery_discharge_kw,
                    iv.grid_import_kw,
                    iv.safe_import_kw,
                    iv.transformer_utilization_pct,
                ]
            )
    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=gridmind_schedule_report.csv"},
    )


@router.post("/simulation/start")
async def sim_start(speed: int | None = Query(default=None)) -> dict:
    if speed is not None and speed in (1, 60, 360):
        simulator.settings.speed = speed
        if speed == 1:
            simulator.sync_realtime_clock()
    simulator.sim_running = True
    await simulator.broadcast_snapshot("delta")
    return {"sim_running": True, "speed": simulator.settings.speed}


@router.post("/simulation/pause")
async def sim_pause() -> dict:
    simulator.sim_running = False
    await simulator.broadcast_snapshot("delta")
    return {"sim_running": False, "speed": simulator.settings.speed}


@router.post("/simulation/reset", response_model=SiteOverview)
async def sim_reset(mode: SiteMode | None = Query(default=None)) -> SiteOverview:
    simulator.reset_site(mode=mode or simulator.settings.mode, seed=simulator.settings.seed)
    await simulator.broadcast_snapshot("snapshot")
    return simulator.get_overview()


@router.post("/simulation/scenario")
async def trigger_scenario(req: ScenarioRequest) -> dict:
    trace = simulator.trigger_scenario(req.scenario)
    await simulator.broadcast_snapshot("snapshot")
    return {
        "scenario": req.scenario.value,
        "steps_trace": trace,
        "overview": simulator.get_overview(),
        "schedule": simulator.active_schedule,
    }


@router.post("/events/{event_id}/ack")
async def acknowledge_event(event_id: str) -> dict:
    ok = simulator.bus.acknowledge(event_id)
    if not ok:
        raise _err(404, "EVENT_NOT_FOUND", f"Event {event_id} not found")
    await simulator.broadcast_snapshot("delta")
    return {"acknowledged": True, "event_id": event_id}


@router.get("/settings", response_model=SiteSettings)
async def get_settings() -> SiteSettings:
    return simulator.settings


@router.put("/settings", response_model=SiteSettings)
async def put_settings(settings: SiteSettings) -> SiteSettings:
    updated = simulator.update_settings(settings)
    await simulator.broadcast_snapshot("snapshot")
    return updated


@router.post("/copilot/query", response_model=CopilotResponse)
async def copilot_query(req: CopilotRequest) -> CopilotResponse:
    return answer_copilot_query(req.query, req.role, simulator)
