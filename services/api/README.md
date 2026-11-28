# Yatriq API

FastAPI service for Yatriq. The current build exposes service metadata and health
checks only; no transit data endpoints exist until official GTFS feeds are integrated.

Run from the repository root after `uv sync --all-packages`:

```powershell
uv run --package yatriq-api uvicorn yatriq_api.main:app --reload --port 8000
```

Health endpoints:

- `GET /health/live` — process liveness, no backing-service calls.
- `GET /health/ready` — PostgreSQL and Redis readiness; returns HTTP 503 when degraded.
- `GET /api/v1/meta` — service identity for the versioned API.

Migrations require a reachable PostgreSQL database with PostGIS available:

```powershell
uv run --package yatriq-api alembic -c services/api/alembic.ini upgrade head
```

Readiness returns `degraded` until both PostgreSQL and Redis are reachable. That is
intentional and is not replaced with mock health data.