"""GRIDMIND AI FastAPI application entrypoint."""

from __future__ import annotations

import asyncio
import contextlib
import json
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import router as api_router
from app.db.database import init_db
from app.schemas.domain import SiteMode
from app.sim.engine import simulator


async def _simulation_loop() -> None:
    """Background asyncio clock syncing 1x to real local time and broadcasting <= 2 Hz."""
    last_tick = asyncio.get_event_loop().time()
    last_sec_broadcast = last_tick
    while True:
        await asyncio.sleep(0.55)  # <= 2 Hz max broadcast cadence
        now = asyncio.get_event_loop().time()
        elapsed = now - last_tick
        last_tick = now

        if not simulator.sim_running or simulator.settings.speed == 0:
            continue

        if simulator.settings.speed == 1:
            simulator.sync_realtime_clock()
            if now - last_sec_broadcast >= 0.95:
                last_sec_broadcast = now
                simulator.sample_realtime_telemetry()
                await simulator.broadcast_snapshot("delta")
        else:
            simulator.sim_seconds_of_day = (simulator.sim_seconds_of_day + elapsed * simulator.settings.speed) % 86400.0
            target_iv = int(simulator.sim_seconds_of_day // 900) % 96
            if target_iv != simulator.current_interval:
                saved_secs = simulator.sim_seconds_of_day
                simulator.step_interval()
                simulator.sim_seconds_of_day = saved_secs
            if now - last_sec_broadcast >= 0.95:
                last_sec_broadcast = now
                simulator.sample_realtime_telemetry()
                await simulator.broadcast_snapshot("delta")


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    # Pre-train synthetic XGBoost forecasters in background/startup for fast response
    simulator.forecaster.get_model(SiteMode.RESIDENTIAL, seed=simulator.settings.seed)
    simulator.forecaster.get_model(SiteMode.IT_PARK, seed=simulator.settings.seed)
    task = asyncio.create_task(_simulation_loop())
    try:
        yield
    finally:
        task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await task


app = FastAPI(
    title="GRIDMIND AI API",
    version="1.0.0",
    description="Intelligent EV Charging Orchestration Simulator, Optimizer & Deterministic Validator",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(HTTPException)
async def http_exception_handler(_request: Request, exc: HTTPException) -> JSONResponse:
    if isinstance(exc.detail, dict) and "code" in exc.detail:
        return JSONResponse(status_code=exc.status_code, content=exc.detail)
    return JSONResponse(
        status_code=exc.status_code,
        content={"code": "HTTP_ERROR", "message": str(exc.detail), "details": {}},
    )


app.include_router(api_router)


@app.get("/health")
async def health() -> dict:
    return {"status": "ok", "service": "gridmind-ai"}


@app.websocket("/ws/live")
async def ws_live(websocket: WebSocket) -> None:
    await websocket.accept()
    q = simulator.subscribe_ws()
    try:
        # Full snapshot on connect (§2.6)
        snap = json.dumps({"type": "snapshot", "overview": simulator.get_overview().model_dump()})
        await websocket.send_text(snap)

        async def _recv_loop() -> None:
            while True:
                msg = await websocket.receive_text()
                if msg == "ping":
                    await websocket.send_text(json.dumps({"type": "pong"}))

        recv_task = asyncio.create_task(_recv_loop())
        try:
            while True:
                try:
                    data = await asyncio.wait_for(q.get(), timeout=15.0)
                    await websocket.send_text(data)
                except asyncio.TimeoutError:
                    await websocket.send_text(json.dumps({"type": "heartbeat"}))
        finally:
            recv_task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await recv_task
    except WebSocketDisconnect:
        pass
    finally:
        simulator.unsubscribe_ws(q)
