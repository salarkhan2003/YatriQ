"""Tests for the GTFS static parser and the realtime normaliser."""

from __future__ import annotations

import io
import json
import zipfile
from datetime import date

import pytest

from yatriq_api.feeds.gtfs import (
    GtfsFeed,
    parse_gtfs_time,
    parse_gtfs_zip,
    service_active,
    service_active_on,
)
from yatriq_api.feeds.realtime import (
    parse_trip_updates,
    parse_vehicle_positions,
)


def _build_gtfs_zip(rows: dict[str, str]) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, content in rows.items():
            archive.writestr(name, content)
    return buffer.getvalue()


def _sample_feed() -> bytes:
    agency = (
        "agency_id,agency_name,agency_url,agency_timezone\n"
        "APSRTC,Andhra Pradesh State Road Transport Corporation,https://apsrtc.ap.gov.in,Asia/Kolkata\n"
    )
    feed_info = "feed_publisher_name,feed_publisher_url,feed_lang,feed_version\nreclaim.city,https://maps.reclaim.city/apsrtc/,en,202611111411\n"
    calendar = (
        "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\n"
        "daily,1,1,1,1,1,1,1,20261101,20271031\n"
    )
    calendar_dates = "service_id,date,exception_type\ndaily,20261225,2\n"
    routes_rows = (
        "route_id,agency_id,route_short_name,route_long_name,route_desc,route_type\n"
        "r1,APSRTC,10K,Alpha – Beta,,3\n"
        "broken-no-name,APSRTC,,,\n"
    )
    stops_rows = (
        "stop_id,stop_name,stop_lat,stop_lon\n"
        "s1,Alpha Stop,16.5000,80.6000\n"
        "s2,Beta Stop,16.5200,80.6200\n"
        "s3,Bad Stop,999.0,80.60\n"
    )
    trips_rows = (
        "route_id,service_id,trip_id,trip_headsign,shape_id\n"
        "r1,daily,t1,Beta,sh1\n"
        "r1,daily,t2,Gamma,\n"
    )
    stop_times_rows = (
        "trip_id,arrival_time,departure_time,stop_id,stop_sequence,timepoint\n"
        "t1,25:30:00,25:30:00,s1,1,1\n"
        "t1,26:00:00,26:00:00,s2,2,1\n"
        "t2,,,,s1,1,1\n"  # missing times → skipped row
    )
    shapes_rows = (
        "shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence\n"
        "sh1,16.5000,80.6000,1\n"
        "sh1,16.5100,80.6100,2\n"
        "sh1,16.5200,80.6200,3\n"
    )
    return _build_gtfs_zip(
        {
            "agency.txt": agency,
            "feed_info.txt": feed_info,
            "calendar.txt": calendar,
            "calendar_dates.txt": calendar_dates,
            "routes.txt": routes_rows,
            "stops.txt": stops_rows,
            "trips.txt": trips_rows,
            "stop_times.txt": stop_times_rows,
            "shapes.txt": shapes_rows,
        }
    )


def test_parse_gtfs_time_beyond_24h() -> None:
    assert parse_gtfs_time("25:30:00") == 25 * 3600 + 30 * 60
    assert parse_gtfs_time("00:15:30") == 930


def test_service_active_and_exceptions() -> None:
    feed = GtfsFeed()
    feed.services.append(
        type(
            "S",
            (),
            {
                "service_id": "daily",
                "monday": True,
                "tuesday": True,
                "wednesday": True,
                "thursday": True,
                "friday": True,
                "saturday": True,
                "sunday": True,
                "start_date": date(2026, 11, 1),
                "end_date": date(2027, 10, 31),
            },
        )()
    )
    feed.service_dates.append(
        type("E", (), {"service_id": "daily", "date": date(2026, 12, 25), "added": False})()
    )
    assert service_active(feed.services[0], date(2026, 11, 28))  # type: ignore[arg-type]
    assert not service_active(feed.services[0], date(2026, 10, 30))  # type: ignore[arg-type]
    assert service_active_on(feed, "daily", date(2026, 11, 20))
    assert not service_active_on(feed, "daily", date(2026, 12, 25))  # removed by exception


