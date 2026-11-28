# Yatriq Mobile (Expo SDK 54) — Real APSRTC Data Integration

React Native 0.81 + Expo SDK 54 + Expo Router v6 in `apps/mobile`. The app now
runs on **real APSRTC open data** end to end; the labelled demo network remains
selectable behind `EXPO_PUBLIC_DATA_SOURCE=demo` and is never the default.

## Data provenance (verified 2026-11-28)

| Feed | URL | Status |
| --- | --- | --- |
| Static GTFS | github.com/reclaimchennai/apsrtc → `data/apsrtc-gtfs.zip` | 5,095 routes · 54,812 trips · 11,156 stops · 614,679 stop times · 11,631 shapes · feed version `202611111411` |
| VehiclePositions JSON | https://maps.reclaim.city/apsrtc/rt/vehicle_positions.json | ~6,100 vehicles/regen, FULL_DATASET |
| VehiclePositions protobuf | `…/vehicle_positions.pb` | `application/x-protobuf` |
| TripUpdates JSON/protobuf | `…/trip_updates.json` / `.pb` | ~5,200 trips with per-stop delay/absolutely-timestamped predictions |
| Status | `…/status.json` | `feed_time`, vehicles, on-trip counts |
| Service alerts | — | **Not published by the provider.** The app reports this instead of inventing alerts. |

Provider regenerates feeds within ~15 s (header timestamp = newest bus report,
`Cache-Control: max-age=10`, CORS open). Vehicle ids are `<ddmmyyyy>_<trip_id>`
and carry their exact GTFS `trip_id`/`startDate`; stop ids are APSRTC place ids
matching `stops.txt`.

## Architecture

```
APSRTC (reclaim.city, ODbL 1.0)
   │  every 20 s (FEED_POLL_SECONDS, ≥ 15 to respect upstream caching)
   ▼
Yatriq API (services/api, FastAPI)
   ├─ GTFS loader        feeds/gtfs.py → TransitRepository → PostGIS (prod) / SQLite (dev fallback)
   ├─ Realtime poller    feeds/realtime.py → normalised snapshot, backoff, freshness
   ├─ Matching + ETAs    feeds/live.py — trip matching, predicted vs estimated arrivals,
   │                     stale flags, shape progress
   └─ REST               /api/v1/routes | /stops | /stops/nearby | /stops/{id}/arrivals
                         /api/v1/vehicles | /vehicles/{id} | /search | /feeds/status | /alerts
   ▼
Mobile app (apps/mobile)
   └─ LiveTransitSource  → the endpoints above; demo network behind a switch
```

Why a backend instead of in-app ingestion: polite upstream polling (one
consumer, cacheable, rate-limited), GTFS static loading (615k rows) never
touches the phone, and no upstream dependency for CORS/availability inside the
app. The app never exposes credentials.

## Honesty rules enforced in code

- `state: live | stale` derives from the vehicle's own feed timestamp
  (FEED_STALE_AFTER_SECONDS, default 90 s); a stale bus is labelled **Last known**
  and never drawn as live.
- Arrivals carry `source: "predicted" | "estimate" | "scheduled"`:
  - **predicted** — GTFS-RT trip update (delay or absolute time);
  - **estimate** — remaining route-geometry distance at an assumed
    FEED_ESTIMATED_SPEED_KMH, explicitly labelled "estimate", never presented as official;
  - **scheduled** — timetable only.
- Vehicle coordinates are rendered exactly as received (verified to 1e-9 against
  the raw upstream feed); no interpolation or dead reckoning.
- `/api/v1/alerts` returns `available: false` with the provider notice.

## Attribution / licence

ODbL 1.0. Required credit: **"reclaim.city — github.com/reclaimchennai/apsrtc"**,
shown in Profile → About the data, on every live map chip ("reclaim.city"),
and recorded in the store's `feed_meta` (version, load time, source, licence).
ODbL ShareAlike obligations apply to the backend's derived transit database —
that database must be published under ODbL 1.0 with the same attribution if
shared. No additional consent flow blocks integration; no access controls are
bypassed.

## Verification performed (2026-11-28, this environment)

- Upstream endpoints all reachable; sample payloads captured (`var/*.json|.pb`).
- Backend: 27/27 pytest (GTFS parsing incl. >24:00 times + calendar_dates
  exceptions, realtime normaliser incl. duplicates/bad coords/malformed JSON,
  arrivals prediction vs estimate labelling, staleness).
- End-to-end run: API booted, SQLite fallback store loaded the full GTFS
  (5,095 routes / 54,812 trips / 11,156 stops / 614,679 stop_times / 11,631
  shapes), poller live at 20 s, `/api/v1/feeds/status` reporting
  ~6,100 vehicles with ~5,290 matched to static trips, 0 errors, fresh.
- Position fidelity: 100/100 sampled vehicles — API coordinates **exactly equal**
  the raw upstream JSON (≤1e-9, timestamps within 1 s).
- Live arrival predictions verified (e.g. trip `VJ06_1_VISAKHAPATNAM`:
  next stops from seq 16 with `source: "predicted"` and real delays).
- Mobile: `tsc --noEmit` strict clean, ESLint clean, GTFS-RT protobuf decoder
  tests pass, full Android Metro graph (expo export) bundles and Hermes-compiles.

## Not verified / remaining

- On-device/emulator run still requires local Android Studio or Expo Go on a
  phone; production Android builds need a Google Maps API key in `app.json`.
- Production path (PostGIS persistence) is implemented but unrun here: no local
  PostgreSQL exists in this environment; SQLite dev fallback was validated.
  Apply migration `0002_transit_tables` when a real Postgres is available.
- ETA estimates assume constant speed (22 km/h default) — honest fallback only.
- The 12 s app poll interval mirrors the API cache; sub-second marker smoothing
  is intentionally absent (positions are never synthetically interpolated).

## Metro monorepo resolution

`apps/mobile/metro.config.js` uses workspace-root watch folders and **disables
hierarchical lookup** (resolution goes through `nodeModulesPaths`: project first,
workspace root second). This is required so React Native 0.81 resolves the exact
`react@19.1.0` its bundled renderer expects — otherwise the web app's newer
hoisted `react@19.3.1` leaks in as a second React copy and crashes the app at
startup with "Incompatible React versions" (plus bogus "missing default export"
router warnings caused by the module-eval crash). `semver@7` is an explicit
mobile dependency for the same reason (the root has an old hoisted semver@6).
After changing resolution rules, restart Metro with a cleared cache:

```powershell
cd apps/mobile
npx expo start -c
```

## Run

```powershell
# Backend (loads GTFS automatically on first boot; SQLite fallback without Postgres)
npm run dev:api

# Mobile
npm run start:mobile      # Expo Go / emulator; EXPO_PUBLIC_DATA_SOURCE defaults to live
```
