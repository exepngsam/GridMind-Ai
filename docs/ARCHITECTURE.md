# GRIDMIND AI — System Architecture

## Single Source of Truth
The backend `GridSimulator` (`backend/app/sim/engine.py`) owns all electrical state, asset limits, active schedule, and agent events. Upon WebSocket connection (`/ws/live`), the client receives a full `snapshot`, followed by compact `delta` frames capped at `<= 2 Hz`. All UI routes read from the single Zustand store (`frontend/src/store/useGridStore.ts`).

## Intelligence & Safety Boundary

```
ForecastService (XGBoost / Naive / P90)
        │
        ▼
OR-Tools GLOP LP Optimizer (fallback: Greedy EDF)
        │
        ▼
Pure Safety Validator (app/validator/safety.py — zero optimizer imports)
        │ approved?
        ├─ YES ─► Active Schedule ─► Simulator & /ws/live
        └─ NO  ─► Rejected (Event emitted) ─► Keep Last Approved / Safe Equal-Share
```

## Electrical Equations
- `safe_import_kW = rating_kVA * power_factor * safe_margin`
- `grid_import = building_load + sum(ev_charging_power) + battery_charge - solar_generation - battery_discharge`
- Charging efficiencies applied per port type (default `0.92` AC, `0.94` DC).
