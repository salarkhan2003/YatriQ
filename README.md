# Yatriq

**Transit intelligence for Andhra Pradesh — web + mobile.**

Yatriq is a production-oriented scaffold for discovering APSRTC bus services and,
after official feed integration, tracking vehicles. This milestone delivers the
monorepo, application shell, API health contract, PostGIS/Redis foundations, and
GTFS inspection tooling.

> **Status:** live tracking is **not implemented**. No APSRTC data, vehicle positions,
> routes, ETAs, or credentials are included. The map intentionally has no transit
> overlay, and `GET /health/ready` reports degraded until PostgreSQL and Redis are
> actually reachable.

## Stack

- **Web:** React 19, TypeScript, Vite, Tailwind CSS, shadcn/ui primitives, React Router,
  MapLibre GL JS.
- **API:** Python 3.12+, FastAPI, Pydantic Settings, async SQLAlchemy, Alembic.
- **Data:** PostgreSQL with PostGIS (canonical), Redis (real-time cache).
- **Ingestion:** Python GTFS archive validation and GTFS-Realtime protobuf inspection.
- **Infrastructure:** optional Docker Compose for backing services only. Local
  development does not require Docker.

- **Mobile:** React Native 0.81 on **Expo SDK 54**, TypeScript, Expo Router,
  Reanimated + Gesture Handler, react-native-maps, typed service layer.

The mobile client now runs on **real APSRTC open data** via the Yatriq API
(static GTFS + GTFS-Realtime from reclaim.city, ODbL 1.0). The clearly-labelled
demo network remains selectable with `EXPO_PUBLIC_DATA_SOURCE=demo`. See
`docs/mobile.md` for the verified integration report.

## Repository layout

```text
apps/
  web/                 React + Vite web client
  mobile/              Expo 54 React Native client (demo network until feeds go live)
services/
  api/                 FastAPI service
  ingestion/           GTFS / GTFS-Realtime tooling
infra/                 Optional Docker Compose services and notes
docs/                  Architecture and integration documentation
```

## Prerequisites

