"""GTFS-Realtime feed client and normaliser.

Fetches the reclaim.city APSRTC realtime endpoints (JSON mirror of the official
GTFS-RT 2.0 protobuf, which the provider publishes alongside the .pb), normalises
records into typed snapshots, and tracks freshness honestly.

Field notes from the provider (github.com/reclaimchennai/apsrtc):
- vehicle entity id is ``<ddmmyyyy>_<trip_id>``; ``vehicle.trip.tripId`` matches
  the static GTFS ``trip_id`` and ``vehicle.trip.routeId`` the static ``route_id``.
- feeds are FULL_DATASET; the header timestamp is the newest position age.
- TripUpdates carry per-stop ``delay`` and absolute ``time`` predictions.
"""

from __future__ import annotations

import asyncio
import logging
import random
import time
from dataclasses import dataclass, field
from typing import Any

import httpx

logger = logging.getLogger(__name__)


class FeedUnavailableError(RuntimeError):
    pass


@dataclass(slots=True)
class RealtimeVehicle:
    vehicle_id: str
    trip_id: str | None
    route_id: str | None
    start_date: str | None
    label: str | None
    license_plate: str | None
    latitude: float
    longitude: float
    bearing: float | None
    speed: float | None
    timestamp: int  # seconds since epoch
    # Filled by the caller after matching against static GTFS:
    trip_matched: bool = False


@dataclass(slots=True)
class StopTimePrediction:
    stop_id: str
    stop_sequence: int
    arrival_delay: int | None
    departure_delay: int | None
    arrival_time: int | None  # epoch seconds, absolute prediction
    departure_time: int | None


@dataclass(slots=True)
class RealtimeTripUpdate:
    trip_id: str
    route_id: str | None
    start_date: str | None
    vehicle_id: str | None
    timestamp: int
    stop_times: list[StopTimePrediction] = field(default_factory=list)


@dataclass(slots=True)
class RealtimeSnapshot:
    """One normalised point-in-time view of both feeds."""

    feed_time: int | None  # upstream header timestamp (epoch seconds)
    fetched_at: float  # our retrieval time (time.time())
    vehicles: list[RealtimeVehicle] = field(default_factory=list)
    trip_updates: dict[str, RealtimeTripUpdate] = field(default_factory=dict)
    upstream_status: dict[str, Any] = field(default_factory=dict)
    vehicles_matched: int = 0
    errors: list[str] = field(default_factory=list)

    @property
    def age_seconds(self) -> float:
        if self.feed_time is None:
            return float("inf")
        return max(0.0, time.time() - self.feed_time)

    def is_fresh(self, max_age: float = 90.0) -> bool:
        return self.age_seconds <= max_age


