# Architecture & Engineering Decisions — GRIDMIND AI

- Workspace root (`d:\Hackathon`) serves directly as the `gridmind` repository root so `make dev`, `make test`, and `docker compose up` run directly from the workspace root.
- Python 3.12 selected via `uv` venv for full binary wheel compatibility across OR-Tools, XGBoost, scikit-learn, and NumPy.
- SQLite (`aiosqlite` + SQLAlchemy 2.0) used as the default zero-setup persistence store; PostgreSQL supported via `docker-compose.yml` `postgres` profile.
- Self-hosted fonts (`@fontsource/space-grotesk`, `@fontsource/inter`, `@fontsource/ibm-plex-mono`) bundled locally with Vite so typography works offline with zero external CDN requests and supports `tabular-nums`.
- OpenAPI schema exported from FastAPI to generate TypeScript types (`frontend/src/api/schema.d.ts`) via `openapi-typescript`.
- Pure safety validator (`backend/app/validator/safety.py`) enforces zero imports from `app.optimize`, verified by an automated AST unit test.
- 3D Digital Twin (`DigitalTwinCanvas.tsx`) and `LandingScene3D.tsx` are lazy-loaded per route with `InstancedMesh` chargers and automatic 2D Single-Line Diagram fallback when WebGL is unavailable or FPS stays `< 30` for 3 seconds.
- Copilot defaults to a deterministic tool-calling intent matcher grounded strictly in live REST/simulator tools (`get_overview`, `get_current_schedule`, `get_forecast`) so responses are 100% verifiable without external LLM keys.
