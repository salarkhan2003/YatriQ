"""Store + arrivals integration tests over a real parsed feed and synthetic
realtime snapshots (no upstream network needed)."""

from __future__ import annotations

import io
import time
import zipfile
from pathlib import Path

import pytest

from yatriq_api.feeds.gtfs import parse_gtfs_zip
from yatriq_api.feeds.live import LiveContext, stop_arrivals
from yatriq_api.feeds.realtime import (
    RealtimeSnapshot,
    RealtimeTripUpdate,
    RealtimeVehicle,
    StopTimePrediction,
)
from yatriq_api.store.transit import (
    TransitRepository,
    project_onto_polyline,
    seconds_to_epoch_for_day,
)


def _future_gtfs_times() -> tuple[str, str, str]:
    """Schedule three stop times +5/+10/+15 min ahead of 'now' plus one day,
    as GTFS HH:MM:SS strings (hours may exceed 23, anchored to Kolkata)."""
    from datetime import datetime
    from zoneinfo import ZoneInfo

    now_kolkata = datetime.now(ZoneInfo("Asia/Kolkata"))
    midnight = now_kolkata.replace(hour=0, minute=0, second=0, microsecond=0)
    base = int((now_kolkata - midnight).total_seconds()) + 86400

    def fmt(seconds: int) -> str:
        return f"{seconds // 3600:02d}:{(seconds % 3600) // 60:02d}:{seconds % 60:02d}"

    return fmt(base + 300), fmt(base + 600), fmt(base + 900)


def _mini_gtfs_zip() -> bytes:
    def csv(rows: str) -> str:
        return rows

    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr(
            "agency.txt",
            csv(
                "agency_id,agency_name,agency_url,agency_timezone\nAPSRTC,APSRTC,https://apsrtc.ap.gov.in,Asia/Kolkata\n"
            ),
        )
        archive.writestr(
            "feed_info.txt",
            csv(
                "feed_publisher_name,feed_publisher_url,feed_lang,feed_version\nreclaim.city,https://maps.reclaim.city/,en,1\n"
            ),
        )
        archive.writestr(
            "calendar.txt",
            csv(
                "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\ndaily,1,1,1,1,1,1,1,20000101,20991231\n"
            ),
        )
        archive.writestr(
            "routes.txt",
            csv(
                "route_id,agency_id,route_short_name,route_long_name\nr1,APSRTC,10K,Alpha – Beta\n"
            ),
        )
        archive.writestr(
            "stops.txt",
            csv(
                "stop_id,stop_name,stop_lat,stop_lon\ns1,Alpha,16.5,80.6\ns2,Mid,16.51,80.61\ns3,Beta,16.52,80.62\n"
            ),
        )
        archive.writestr(
            "trips.txt",
            csv(
                "route_id,service_id,trip_id,trip_headsign,shape_id,trip_short_name\nr1,daily,t1,Beta,sh1,1001\n"
            ),
        )
        t_1, t_2, t_3 = _future_gtfs_times()
        archive.writestr(
            "stop_times.txt",
            csv(
                "trip_id,arrival_time,departure_time,stop_id,stop_sequence\n"
                f"t1,{t_1},{t_1},s1,1\n"
                f"t1,{t_2},{t_2},s2,2\n"
                f"t1,{t_3},{t_3},s3,3\n"
            ),
        )
        archive.writestr(
            "shapes.txt",
            csv(
                "shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence\nsh1,16.5,80.6,1\nsh1,16.51,80.61,2\nsh1,16.52,80.62,3\n"
            ),
        )
    return buffer.getvalue()


@pytest.fixture()
async def repo() -> TransitRepository:
    import aiosqlite  # noqa: F401

    from yatriq_api.store.transit import TransitRepository

    engine = create_sqlite_engine(":memory:")
    repository = TransitRepository(engine, "sqlite")
    await repository.create_tables()
    zip_path = Path("tmpgtfs.zip")  # noqa: ASYNC240
    zip_path.write_bytes(_mini_gtfs_zip())  # noqa: ASYNC240
    feed = parse_gtfs_zip(zip_path)
    await repository.load_feed(
        feed,
        source="test",
        licence="test-licence",
        services_payload={
            "services": [
                {
                    "service_id": "daily",
                    "monday": 1,
                    "tuesday": 1,
                    "wednesday": 1,
                    "thursday": 1,
                    "friday": 1,
                    "saturday": 1,
                    "sunday": 1,
                    "start_date": "20000101",
                    "end_date": "20991231",
                }
            ],
            "service_dates": [],
            "timezone": "Asia/Kolkata",
        },
    )
    repository.set_services(
        [
            {
                "service_id": "daily",
                "monday": True,
                "tuesday": True,
                "wednesday": True,
                "thursday": True,
                "friday": True,
                "saturday": True,
                "sunday": True,
                "start_date": "20000101",
                "end_date": "20991231",
            }
        ],
        [],
    )
    await repository.warm_caches()
    yield repository
    zip_path.unlink(missing_ok=True)  # noqa: ASYNC240
    await engine.dispose()


