"""Live transit service — combines the static store with realtime snapshots.

This is where the honesty rules live:

- `predicted` arrivals come only from the upstream GTFS-RT trip updates.
- When no prediction exists but the vehicle position is known, an `estimate`
  is derived from remaining route geometry and distance/speed assumptions.
  The API marks these clearly (`source: "estimate"`) — they are never presented
  as official real-time predictions.
- Stale vehicles are flagged using the vehicle's own feed timestamp.
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from datetime import date, datetime
from typing import Any
from zoneinfo import ZoneInfo

from yatriq_api.feeds.realtime import RealtimeSnapshot
from yatriq_api.store.transit import (
    TransitRepository,
    project_onto_polyline,
    seconds_to_epoch_for_day,
)

NO_ALERTS_NOTICE = (
    "Service alerts are not published by the current data source "
    "(reclaim.city provides VehiclePositions and TripUpdates only)."
)

SERVICE_TZ = ZoneInfo("Asia/Kolkata")


@dataclass(slots=True)
class LiveContext:
    repo: TransitRepository
    snapshot: RealtimeSnapshot | None
    stale_after_seconds: float
    estimated_speed_kmh: float


def service_day() -> date:
    return datetime.now(SERVICE_TZ).date()


def vehicle_state(vehicle_timestamp: int, ctx: LiveContext) -> str:
    if vehicle_timestamp <= 0:
        return "stale"
    age = time.time() - vehicle_timestamp
    return "stale" if age > ctx.stale_after_seconds else "live"


async def vehicle_payload(
    ctx: LiveContext, route_id: str | None = None, vehicle_id: str | None = None, limit: int = 500
) -> list[dict[str, Any]]:
    if ctx.snapshot is None:
        return []
    repo = ctx.repo
    vehicles = ctx.snapshot.vehicles
    if vehicle_id:
        vehicles = [v for v in vehicles if v.vehicle_id == vehicle_id]
    if route_id:
        vehicles = [v for v in vehicles if v.route_id == route_id]

    payload: list[dict[str, Any]] = []
    for vehicle in vehicles[:limit]:
        record: dict[str, Any] = {
            "id": vehicle.vehicle_id,
            "routeId": vehicle.route_id,
            "label": vehicle.label or vehicle.vehicle_id,
            "latitude": vehicle.latitude,
            "longitude": vehicle.longitude,
            "bearing": vehicle.bearing,
            "speed": vehicle.speed,
            "updatedAt": vehicle.timestamp,
            "state": vehicle_state(vehicle.timestamp, ctx),
            "tripMatched": vehicle.trip_matched,
        }
        if vehicle.trip_matched and vehicle.trip_id:
            record["tripId"] = vehicle.trip_id
            trip = await repo.trip_info(vehicle.trip_id)
            if trip:
                record["headsign"] = trip.get("headsign")
                record["serviceNumber"] = trip.get("short_name")
        payload.append(record)
    return payload


async def vehicle_detail(ctx: LiveContext, vehicle_id: str) -> dict[str, Any] | None:
    if ctx.snapshot is None:
        return None
    matches = [v for v in ctx.snapshot.vehicles if v.vehicle_id == vehicle_id]
    if not matches:
        return None
    vehicle = matches[0]

    detail: dict[str, Any] = {
        "vehicle": {
            "id": vehicle.vehicle_id,
            "routeId": vehicle.route_id,
            "label": vehicle.label or vehicle.vehicle_id,
            "licensePlate": vehicle.license_plate,
            "latitude": vehicle.latitude,
            "longitude": vehicle.longitude,
            "bearing": vehicle.bearing,
            "speed": vehicle.speed,
            "updatedAt": vehicle.timestamp,
            "state": vehicle_state(vehicle.timestamp, ctx),
            "tripMatched": vehicle.trip_matched,
            "tripId": vehicle.trip_id,
            "startDate": vehicle.start_date,
        },
        "trip": None,
        "route": None,
        "nextStops": [],
        "progress": None,
        "shape": None,
        "positionSource": "apsrtc-gps",
    }

    trip_id = vehicle.trip_id
    if not (vehicle.trip_matched and trip_id):
        return detail

    repo = ctx.repo
    trip = await repo.trip_info(trip_id)
    if trip is None:
        return detail
    detail["trip"] = trip
    if vehicle.route_id:
        detail["route"] = await repo.get_route(vehicle.route_id)

    shape = await repo.trip_shape(trip.get("shape_id"))
    if shape:
        fraction, _remaining = project_onto_polyline(shape, vehicle.latitude, vehicle.longitude)
        detail["progress"] = round(fraction, 4)
        detail["shape"] = shape

    now_epoch = time.time()
    upcoming = await upcoming_stop_times_for_trip(ctx.repo, trip_id)
    prediction_by_sequence: dict[int, Any] = {}
    if ctx.snapshot:
        update = ctx.snapshot.trip_updates.get(trip_id)
        if update:
            prediction_by_sequence = {p.stop_sequence: p for p in update.stop_times}

    next_stops: list[dict[str, Any]] = []
    for entry in upcoming:
        # The feed carries no currentStopSequence, so "next" stops are those
        # still ahead of the vehicle: later schedule time and, when the shape
        # is known, further along the route than the vehicle's position.
        if entry["arrival_epoch"] < now_epoch - 120:
            continue
        if shape and entry.get("lat") is not None:
            stop_fraction, _ = project_onto_polyline(shape, entry["lat"], entry["lon"])
            if stop_fraction <= fraction:
                continue
        sequence = entry["stop_sequence"]
        prediction = prediction_by_sequence.get(sequence)
        record: dict[str, Any] = {
            "stopId": entry["stop_id"],
            "name": entry.get("name"),
            "latitude": entry.get("lat"),
            "longitude": entry.get("lon"),
            "stopSequence": sequence,
            "scheduledTime": entry["arrival_epoch"],
            "predictedTime": (
                prediction.arrival_time if prediction and prediction.arrival_time else None
            ),
            "delaySeconds": prediction.arrival_delay if prediction else None,
            "estimateTime": None,
            "source": "predicted" if prediction else "scheduled",
        }
        # Position-based estimate when no explicit prediction exists.
        if record["predictedTime"] is None and shape and entry.get("lat") is not None:
            stop_fraction, stop_remaining = project_onto_polyline(shape, entry["lat"], entry["lon"])
            if stop_fraction > fraction:
                remaining_m = max(0.0, stop_remaining * (1.0 - fraction))
                assumed_mps = ctx.estimated_speed_kmh / 3.6
                record["estimateTime"] = round(now_epoch + remaining_m / assumed_mps)
                record["source"] = "estimate"
        next_stops.append(record)
        if len(next_stops) >= 8:
            break
    detail["nextStops"] = next_stops
    return detail


async def upcoming_stop_times_for_trip(
    repo: TransitRepository, trip_id: str
) -> list[dict[str, Any]]:
    """Scheduled stop times of a trip with stop coordinates attached."""
    day = service_day()
    rows = await repo.stop_times_for_trip(trip_id)
    stop_by_id = {s["stop_id"]: s for s in await repo.stops_list()}
    upcoming = []
    for row in rows:
        entry = dict(row)
        stop = stop_by_id.get(row["stop_id"])
        if stop:
            entry["name"] = stop["name"]
            entry["lat"] = stop["lat"]
            entry["lon"] = stop["lon"]
        entry["arrival_epoch"] = seconds_to_epoch_for_day(row["arrival_seconds"], day)
        upcoming.append(entry)
    upcoming.sort(key=lambda e: e["stop_sequence"])
    return upcoming


async def stop_arrivals(ctx: LiveContext, stop_id: str, limit: int = 10) -> dict[str, Any] | None:
    repo = ctx.repo
    stop = await repo.get_stop(stop_id)
    if stop is None:
        return None

    day = service_day()
    rows = await repo.stop_times_for_stop(stop_id, day)
    if ctx.snapshot:
        update_by_trip = ctx.snapshot.trip_updates
        vehicles_by_trip = {v.trip_id: v for v in ctx.snapshot.vehicles if v.trip_id}
    else:
        update_by_trip, vehicles_by_trip = {}, {}

    now_epoch = time.time()
    arrivals: list[dict[str, Any]] = []
    for row in rows:
        trip_id = row["trip_id"]
        scheduled_epoch = seconds_to_epoch_for_day(row["arrival_seconds"], day)
        if scheduled_epoch < now_epoch - 60:
            continue

        record: dict[str, Any] = {
            "tripId": trip_id,
            "routeId": row["route_id"],
            "headsign": row["headsign"] or row["short_name"],
            "serviceNumber": row["short_name"],
            "stopSequence": row["stop_sequence"],
            "scheduledTime": round(scheduled_epoch),
            "predictedTime": None,
            "delaySeconds": None,
            "estimateTime": None,
            "liveVehicleId": None,
            "source": "scheduled",
        }

        # 1) Real-time prediction from the trip updates feed.
        update = update_by_trip.get(trip_id)
        prediction = None
        if update:
            prediction = next(
                (p for p in update.stop_times if p.stop_sequence == row["stop_sequence"]), None
            )
        if prediction and (prediction.arrival_time or prediction.arrival_delay is not None):
            if prediction.arrival_time:
                record["predictedTime"] = round(prediction.arrival_time)
            elif prediction.arrival_delay is not None:
                record["predictedTime"] = round(scheduled_epoch + prediction.arrival_delay)
            if prediction.arrival_delay is not None:
                record["delaySeconds"] = prediction.arrival_delay
            record["source"] = "predicted"

        # 2) Position-based estimate when there is no prediction. Clearly
        # labelled downstream as an estimate, never as an official prediction.
        if record["predictedTime"] is None and trip_id in vehicles_by_trip:
            vehicle = vehicles_by_trip[trip_id]
            record["liveVehicleId"] = vehicle.vehicle_id
            shape = await repo.trip_shape(row["shape_id"])
            if shape:
                fraction, remaining = project_onto_polyline(
                    shape, vehicle.latitude, vehicle.longitude
                )
                assumed_mps = ctx.estimated_speed_kmh / 3.6
                record["estimateTime"] = round(
                    now_epoch + max(0.0, remaining * (1.0 - fraction)) / assumed_mps
                )
                record["source"] = "estimate"

        arrivals.append(record)
        if len(arrivals) >= limit:
            break

    arrivals.sort(key=lambda a: a["predictedTime"] or a["estimateTime"] or a["scheduledTime"])
    return {
        "stop": {
            "id": stop["stop_id"],
            "name": stop["name"],
            "code": stop.get("code"),
            "latitude": stop["lat"],
            "longitude": stop["lon"],
        },
        "arrivals": arrivals,
    }


async def journey_search(
    ctx: LiveContext, from_id: str, to_id: str, limit: int = 40
) -> dict[str, Any]:
    """Trip options between two stops: live, scheduled and completed today.

    Status per option:
    - "live":      a vehicle is currently reporting on this trip; the ETA at
                   the destination comes from the trip-updates prediction when
                   available, else the scheduled time shifted by the reported
                   delay.
    - "scheduled": departs later today; nothing is on the road yet.
    - "completed": already departed today with no vehicle reporting.
    """
    repo = ctx.repo
    day = service_day()
    from_stop = await repo.get_stop(from_id)
    to_stop = await repo.get_stop(to_id)
    rows = await repo.journey_trips(from_id, to_id, limit)

    if ctx.snapshot:
        update_by_trip = ctx.snapshot.trip_updates
        vehicles_by_trip = {v.trip_id: v for v in ctx.snapshot.vehicles if v.trip_id}
    else:
        update_by_trip, vehicles_by_trip = {}, {}

    now_epoch = time.time()
    options: list[dict[str, Any]] = []
    for row in rows:
        trip_id = row["trip_id"]
        dep_epoch = seconds_to_epoch_for_day(row["dep_seconds"], day)
        arr_epoch = seconds_to_epoch_for_day(row["arr_seconds"], day)

        update = update_by_trip.get(trip_id)
        prediction_by_seq = (
            {p.stop_sequence: p for p in update.stop_times} if update else {}
        )
        prediction = prediction_by_seq.get(row["to_seq"])
        delay = prediction.arrival_delay if prediction else None
        eta = (
            round(prediction.arrival_time)
            if prediction and prediction.arrival_time
            else None
        )

        vehicle = vehicles_by_trip.get(trip_id)
        if vehicle:
            status = "live"
            if eta is None and delay:
                eta = round(arr_epoch + delay)
            vehicle_payload_item = {
                "id": vehicle.vehicle_id,
                "label": vehicle.label or vehicle.vehicle_id,
                "bearing": vehicle.bearing,
                "speed": vehicle.speed,
                "latitude": vehicle.latitude,
                "longitude": vehicle.longitude,
                "state": vehicle_state(vehicle.timestamp, ctx),
            }
        elif dep_epoch < now_epoch - 60:
            status = "completed"
            vehicle_payload_item = None
        else:
            status = "scheduled"
            vehicle_payload_item = None

        options.append(
            {
                "tripId": trip_id,
                "routeId": row["route_id"],
                "routeShortName": row["route_short"],
                "routeLongName": row["route_long"],
                "headsign": row["headsign"] or row["short_name"],
                "serviceNumber": row["short_name"],
                "depTime": round(dep_epoch),
                "arrTime": round(arr_epoch),
                "status": status,
                "etaAtDest": eta,
                "delaySeconds": delay,
                "vehicle": vehicle_payload_item,
            }
        )

    return {
        "fromStop": {
            "id": from_id,
            "name": from_stop["name"] if from_stop else from_id,
        },
        "toStop": {
            "id": to_id,
            "name": to_stop["name"] if to_stop else to_id,
        },
        "options": options,
    }
