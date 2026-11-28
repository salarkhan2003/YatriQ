import pytest
from google.transit import gtfs_realtime_pb2

from yatriq_ingestion.realtime import RealtimeFeedError, inspect_realtime_feed


def build_feed() -> bytes:
    message = gtfs_realtime_pb2.FeedMessage()
    message.header.gtfs_realtime_version = "2.0"
    message.header.incrementality = gtfs_realtime_pb2.FeedHeader.FULL_DATASET
    message.header.timestamp = 1_700_000_000

    vehicle = message.entity.add()
    vehicle.id = "vehicle-1"
    vehicle.vehicle.vehicle.id = "test-vehicle"

    alert = message.entity.add()
    alert.id = "alert-1"
    alert.alert.cause = gtfs_realtime_pb2.Alert.Cause.UNKNOWN_CAUSE

    return message.SerializeToString()


def test_realtime_feed_summary() -> None:
    summary = inspect_realtime_feed(build_feed())

    assert summary.feed_version == "2.0"
    assert summary.incrementality == "FULL_DATASET"
    assert summary.header_timestamp == 1_700_000_000
    assert summary.entity_count == 2
    assert summary.vehicle_count == 1
    assert summary.trip_update_count == 0
    assert summary.alert_count == 1


def test_realtime_rejects_garbage() -> None:
    with pytest.raises(RealtimeFeedError):
        inspect_realtime_feed(b"not protobuf")


def test_realtime_requires_header() -> None:
    with pytest.raises(RealtimeFeedError, match="no feed header"):
        inspect_realtime_feed(b"")
