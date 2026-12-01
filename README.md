# GRIDMIND AI

**Intelligent Energy. Balanced Charging.**

GRIDMIND AI matches EV charging demand to the real electrical capacity a site actually has — cutting peak load, meeting driver departure deadlines, and never overloading the transformer.

> Every metric, forecast, and telemetry reading in demo mode is clearly labelled `SIMULATED` and generated deterministically by the backend simulator.

## Architecture

- **Backend (`backend/`)**: Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2.0 + SQLite (`aiosqlite`), OR-Tools GLOP linear optimization with greedy EDF fallback, XGBoost 15-min demand forecaster trained on 90-day synthetic history (with seasonal-naive & P90 fallbacks), multi-agent in-process event bus (`ChargerAgent`, `SiteAgent`, `EnergyAgent`), and a **pure, independent deterministic safety validator** (`app/validator/safety.py` imports nothing from `app/optimize`).
- **Frontend (`frontend/`)**: React 18, TypeScript, Vite, Tailwind CSS with CSS design tokens, self-hosted `Space Grotesk`, `Inter`, and `IBM Plex Mono`, Zustand store synced via WebSocket (`/ws/live` snapshot + `<= 2 Hz` deltas), Recharts, Framer Motion, GSAP startup sequence, React Three Fiber + Drei 3D Digital Twin with automatic 2D Single-Line Diagram fallback.

## Quick Start

### Prerequisites
- Python 3.12+ (virtual environment preconfigured at `backend/.venv`)
- Node.js 22+ and npm

### Run Locally

Using `make`:
```bash
make dev
```

Or in two terminals:
```bash
# Terminal 1 — Backend (http://127.0.0.1:8000)
backend/.venv/Scripts/python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000

# Terminal 2 — Frontend (http://localhost:5173)
cd frontend && npm run dev
```

### Run Tests & Lint
```bash
make test
make build
```

### Docker Compose (Optional PostgreSQL profile)
```bash
docker compose up
```
