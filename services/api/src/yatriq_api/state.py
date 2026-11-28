"""Process-wide transit state: negotiated store, feed metadata, realtime poller.

Initialised once in the FastAPI lifespan. Storage negotiation:
PostgreSQL (production) first, SQLite file fallback for Docker-free local dev.
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Any

import httpx
from sqlalchemy.ext.asyncio import create_async_engine

from yatriq_api.core.config import Settings, get_settings
from yatriq_api.feeds.gtfs import parse_gtfs_static
from yatriq_api.feeds.live import LiveContext
from yatriq_api.feeds.realtime import RealtimeFeedClient, mark_trip_matches
from yatriq_api.store.transit import TransitRepository, try_connect

logger = logging.getLogger(__name__)

ODBL_LICENCE = (
    "APSRTC open data by reclaim.city (github.com/reclaimchennai/apsrtc), released "
    "under the Open Data Commons Open Database License (ODbL) 1.0. Attribution "
    "required: 'reclaim.city — github.com/reclaimchennai/apsrtc'. ShareAlike "
    "applies to derivative databases."
)


@dataclass(slots=True)
class TransitState:
    repo: TransitRepository
    persistence: str
    live: LiveContext
    client: RealtimeFeedClient
    settings: Settings
    feed_version: str | None = None
    feed_source: str | None = None
    load_report: dict[str, int] = field(default_factory=dict)
    poll_task: asyncio.Task[None] | None = None
    last_error: str | None = None


state: TransitState | None = None


async def ensure_gtfs_available(settings: Settings, cache_dir: Path) -> Path:
    """Return a local GTFS zip, downloading from feed_gtfs_url when needed."""
    if settings.feed_gtfs_path:
        path = Path(settings.feed_gtfs_path)  # noqa: ASYNC240
        if not path.is_file():  # noqa: ASYNC240
            raise FileNotFoundError(f"feed_gtfs_path does not exist: {path}")
        return path

    cache_dir.mkdir(parents=True, exist_ok=True)  # noqa: ASYNC240
    target = cache_dir / "apsrtc-gtfs.zip"
    if target.is_file() and target.stat().st_size > 1_000_000:
        return target  # cached copy; delete var/gtfs/apsrtc-gtfs.zip to force a refresh
    logger.info("Downloading static GTFS from %s", settings.feed_gtfs_url)
    async with httpx.AsyncClient(follow_redirects=True, timeout=120) as client:
        response = await client.get(settings.feed_gtfs_url)
        response.raise_for_status()
        target.write_bytes(response.content)  # noqa: ASYNC240
    return target


def _services_payload(feed: Any) -> dict[str, Any]:
    return {
        "services": [
            {
                "service_id": s.service_id,
                "monday": s.monday,
                "tuesday": s.tuesday,
                "wednesday": s.wednesday,
                "thursday": s.thursday,
                "friday": s.friday,
                "saturday": s.saturday,
                "sunday": s.sunday,
                "start_date": s.start_date.strftime("%Y%m%d"),
                "end_date": s.end_date.strftime("%Y%m%d"),
            }
            for s in feed.services
        ],
        "service_dates": [
            {"service_id": d.service_id, "date": d.date.isoformat(), "added": d.added}
            for d in feed.service_dates
        ],
        "timezone": feed.agencies[0].timezone if feed.agencies else "Asia/Kolkata",
    }


async def _load_feed_into(box: TransitState) -> None:
    zip_path = await ensure_gtfs_available(box.settings, Path("var/gtfs"))
    logger.info("Parsing GTFS feed %s", zip_path)
    # Header files only; stop_times/shapes are streamed into the store from the
    # ZIP so the whole feed never sits in memory (bounded-host safe).
    feed = parse_gtfs_static(zip_path)
    logger.info(
        "Parsed GTFS headers: %s routes, %s trips, %s stops",
        len(feed.routes),
        len(feed.trips),
        len(feed.stops),
    )
    service_payload = _services_payload(feed)
    counts = await box.repo.load_feed(
        zip_path,
        feed,
        source=str(zip_path),
        licence=ODBL_LICENCE,
        services_payload=service_payload,
    )
    logger.info("Loaded GTFS into store: %s", counts)
    box.load_report = counts
    box.feed_version = feed.info.version
    box.feed_source = "https://github.com/reclaimchennai/apsrtc"
    await _apply_service_state(box, service_payload)
    await box.repo.warm_caches()


async def _apply_service_state(box: TransitState, payload: dict[str, Any]) -> None:
    services = []
    for entry in payload["services"]:
        services.append(
            {
                "service_id": entry["service_id"],
                "monday": entry["monday"],
                "tuesday": entry["tuesday"],
                "wednesday": entry["wednesday"],
                "thursday": entry["thursday"],
                "friday": entry["friday"],
                "saturday": entry["saturday"],
                "sunday": entry["sunday"],
                "start_date": entry["start_date"],
                "end_date": entry["end_date"],
            }
        )
    service_dates = [
        {
            "service_id": d["service_id"],
            "date": date.fromisoformat(d["date"]),
            "added": d["added"],
        }
        for d in payload["service_dates"]
    ]
    box.repo.set_services(services, service_dates)


async def init_transit(settings: Settings) -> TransitState:
    global state

    negotiated = None
    if not settings.database_url.startswith("sqlite"):
        negotiated = await try_connect(settings.database_url, "PostgreSQL")
    persistence = "postgres"
    if negotiated is None:
        sqlite_path = Path(settings.sqlite_fallback_path).resolve()  # noqa: ASYNC240
        sqlite_path.parent.mkdir(parents=True, exist_ok=True)
        engine = create_async_engine(f"sqlite+aiosqlite:///{sqlite_path.as_posix()}")
        negotiated = (engine, "sqlite")
        persistence = "sqlite-dev-fallback"
    repo = TransitRepository(negotiated[0], negotiated[1])
    await repo.create_tables()

    client = RealtimeFeedClient(
        base_url=settings.feed_rt_base_url,
        timeout=settings.feed_http_timeout_seconds,
    )
    box = TransitState(
        repo=repo,
        persistence=persistence,
        live=LiveContext(
            repo=repo,
            snapshot=None,
            stale_after_seconds=settings.feed_stale_after_seconds,
            estimated_speed_kmh=settings.feed_estimated_speed_kmh,
        ),
        client=client,
        settings=settings,
    )

    meta = await repo.get_meta()
    if not meta.get("feed_version"):
        try:
            await _load_feed_into(box)
        except Exception as exc:  # noqa: BLE001 - surfaced via /feeds/status
            logger.exception("Static GTFS load failed")
            box.last_error = f"gtfs-load: {exc}"
    else:
        box.feed_version = meta.get("feed_version")
        box.feed_source = meta.get("source")
        try:
            payload = json.loads(meta.get("services_json", "{}"))
            if payload:
                await _apply_service_state(box, payload)
        except (ValueError, TypeError, KeyError):
            logger.warning("Stored service state unreadable; arrivals may be restricted")
        await repo.warm_caches()

    # Realtime poller background task.
    if settings.feed_rt_enabled:

        async def apply_snapshot(snapshot: Any) -> None:
            snapshot.vehicles_matched = mark_trip_matches(snapshot.vehicles, await repo.trip_ids())
            box.live.snapshot = snapshot

        async def run_poller() -> None:
            # One immediate poll so the first requests have data.
            try:
                snapshot = await client.poll_once()
                await apply_snapshot(snapshot)
            except Exception as exc:  # noqa: BLE001
                logger.warning("Initial realtime poll failed: %s", exc.__class__.__name__)
                box.last_error = f"realtime: {exc}"
            while True:
                try:
                    await client.poll_forever(
                        settings.feed_poll_seconds,
                        on_snapshot=lambda s: asyncio.create_task(apply_snapshot(s)),
                    )
                except asyncio.CancelledError:
                    raise
                except Exception:  # noqa: BLE001 - the loop must survive outages
                    logger.exception("Realtime poller crashed; retrying in 30 s")
                    await asyncio.sleep(30)

        box.poll_task = asyncio.create_task(run_poller())
    else:
        box.last_error = "realtime polling disabled (FEED_RT_BASE_URL empty or FEED_ENABLED=false)"

    state = box
    logger.info("Transit state initialised (persistence=%s)", box.persistence)
    return box


async def shutdown_transit(box: TransitState) -> None:
    if box.poll_task:
        box.poll_task.cancel()
        try:
            await box.poll_task
        except asyncio.CancelledError:
            pass
    await box.repo.engine.dispose()


def freshness_payload(box: TransitState) -> dict[str, Any]:
    snapshot = box.live.snapshot
    feed_time = snapshot.feed_time if snapshot else None
    age = round(max(0.0, time.time() - feed_time), 1) if feed_time else None
    return {
        "persistence": box.persistence,
        "source": {
            "provider": "reclaim.city",
            "documentation": "https://api.reclaimchennai.city/docs/#buses",
            "repository": "https://github.com/reclaimchennai/apsrtc",
            "licence": "ODbL 1.0",
            "attribution": "reclaim.city — github.com/reclaimchennai/apsrtc",
            "staticFeedVersion": box.feed_version,
            "upstreamStatus": snapshot.upstream_status if snapshot else {},
        },
        "realtime": {
            "feedTime": feed_time,
            "lastFetchedAt": snapshot.fetched_at if snapshot else None,
            "ageSeconds": age,
            "fresh": snapshot.is_fresh(get_settings().feed_stale_after_seconds)
            if snapshot
            else False,
            "vehicles": len(snapshot.vehicles) if snapshot else 0,
            "vehiclesMatched": snapshot.vehicles_matched if snapshot else 0,
            "vehiclesUnmatched": (
                len(snapshot.vehicles) - snapshot.vehicles_matched if snapshot else 0
            ),
            "tripUpdates": len(snapshot.trip_updates) if snapshot else 0,
            "errors": snapshot.errors if snapshot else ["no snapshot yet"],
        },
        "static": {
            "loaded": bool(box.feed_version),
            "loadCounts": box.load_report,
        },
        "lastError": box.last_error,
    }
