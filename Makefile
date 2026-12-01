.PHONY: dev dev-backend dev-frontend test test-backend test-frontend lint build gen-api

PYTHON := backend/.venv/Scripts/python.exe
PYTEST := backend/.venv/Scripts/pytest.exe

dev:
	powershell -ExecutionPolicy Bypass -Command "Start-Process -NoNewWindow -FilePath '$(PYTHON)' -ArgumentList '-m','uvicorn','app.main:app','--app-dir','backend','--host','127.0.0.1','--port','8000','--reload'; cd frontend; npm run dev"

dev-backend:
	$(PYTHON) -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000 --reload

dev-frontend:
	cd frontend && npm run dev

test: test-backend test-frontend

test-backend:
	$(PYTEST) backend/tests -v

test-frontend:
	cd frontend && npm run typecheck && npm run lint && npm run test

lint:
	$(PYTHON) -m ruff check backend
	cd frontend && npm run typecheck && npm run lint && npm run format:check

build:
	cd frontend && npm run build

gen-api:
	cd frontend && npm run gen:api