def test_parse_sample_feed(tmp_path) -> None:
    feed_zip = tmp_path / "gtfs.zip"
    feed_zip.write_bytes(_sample_feed())
    feed = parse_gtfs_zip(feed_zip)

    assert feed.info.version == "202611111411"
    assert [r.route_id for r in feed.routes] == ["r1"]  # invalid row skipped
    assert {s.stop_id for s in feed.stops} == {"s1", "s2"}  # bad lat skipped
    assert feed.skipped_rows.get("stops") == 1
    assert feed.skipped_rows.get("stop_times") == 1

    # GTFS times beyond 24:00 preserved and converted
    t1 = [st for st in feed.stop_times if st.trip_id == "t1"]
    assert t1[0].arrival_time == "25:30:00"
    assert t1[0].arrival_seconds == 25 * 3600 + 30 * 60

    # Optional shape file parsed and sequence-ordered
    assert [(p.lat, p.lon) for p in feed.shapes] == [
        (16.5, 80.6),
        (16.51, 80.61),
        (16.52, 80.62),
    ]

    assert feed.services[0].start_date == date(2026, 11, 1)
    assert feed.service_dates[0].added is False

    # Missing files: optional-file handling is safe
    minimal = _build_gtfs_zip({"routes.txt": "route_id,route_short_name\nx,X\n"})
    feed2_zip = tmp_path / "gtfs2.zip"
    feed2_zip.write_bytes(minimal)
    feed2 = parse_gtfs_zip(feed2_zip)
    assert feed2.stops == [] and feed2.services == []


def _vp_payload() -> dict:
    return {
        "header": {
            "gtfsRealtimeVersion": "2.0",
            "incrementality": "FULL_DATASET",
            "timestamp": "1795846196",
        },
        "entity": [
            {
                "id": "28112026_VJ06_1_VISAKHAPATNAM",
                "vehicle": {
                    "trip": {
                        "tripId": "VJ06_1_VISAKHAPATNAM",
                        "startDate": "20261128",
                        "routeId": "9012-vijayawada-visakhapatnam",
                    },
                    "position": {
                        "latitude": 17.28042,
                        "longitude": 82.40373,
                        "bearing": 15.4,
                        "speed": 0,
                    },
                    "timestamp": "1795845923",
                    "vehicle": {
                        "id": "28112026_VJ06_1_VISAKHAPATNAM",
                        "label": "AP31Z0263",
                        "licensePlate": "AP31Z0263",
                    },
                },
            },
            {
                "id": "dup",
                "vehicle": {
                    "trip": {"tripId": "dup-trip", "routeId": "r"},
                    "position": {"latitude": 17.0, "longitude": 82.0},
                    "timestamp": "1795845800",
                    "vehicle": {"id": "dup"},
                },
            },
            {
                "id": "dup",
                "vehicle": {
                    "trip": {"tripId": "dup-trip", "routeId": "r"},
                    "position": {"latitude": 17.5, "longitude": 82.5},
                    "timestamp": "1795845900",
                    "vehicle": {"id": "dup"},
                },
            },
            {
                "id": "bad-coords",
                "vehicle": {
                    "trip": {"tripId": "t", "routeId": "r"},
                    "position": {"latitude": 999, "longitude": 82.0},
                    "timestamp": "1795845900",
                    "vehicle": {"id": "bad"},
                },
            },
            {"id": "decoy", "tripUpdate": {}},
        ],
    }