def create_sqlite_engine(path: str):
    from sqlalchemy.ext.asyncio import create_async_engine

    return create_async_engine(f"sqlite+aiosqlite:///{path}")


def _snapshot(now: float) -> RealtimeSnapshot:
    vehicle = RealtimeVehicle(
        vehicle_id="v1",
        trip_id="t1",
        route_id="r1",
        start_date=None,
        label="AP01AB1234",
        license_plate=None,
        latitude=16.505,
        longitude=80.605,
        bearing=90.0,
        speed=5.0,
        timestamp=int(now),
    )
    snapshot = RealtimeSnapshot(feed_time=int(now), fetched_at=now, vehicles=[vehicle])
    snapshot.trip_updates = {
        "t1": RealtimeTripUpdate(
            trip_id="t1",
            route_id="r1",
            start_date=None,
            vehicle_id="v1",
            timestamp=int(now),
            stop_times=[
                StopTimePrediction(
                    stop_id="s3",
                    stop_sequence=3,
                    arrival_delay=120,
                    departure_delay=120,
                    arrival_time=None,
                    departure_time=None,
                ),
            ],
        )
    }
    snapshot.vehicles_matched = 1
    return snapshot


def test_polyline_projection() -> None:
    shape = [[16.5, 80.6], [16.51, 80.61], [16.52, 80.62]]
    fraction, remaining = project_onto_polyline(shape, 16.5, 80.6)
    assert fraction == 0.0
    assert remaining > 3000  # ~2 legs of ~1.5 km each

    mid_fraction, _ = project_onto_polyline(shape, 16.51, 80.61)
    assert 0.4 < mid_fraction < 0.6


def test_gtfs_time_epoch_uses_kolkata_and_beyond_24h() -> None:
    from datetime import date, datetime
    from zoneinfo import ZoneInfo

    epoch = seconds_to_epoch_for_day(25 * 3600 + 30 * 60, date(2026, 11, 28))
    local = datetime.fromtimestamp(epoch, ZoneInfo("Asia/Kolkata"))
    assert local.day == 29  # 25:30 Service-day-1 → next day 01:30
    assert local.hour == 1 and local.minute == 30


async def test_load_and_query_repo(repo: TransitRepository) -> None:
    meta = await repo.get_meta()
    assert meta["feed_version"] == "1"
    assert meta["licence"] == "test-licence"

    routes = await repo.list_routes()
    assert routes[0]["short_name"] == "10K"

    trip_ids = await repo.trip_ids()
    assert trip_ids == {"t1"}

    nearby = await repo.nearby_stops(16.5, 80.6, limit=2)
    assert nearby[0]["stop_id"] == "s1"
    assert nearby[1]["stop_id"] == "s2"

    search = await repo.search("alpha")
    assert search["routes"] and search["stops"]

    shape = await repo.route_shape("r1")
    assert shape and shape[0] == [16.5, 80.6]

    stops = await repo.route_stops("r1")
    assert [s["stop_id"] for s in stops] == ["s1", "s2", "s3"]


async def test_arrivals_prediction_beats_schedule(repo: TransitRepository) -> None:
    now = time.time()
    ctx = LiveContext(
        repo=repo, snapshot=_snapshot(now), stale_after_seconds=90.0, estimated_speed_kmh=22.0
    )
    result = await stop_arrivals(ctx, "s3")
    assert result is not None
    arrivals = result["arrivals"]
    assert len(arrivals) == 1
    arrival = arrivals[0]
    # Prediction path: scheduled + 120 s delay, labelled "predicted"
    scheduled = arrival["scheduledTime"]
    assert arrival["source"] == "predicted"
    assert arrival["predictedTime"] == scheduled + 120
    assert arrival["delaySeconds"] == 120


async def test_arrivals_estimateWithoutPrediction_labels_estimate(repo: TransitRepository) -> None:
    now = time.time()
    snapshot = _snapshot(now)
    snapshot.trip_updates.clear()  # remove prediction → estimate path
    ctx = LiveContext(
        repo=repo, snapshot=snapshot, stale_after_seconds=90.0, estimated_speed_kmh=22.0
    )
    result = await stop_arrivals(ctx, "s3")
    arrival = result["arrivals"][0]  # type: ignore[index]
    assert arrival["source"] == "estimate"
    assert arrival["estimateTime"] is not None
    assert arrival["predictedTime"] is None


async def test_arrivals_unknown_stop(repo: TransitRepository) -> None:
    now = time.time()
    ctx = LiveContext(
        repo=repo, snapshot=_snapshot(now), stale_after_seconds=90.0, estimated_speed_kmh=22.0
    )
    assert await stop_arrivals(ctx, "missing") is None


async def test_stale_vehicle_state(repo: TransitRepository) -> None:
    from yatriq_api.feeds.live import vehicle_state

    now = time.time()
    ctx = LiveContext(repo=repo, snapshot=None, stale_after_seconds=90.0, estimated_speed_kmh=22.0)
    assert vehicle_state(int(now - 10), ctx) == "live"
    assert vehicle_state(int(now - 300), ctx) == "stale"
    assert vehicle_state(0, ctx) == "stale"
