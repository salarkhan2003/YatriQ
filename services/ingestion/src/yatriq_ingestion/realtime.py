from __future__ import annotations

from dataclasses import dataclass

from google.protobuf.message import DecodeError
from google.transit import gtfs_realtime_pb2


class RealtimeFeedError(ValueError):
    """Raised when a GTFS-Realtime payload cannot be decoded."""


@dataclass(frozen=True)
class RealtimeFeedSummary:
    feed_version: str
    incrementality: str
    header_timestamp: int | None
    entity_count: int
    vehicle_count: int
    trip_update_count: int
    alert_count: int


def inspect_realtime_feed(payload: bytes) -> RealtimeFeedSummary:
    message = gtfs_realtime_pb2.FeedMessage()
    try:
        message.ParseFromString(payload)
    except DecodeError as exc:
        raise RealtimeFeedError("Payload is not valid GTFS-Realtime protobuf data.") from exc

    if not message.HasField("header"):
        raise RealtimeFeedError("GTFS-Realtime payload has no feed header.")

    header = message.header
    incrementality = gtfs_realtime_pb2.FeedHeader.Incrementality.Name(header.incrementality)
    vehicle_count = sum(entity.HasField("vehicle") for entity in message.entity)
    trip_update_count = sum(entity.HasField("trip_update") for entity in message.entity)
    alert_count = sum(entity.HasField("alert") for entity in message.entity)

    return RealtimeFeedSummary(
        feed_version=header.gtfs_realtime_version,
        incrementality=incrementality,
        header_timestamp=header.timestamp or None,
        entity_count=len(message.entity),
        vehicle_count=vehicle_count,
        trip_update_count=trip_update_count,
        alert_count=alert_count,
    )
