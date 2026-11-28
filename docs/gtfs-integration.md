# GTFS and GTFS-Realtime integration

## Current state

The repository contains **no APSRTC transit data**, no feed URLs, and no credentials.
The ingestion package provides local inspection commands only:

```powershell
uv run yatriq-ingestion status
uv run yatriq-ingestion validate-static path/to/gtfs.zip
uv run yatriq-ingestion inspect-realtime path/to/feed.pb
```

Nothing is downloaded or persisted. The API has no transit endpoints, and the web map
displays a base layer with no vehicle or route data.

## Feed configuration

The following root environment variables are intentionally blank in `.env.example`:

| Variable | Purpose |
| --- | --- |
| `GTFS_STATIC_URL` | Official GTFS static ZIP source |
| `GTFS_RT_VEHICLE_POSITIONS_URL` | Official vehicle positions feed |
| `GTFS_RT_TRIP_UPDATES_URL` | Official trip updates feed |
| `GTFS_RT_ALERTS_URL` | Official service alerts feed |
| `GTFS_STORAGE_DIR` | Local staging directory for future imports |
| `GTFS_HTTP_TIMEOUT_SECONDS` | Intended HTTP timeout for feed acquisition |

Do not populate these with guessed endpoints. Access requires agreement with APSRTC
or the relevant data publisher, including usage and redistribution terms.

## Static GTFS target flow

1. Acquire the official ZIP through an approved source and record the retrieval time.
2. Validate the archive structure (the current local command covers required files).
3. Parse and validate GTFS entities, foreign keys, calendars, and shapes.
4. Load into a staging schema and compare against the active feed version.
5. Promote atomically, retaining the previous version for rollback.
6. Expose read models through versioned FastAPI endpoints.

A future import record should include source, retrieval timestamp, feed version/hash,
row counts, validation results, status, and failure detail.

## GTFS-Realtime target flow

1. Poll the official feed with a bounded timeout and backoff.
2. Decode as protobuf and reject malformed or headerless payloads.
3. Validate freshness and required identifiers.
4. Write latest vehicle snapshots to Redis with a short TTL.
5. Optionally persist bounded history in PostGIS for analytics.
6. Serve positions through FastAPI with the observation timestamp and freshness state.
7. Render the vehicle layer only after the complete path is verified.

The current `inspect-realtime` command performs step 2 for a local file. It does not
poll, cache, persist, or expose live data.

## Acceptance gates before claiming live tracking

- A written data-access agreement and documented attribution requirements exist.
- The official feed is reachable in the deployment environment with monitored uptime.
- Static GTFS imports are versioned, validated, and reversible.
- Real-time freshness and staleness are measurable and displayed to users.
- Vehicle identifiers can be joined to static trips/routes with acceptable match rates.
- API tests cover empty, stale, malformed, and partial feeds.
- The map clearly distinguishes observed data from unavailable or stale data.

Until these gates are met, UI copy must continue to state that live tracking is not
connected. No synthetic buses should be added to make the map look populated.