- Node.js **20.19+** and npm **10+**
- Python **3.12+** and [uv](https://docs.astral.sh/uv/)
- PostgreSQL **16+** with PostGIS **3.x** (for readiness and future data)
- Redis **7+** (for readiness and future real-time cache)

Backing services are optional for starting the UI/API: without them the application
runs and health checks correctly report `degraded`. Docker is not required.

### Mobile app (Expo 54)

```powershell
npm install
npm run start:mobile
```

Press **a** for Android or scan the QR with Expo Go. Requires Android Studio / Xcode
tooling or the Expo Go app on a device. The app runs on real APSRTC data by default (explanations in `docs/mobile.md`); set `EXPO_PUBLIC_DATA_SOURCE=demo` to inspect the labelled sample network.

| Command | Purpose |
| --- | --- |
| `npm run start:mobile` | Expo dev server |
| `npm run typecheck:mobile` | TypeScript strict check |
| `npm run lint:mobile` | ESLint |
| `npm run test:mobile` | GTFS-Realtime decoder tests (Node) |

Production Android builds need a Google Maps API key in `apps/mobile/app.json`
(`android.config.googleMaps.apiKey`). Expo Go works without it.

## Quick start (no Docker)

1. Create local configuration:

   ```powershell
   Copy-Item .env.example .env
   ```

2. Install JavaScript and Python dependencies:

   ```powershell
   npm install
   uv sync --all-packages
   ```

   `uv.toml` keeps the uv cache inside `.uv-cache/` so checks do not depend on a
   user-level cache location.

3. Start the API (new terminal):

   ```powershell
   npm run dev:api
   ```

   API: <http://127.0.0.1:8000>  
   OpenAPI docs: <http://127.0.0.1:8000/docs>

4. Start the web app (new terminal):

   ```powershell
   npm run dev:web
   ```

   Web: <http://127.0.0.1:5173>

5. Check health:

   ```powershell
   curl.exe http://127.0.0.1:8000/health/live
   curl.exe http://127.0.0.1:8000/health/ready
   ```

   `/health/live` returns 200 without touching dependencies. `/health/ready` returns
   200 when PostgreSQL and Redis are reachable, otherwise 503 with component details.

## PostgreSQL/PostGIS setup

Install PostgreSQL and PostGIS on the host, then create the local role/database. The
example values match `.env.example`; change them for anything shared.

```powershell
psql -U postgres -c "CREATE ROLE yatriq WITH LOGIN PASSWORD 'yatriq';"
psql -U postgres -c "CREATE DATABASE yatriq OWNER yatriq;"
psql -U postgres -d yatriq -c "CREATE EXTENSION IF NOT EXISTS postgis;"
uv run --package yatriq-api alembic -c services/api/alembic.ini upgrade head
```

The initial migration only enables PostGIS. Transit tables are deliberately not
created until official GTFS data and identifiers are available.

### Redis

Run Redis natively (on Windows, Memurai or a WSL-hosted Redis are common options).
Update `REDIS_URL` if it is not `redis://127.0.0.1:6379/0`.

### Optional Docker alternative

If Docker is already part of your workflow, the backing services can be started with:

```powershell
docker compose -f infra/compose.yml up -d
```

This is **not** the default local workflow and the applications still run on the host.
See `infra/README.md`.

## Environment variables

The root `.env.example` is the single local contract. Vite is configured to read it
from the repository root; only `VITE_`-prefixed values are exposed to the browser.

| Variable | Used by | Notes |
| --- | --- | --- |
| `APP_ENV`, `LOG_LEVEL` | API | Runtime mode and logging level |
| `API_HOST`, `API_PORT` | API | Used by the `yatriq-api` entry point |
| `CORS_ORIGINS` | API | Comma-separated browser origins |
| `DATABASE_URL` | API, ingestion | Must use an async SQLAlchemy driver (`postgresql+asyncpg://`) |
| `REDIS_URL` | API, ingestion | Redis connection URL |
| `HEALTH_CHECK_TIMEOUT_SECONDS` | API | Per-dependency readiness timeout |
| `VITE_API_BASE_URL` | Web | API origin exposed to the browser |
| `VITE_MAP_STYLE_URL` | Web | MapLibre style URL; replace the demo style for production |
| `EXPO_PUBLIC_DATA_SOURCE` | Mobile | `demo` (default, labelled sample network) or `live` |
| `EXPO_PUBLIC_API_BASE_URL` | Mobile | Yatriq API origin used in live mode |
| `EXPO_PUBLIC_GTFS_RT_VEHICLE_POSITIONS_URL` | Mobile | APSRTC GTFS-Realtime vehicle feed (live mode) |
| `EXPO_PUBLIC_GTFS_RT_TRIP_UPDATES_URL` | Mobile | APSRTC GTFS-Realtime trip-updates feed (live mode) |
| `GTFS_*_URL` | Ingestion | Intentionally blank until official feeds are available |
| `GTFS_STORAGE_DIR` | Ingestion | Future staging path; relative paths resolve at repo root |

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev:web` | Vite development server |
| `npm run build:web` | Type-check and build the web app |
| `npm run lint:web` | ESLint |
| `npm run typecheck:web` | TypeScript project build |
| `npm run dev:api` | FastAPI with auto-reload |
| `npm run test:python` | API and ingestion pytest suites |
| `npm run lint:python` | Ruff checks |
| `npm run check` | Web lint/typecheck/build + Python lint/tests |
| `npm run status:ingestion` | Show configured feed slots |
| `uv run yatriq-ingestion validate-static <file>` | Validate a local GTFS ZIP |
| `uv run yatriq-ingestion inspect-realtime <file>` | Decode a local GTFS-RT payload |

## API surface

| Endpoint | Purpose |
| --- | --- |
| `GET /health/live` | Process liveness |
| `GET /health/ready` | PostgreSQL and Redis readiness (200/503) |
| `GET /api/v1/meta` | Service identity and environment |
| `GET /docs` | OpenAPI UI |

There are no transit-data endpoints yet. This is intentional: no fake buses, routes,
ETAs, or feed-derived statistics are exposed.

## Current status and limitations

**Working foundation**

- Monorepo configuration, shared environment contract, and setup docs.
- Responsive web shell with overview, network-map, about, 404, and error routes.
- MapLibre base map, with a clear no-data state.
- FastAPI liveness/readiness endpoints and versioned metadata endpoint.
- Async SQLAlchemy/Redis clients, CORS, typed settings, and structured health responses.
- PostGIS extension migration and migration environment.
- Local GTFS archive validation and GTFS-Realtime protobuf inspection.
- Optional Docker Compose definition for backing services.

**Not implemented**

- Scheduled ingestion workers, GTFS-RT protobuf (in-app decoding is JSON via the API),
  service-alerts sourcing (none published upstream), PostGIS runtime validation locally.

- Route discovery, search, ETAs, alerts UI, authentication, accounts, and admin tools.
- Production deployment manifests, CI/CD, and observability stack.
- Mobile: live data (demo network only), GTFS-RT *trip updates/alerts* screens, native
  builds (EAS), push notifications, translations, and device/emulator testing.

See `docs/architecture.md` and `docs/gtfs-integration.md` for the intended boundaries
and the acceptance gates required before claiming live tracking.

## Verification

Run the complete local check suite:

```powershell
npm run check
```

Additional runtime checks:

```powershell
curl.exe http://127.0.0.1:8000/health/live
curl.exe http://127.0.0.1:8000/health/ready
```