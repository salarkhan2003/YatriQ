# Yatriq architecture

## Purpose

Yatriq is a web-first foundation for a public transit intelligence platform focused on
APSRTC services in Andhra Pradesh. This document describes the intended production
boundaries; the current implementation is a scaffold and does not contain transit data.

## System boundaries

```text
┌──────────────────────────────┐
│ apps/web                     │
│ React + Vite + MapLibre      │
│ presentation and routing     │
└──────────────┬───────────────┘
               │ HTTPS / JSON
┌──────────────▼───────────────┐
│ services/api                 │
│ FastAPI read API             │
│ health + service metadata    │
└───────┬──────────────┬───────┘
        │              │
        │ SQL          │ cache/pub-sub
┌───────▼───────┐  ┌───▼────────┐
│ PostgreSQL    │  │ Redis      │
│ + PostGIS     │  │ real-time  │
└───────▲───────┘  └───▲────────┘
        │              │
┌───────┴──────────────┴───────┐
│ services/ingestion           │
│ GTFS + GTFS-Realtime jobs    │
└──────────────────────────────┘
```

The browser never talks to PostgreSQL or Redis directly. The API owns read models;
the ingestion service owns write paths. Future real-time APIs should read the latest
vehicle snapshot from Redis and cache results with an explicit freshness timestamp.

## Repository layout

| Path | Responsibility |
| --- | --- |
| `apps/web` | Responsive web client, routing, MapLibre shell, API status probe |
| `services/api` | FastAPI application, settings, health checks, DB/cache clients, Alembic |
| `services/ingestion` | GTFS archive and GTFS-Realtime inspection tooling |
| `infra` | Optional Docker Compose backing services and infrastructure notes |
| `docs` | Architecture, data integration, and operating notes |

## Current implementation status

| Capability | Status |
| --- | --- |
| Web application shell and routes | Implemented |
| MapLibre base map | Implemented, no vehicle or route overlay |
| Liveness/readiness endpoints | Implemented |
| PostgreSQL + Redis readiness probes | Implemented; services must be running |
| PostGIS extension migration | Scaffolded; not executed without a database |
| GTFS static archive validation | Implemented locally; no database loader |
| GTFS-Realtime protobuf inspection | Implemented locally; no polling or persistence |
| Transit REST endpoints | Not implemented |
| APSRTC feed integration | Not implemented; no data or credentials included |
| Authentication/authorization | Not implemented |
| Expo/React Native client | Future milestone; not part of this web-first scaffold |

## Frontend

- React 19, TypeScript, Vite, React Router, Tailwind CSS, and shadcn/ui-derived primitives.
- Routes: `/` (overview), `/network` (MapLibre base map), `/about` (scope and status).
- `VITE_API_BASE_URL` controls the API origin. Missing API connectivity is rendered as
  an error, not replaced with demo status data.
- `VITE_MAP_STYLE_URL` enables the base map. The default example points to MapLibre's
  demo style; production must use an appropriately licensed tile/style provider.
- No transit data is bundled, mocked, or drawn.

## API

- FastAPI with async SQLAlchemy and a lazy Redis client.
- `GET /health/live` reports process liveness without external calls.
- `GET /health/ready` checks PostgreSQL and Redis concurrently and returns HTTP 503
  with a structured `degraded` body when either dependency is unavailable.
- `GET /api/v1/meta` establishes the versioned API prefix.
- CORS is limited to the configured web origins.
- No transit endpoints exist yet; they will be added only with real integrated data.

### Configuration and secrets

All services read the root `.env` for local development (service-local `.env` files
also work). Real deployment environments should inject the same variable names through
the platform's secret manager. `.env` is ignored by git; `.env.example` is the contract.

## Data platform

PostgreSQL with PostGIS is the canonical store for static transit entities and geometry.
Redis stores ephemeral real-time state. The initial Alembic migration only enables the
PostGIS extension; transit tables are deliberately deferred until official GTFS data
and stable identifiers are available.

Proposed future static tables (not yet created): agencies, stops, routes, trips,
stop_times, calendar/calendar_dates, shapes, and feed imports. Proposed real-time state:
latest vehicle positions keyed by vehicle/trip with a short TTL, plus optional bounded
history. These names are design direction, not an implemented schema.

## Ingestion

The current ingestion package can validate a local GTFS ZIP archive and decode a local
GTFS-Realtime protobuf payload. It does not download feeds, schedule jobs, write to
PostGIS, or publish to Redis. Those steps require official feed access and a reviewed
schema/loading strategy.

See [GTFS integration](gtfs-integration.md) for the intended flow and acceptance gates.

## Operations and security posture

- Health endpoints are public by design; readiness bodies contain no connection strings.
- Logs use standard Python logging and avoid dumping backend exception messages into
  public responses.
- Credentials are environment-driven and no secrets are committed.
- TLS termination, authentication, rate limiting, audit logging, backups, and CI/CD are
  not implemented in this milestone.
- Docker Compose in `infra/` is optional; local development is host-native.

## Key decisions

1. **Versioned API prefix.** New data APIs belong under `/api/v1`; operational health
   checks remain unprefixed for load balancers and orchestrators.
2. **Honest degraded health.** A missing database or cache returns 503 rather than a
   fabricated success, and the web UI displays that result.
3. **No transit placeholders.** The map and pages do not ship sample buses, fake ETAs,
   or invented route counts. Integration precedes UI claims.
4. **Single root environment file.** It keeps local setup simple; service-local overrides
   are possible, and deployment platforms can inject variables directly.