def _epoch(value: Any) -> int | None:
    """Upstream timestamps arrive as JSON strings; tolerate ints too."""
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _float(value: Any) -> float | None:
    try:
        return float(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None


def parse_vehicle_positions(payload: dict[str, Any]) -> tuple[int | None, list[RealtimeVehicle]]:
    header = payload.get("header") or {}
    entities = payload.get("entity")
    if entities is None or not isinstance(entities, list):
        raise ValueError("vehicle_positions payload missing entity list")

    by_physical: dict[str, tuple[tuple[int, int, str], RealtimeVehicle]] = {}
    for entity in entities:
        if not isinstance(entity, dict):
            continue
        vehicle = entity.get("vehicle") or {}
        trip = vehicle.get("trip") or {}
        position = vehicle.get("position") or {}
        descriptor = vehicle.get("vehicle") or {}

        vehicle_id = descriptor.get("id") or entity.get("id")
        lat = _float(position.get("latitude"))
        lon = _float(position.get("longitude"))
        if (
            not vehicle_id
            or lat is None
            or lon is None
            or not (-90 <= lat <= 90)
            or not (-180 <= lon <= 180)
        ):
            continue

        label = descriptor.get("label") or None
        license_plate = descriptor.get("licensePlate") or None
        trip_id = trip.get("tripId") or None
        start_date = trip.get("startDate") or None
        ts = _epoch(vehicle.get("timestamp")) or 0

        # Physical buses in the APSRTC feed can appear under multiple trip-scoped
        # entity IDs (e.g. an older trip and a newly started trip for the same
        # registration plate). Collapse by physical vehicle keeping the newest fix.
        phys_raw = license_plate or label or str(vehicle_id)
        physical_key = str(phys_raw).strip().upper()
        rank = (ts, 1 if trip_id else 0, str(start_date or ""))
        existing = by_physical.get(physical_key)
        if existing is not None and existing[0] >= rank:
            continue

        by_physical[physical_key] = (
            rank,
            RealtimeVehicle(
                vehicle_id=str(vehicle_id),
                trip_id=trip_id,
                route_id=(trip.get("routeId") or None),
                start_date=start_date,
                label=label,
                license_plate=license_plate,
                latitude=lat,
                longitude=lon,
                bearing=_float(position.get("bearing")),
                speed=_float(position.get("speed")),
                timestamp=ts,
            ),
        )
    return _epoch(header.get("timestamp")), [item[1] for item in by_physical.values()]


def parse_trip_updates(payload: dict[str, Any]) -> tuple[int | None, dict[str, RealtimeTripUpdate]]:
    header = payload.get("header") or {}
    entities = payload.get("entity")
    if entities is None or not isinstance(entities, list):
        raise ValueError("trip_updates payload missing entity list")

    updates: dict[str, RealtimeTripUpdate] = {}
    for entity in entities:
        if not isinstance(entity, dict):
            continue
        update = entity.get("tripUpdate") or {}
        trip = update.get("trip") or {}
        trip_id = trip.get("tripId")
        if not trip_id:
            continue
        descriptor = update.get("vehicle") or {}
        stop_times: list[StopTimePrediction] = []
        for stu in update.get("stopTimeUpdate") or []:
            if not isinstance(stu, dict):
                continue
            arrival = stu.get("arrival") or {}
            departure = stu.get("departure") or {}
            sequence = stu.get("stopSequence")
            if sequence is None:
                continue
            stop_times.append(
                StopTimePrediction(
                    stop_id=str(stu.get("stopId") or "") or "",
                    stop_sequence=int(sequence),
                    arrival_delay=_epoch(arrival.get("delay"))
                    if arrival.get("delay") is not None
                    else None,
                    departure_delay=_epoch(departure.get("delay"))
                    if departure.get("delay") is not None
                    else None,
                    arrival_time=_epoch(arrival.get("time")),
                    departure_time=_epoch(departure.get("time")),
                )
            )
        stop_times.sort(key=lambda s: s.stop_sequence)
        updates[str(trip_id)] = RealtimeTripUpdate(
            trip_id=str(trip_id),
            route_id=trip.get("routeId") or None,
            start_date=trip.get("startDate") or None,
            vehicle_id=descriptor.get("id") or None,
            timestamp=_epoch(update.get("timestamp")) or 0,
            stop_times=stop_times,
        )
    return _epoch(header.get("timestamp")), updates


class RealtimeFeedClient:
    """Polite polling client for the upstream JSON feeds.

    - honours a minimum interval between upstream fetches;
    - exponential backoff with jitter on failures;
    - keeps the last good snapshot (the provider itself keeps serving the last
      good feed when its source stops).
    """

    def __init__(
        self,
        base_url: str = "https://maps.reclaim.city/apsrtc/rt",
        timeout: float = 20.0,
        min_interval: float = 20.0,
    ) -> None:
        self._base_url = base_url.rstrip("/")
        self._timeout = timeout
        self._min_interval = min_interval
        self._last_fetch_at = 0.0
        self.snapshot: RealtimeSnapshot | None = None
        self._consecutive_failures = 0

    async def _fetch_json(self, client: httpx.AsyncClient, path: str) -> dict[str, Any]:
        response = await client.get(f"{self._base_url}/{path}", timeout=self._timeout)
        response.raise_for_status()
        return response.json()

    async def poll_once(self) -> RealtimeSnapshot:
        """Fetch both feeds (rate-limited) and return a merged snapshot."""
        wait = self._min_interval - (time.monotonic() - self._last_fetch_at)
        if wait > 0:
            await asyncio.sleep(wait)
        self._last_fetch_at = time.monotonic()

        snapshot = RealtimeSnapshot(feed_time=None, fetched_at=time.time())
        errors: list[str] = []
        async with httpx.AsyncClient(
            headers={"User-Agent": "Yatriq/0.1 (transit intelligence platform)"}
        ) as client:
            try:
                status = await self._fetch_json(client, "status.json")
                snapshot.upstream_status = status if isinstance(status, dict) else {}
            except Exception as exc:  # noqa: BLE001 - recorded, surfaced via status
                errors.append(f"status: {exc.__class__.__name__}")

            try:
                payload = await self._fetch_json(client, "vehicle_positions.json")
                feed_time, vehicles = parse_vehicle_positions(payload)
                snapshot.vehicles = vehicles
                snapshot.feed_time = feed_time
            except Exception as exc:  # noqa: BLE001
                errors.append(f"vehicle_positions: {exc.__class__.__name__}: {exc}")

            try:
                payload = await self._fetch_json(client, "trip_updates.json")
                _, updates = parse_trip_updates(payload)
                snapshot.trip_updates = updates
            except Exception as exc:  # noqa: BLE001
                errors.append(f"trip_updates: {exc.__class__.__name__}: {exc}")

        snapshot.errors = errors
        if snapshot.vehicles:
            # Keep the previous snapshot when this fetch wholly failed.
            self.snapshot = snapshot
            self._consecutive_failures = 0
        else:
            self._consecutive_failures += 1
            logger.warning(
                "vehicle positions fetch failed (%s consecutive); keeping last snapshot",
                self._consecutive_failures,
            )
        return self.snapshot if self.snapshot is not None else snapshot

    async def poll_forever(self, interval: float, on_snapshot=None) -> None:
        """Background loop with exponential backoff (max 5x interval)."""
        while True:
            try:
                snapshot = await self.poll_once()
                if on_snapshot is not None and snapshot.vehicles:
                    on_snapshot(snapshot)
                await asyncio.sleep(interval)
            except asyncio.CancelledError:
                raise
            except Exception:  # noqa: BLE001 - loop must survive outages
                backoff = min(interval * (2 ** min(self._consecutive_failures, 3)), interval * 5)
                await asyncio.sleep(backoff * (0.5 + random.random()))


def mark_trip_matches(vehicles: list[RealtimeVehicle], known_trip_ids: set[str]) -> int:
    """Set trip_matched flags against the static feed; returns matched count."""
    matched = 0
    for vehicle in vehicles:
        vehicle.trip_matched = bool(vehicle.trip_id and vehicle.trip_id in known_trip_ids)
        if vehicle.trip_matched:
            matched += 1
    return matched