def test_parse_vehicle_positions_normalises() -> None:
    feed_time, vehicles = parse_vehicle_positions(_vp_payload())
    assert feed_time == 1795846196
    # duplicates collapse, invalid coordinates skipped, non-vehicle entities ignored
    assert len(vehicles) == 2
    first = vehicles[0]
    assert first.vehicle_id == "28112026_VJ06_1_VISAKHAPATNAM"
    assert first.trip_id == "VJ06_1_VISAKHAPATNAM"
    assert first.route_id == "9012-vijayawada-visakhapatnam"
    assert abs(first.latitude - 17.28042) < 1e-9
    assert first.label == "AP31Z0263"
    assert first.timestamp == 1795845923


def test_parse_vehicle_positions_rejects_malformed() -> None:
    with pytest.raises(ValueError):
        parse_vehicle_positions({"header": {}})
    with pytest.raises(json.JSONDecodeError):
        json.loads("{not json")


def test_parse_vehicle_positions_deduplicates_physical_plate_keeping_newest() -> None:
    payload = {
        "header": {"timestamp": "1795846200"},
        "entity": [
            {
                "id": "28112026_H015_1_MARKAPURAM",
                "vehicle": {
                    "trip": {
                        "tripId": "H015_1_MARKAPURAM",
                        "startDate": "20261128",
                        "routeId": "r1",
                    },
                    "position": {"latitude": 16.1, "longitude": 80.1},
                    "timestamp": "1795846100",
                    "vehicle": {
                        "id": "28112026_H015_1_MARKAPURAM",
                        "label": "AP40Z0855",
                        "licensePlate": "AP40Z0855",
                    },
                },
            },
            {
                "id": "28112026_H015_2_MARKAPURAM",
                "vehicle": {
                    "trip": {
                        "tripId": "H015_2_MARKAPURAM",
                        "startDate": "20261128",
                        "routeId": "r1",
                    },
                    "position": {"latitude": 16.2, "longitude": 80.2},
                    "timestamp": "1795846180",
                    "vehicle": {
                        "id": "28112026_H015_2_MARKAPURAM",
                        "label": "AP40Z0855",
                        "licensePlate": "AP40Z0855",
                    },
                },
            },
        ],
    }
    _, vehicles = parse_vehicle_positions(payload)
    assert len(vehicles) == 1
    assert vehicles[0].vehicle_id == "28112026_H015_2_MARKAPURAM"
    assert vehicles[0].timestamp == 1795846180
    assert abs(vehicles[0].latitude - 16.2) < 1e-9


def _tu_payload() -> dict:
    return {
        "header": {"timestamp": "1795846196"},
        "entity": [
            {
                "id": "tu-VJ06_1_VISAKHAPATNAM",
                "tripUpdate": {
                    "trip": {
                        "tripId": "VJ06_1_VISAKHAPATNAM",
                        "startDate": "20261128",
                        "routeId": "9012-vijayawada-visakhapatnam",
                    },
                    "timestamp": "1795845923",
                    "vehicle": {"id": "28112026_VJ06_1_VISAKHAPATNAM"},
                    "stopTimeUpdate": [
                        {
                            "stopSequence": 14,
                            "arrival": {"delay": 2696, "time": "1795846196"},
                            "stopId": "681",
                        },
                        {
                            "stopSequence": 15,
                            "departure": {"delay": 2700},
                            "stopId": "222520",
                        },
                        {"stopSequence": None, "arrival": {}},  # no sequence → skipped
                    ],
                },
            }
        ],
    }


def test_parse_trip_updates() -> None:
    feed_time, updates = parse_trip_updates(_tu_payload())
    assert feed_time == 1795846196
    update = updates["VJ06_1_VISAKHAPATNAM"]
    assert update.vehicle_id == "28112026_VJ06_1_VISAKHAPATNAM"
    assert len(update.stop_times) == 2  # sequence-less entry skipped
    assert update.stop_times[0].arrival_delay == 2696
    assert update.stop_times[0].arrival_time == 1795846196
    assert update.stop_times[1].departure_delay == 2700
    assert update.stop_times[1].arrival_time is None
