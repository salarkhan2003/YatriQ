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

import math
import time
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from yatriq_api.feeds.fares import calculate_fare, polyline_length_m, service_badge_label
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
        route_info = await repo.route_info(vehicle.route_id)
        if route_info or record.get("headsign") or record.get("serviceNumber"):
            record["serviceType"] = service_badge_label(
                route_info.get("route_desc") if route_info else None,
                route_info.get("long_name") if route_info else None,
                record.get("headsign"),
                record.get("serviceNumber"),
            )
        payload.append(record)
    return payload


def _haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6_371_000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))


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
        "stops": [],
        "nextStops": [],
        "originStop": None,
        "destinationStop": None,
        "currentLocationName": None,
        "progress": None,
        "shape": None,
        "positionSource": "apsrtc-gps",
    }

    repo = ctx.repo
    trip_id = vehicle.trip_id
    if not (vehicle.trip_matched and trip_id):
        detail["currentLocationName"] = await _nearest_stop_label(
            repo, vehicle.latitude, vehicle.longitude
        )
        return detail

    trip = await repo.trip_info(trip_id)
    if trip is None:
        detail["currentLocationName"] = await _nearest_stop_label(
            repo, vehicle.latitude, vehicle.longitude
        )
        return detail
    detail["trip"] = trip
    if vehicle.route_id:
        detail["route"] = await repo.get_route(vehicle.route_id)

    shape = await repo.trip_shape(trip.get("shape_id"))
    fraction = 0.0
    if shape:
        fraction, _remaining = project_onto_polyline(shape, vehicle.latitude, vehicle.longitude)
        detail["progress"] = round(fraction, 4)
        detail["shape"] = shape

    route_obj = detail.get("route")
    if route_obj:
        route_obj["serviceType"] = service_badge_label(
            route_obj.get("route_desc"),
            route_obj.get("long_name"),
            trip.get("headsign"),
            trip.get("short_name"),
        )
        detail["vehicle"]["serviceType"] = route_obj["serviceType"]
    route_dist_m = polyline_length_m(shape) if shape else 0.0
    if route_dist_m <= 0 and vehicle.route_id:
        route_dist_m = await repo.route_length_m(vehicle.route_id)
    if route_dist_m > 0:
        detail["fare"] = calculate_fare(
            distance_m=route_dist_m,
            route_desc=route_obj.get("route_desc") if route_obj else None,
            route_long_name=route_obj.get("long_name") if route_obj else None,
            headsign=trip.get("headsign"),
            short_name=trip.get("short_name"),
        )

    now_epoch = time.time()
    upcoming = await upcoming_stop_times_for_trip(ctx.repo, trip_id)
    prediction_by_sequence: dict[int, Any] = {}
    if ctx.snapshot:
        update = ctx.snapshot.trip_updates.get(trip_id)
        if update:
            prediction_by_sequence = {p.stop_sequence: p for p in update.stop_times}

    all_stops: list[dict[str, Any]] = []
    next_stops: list[dict[str, Any]] = []
    total_stops = len(upcoming)
    for idx, entry in enumerate(upcoming):
        has_coords = entry.get("lat") is not None and entry.get("lon") is not None
        stop_fraction: float | None = None
        stop_remaining: float | None = None
        if shape and has_coords:
            stop_fraction, stop_remaining = project_onto_polyline(shape, entry["lat"], entry["lon"])
            is_passed = stop_fraction <= fraction
        else:
            is_passed = entry["arrival_epoch"] < now_epoch - 120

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
            "passed": is_passed,
            "isOrigin": idx == 0,
            "isDestination": idx == total_stops - 1,
        }
        # Position-based estimate when no explicit prediction exists for upcoming stops.
        if (
            not is_passed
            and record["predictedTime"] is None
            and shape
            and has_coords
            and stop_fraction is not None
            and stop_remaining is not None
            and stop_fraction > fraction
        ):
            remaining_m = max(0.0, stop_remaining * (1.0 - fraction))
            assumed_mps = ctx.estimated_speed_kmh / 3.6
            record["estimateTime"] = round(now_epoch + remaining_m / assumed_mps)
            record["source"] = "estimate"

        all_stops.append(record)
        if not is_passed and entry["arrival_epoch"] >= now_epoch - 120 and len(next_stops) < 8:
            next_stops.append(record)

    detail["stops"] = all_stops
    detail["nextStops"] = next_stops
    if all_stops:
        detail["originStop"] = all_stops[0]
        detail["destinationStop"] = all_stops[-1]
        detail["currentLocationName"] = _describe_trip_location(
            all_stops, vehicle.latitude, vehicle.longitude
        )
    if not detail["currentLocationName"]:
        detail["currentLocationName"] = await _nearest_stop_label(
            repo, vehicle.latitude, vehicle.longitude
        )
    return detail


def _describe_trip_location(
    stops: list[dict[str, Any]], lat: float, lon: float
) -> str | None:
    nearest: dict[str, Any] | None = None
    nearest_dist = float("inf")
    for stop in stops:
        slat, slon = stop.get("latitude"), stop.get("longitude")
        if slat is None or slon is None:
            continue
        dist = _haversine_m(lat, lon, float(slat), float(slon))
        if dist < nearest_dist:
            nearest_dist = dist
            nearest = stop

    if nearest and nearest_dist <= 350 and nearest.get("name"):
        return f"At {nearest['name']}"
    if nearest and nearest_dist <= 1500 and nearest.get("name"):
        return f"Near {nearest['name']}"

    last_passed = next((s for s in reversed(stops) if s.get("passed")), None)
    first_ahead = next((s for s in stops if not s.get("passed")), None)
    if last_passed and first_ahead and last_passed.get("name") and first_ahead.get("name"):
        return f"Between {last_passed['name']} & {first_ahead['name']}"
    if first_ahead and first_ahead.get("name"):
        return f"Approaching {first_ahead['name']}"
    if nearest and nearest.get("name"):
        return f"Near {nearest['name']}"
    return None


async def _nearest_stop_label(repo: TransitRepository, lat: float, lon: float) -> str | None:
    stops = await repo.stops_list()
    nearest_name: str | None = None
    nearest_dist = 5000.0
    for stop in stops:
        dist = _haversine_m(lat, lon, float(stop["lat"]), float(stop["lon"]))
        if dist < nearest_dist:
            nearest_dist = dist
            nearest_name = stop["name"]
    if not nearest_name:
        return None
    return f"At {nearest_name}" if nearest_dist <= 350 else f"Near {nearest_name}"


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
            "serviceType": service_badge_label(
                row.get("route_desc"),
                row.get("route_long"),
                row.get("headsign"),
                row.get("short_name"),
            ),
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
    ctx: LiveContext, from_id: str, to_id: str, limit: int = 60
) -> dict[str, Any]:
    """Trip options between two stops: live, upcoming today, tomorrow, and recent departed.

    Queries all corridor trips (not just the first 40 morning rows) and anchors
    each trip to yesterday (overnight), today, and tomorrow so riders always see
    buses on the road now, next departures today, tomorrow's first buses, and
    the most recent departed services.
    """
    repo = ctx.repo
    today = service_day()
    yesterday = today - timedelta(days=1)
    tomorrow = today + timedelta(days=1)
    from_stop = await repo.get_stop(from_id)
    to_stop = await repo.get_stop(to_id)
    from_ids = await repo.nearby_stop_ids(from_id, radius_m=650.0)
    to_ids = await repo.nearby_stop_ids(to_id, radius_m=650.0)
    rows = await repo.journey_trips(from_ids, to_ids, limit=1000)

    if ctx.snapshot:
        update_by_trip = ctx.snapshot.trip_updates
        vehicles_by_trip = {v.trip_id: v for v in ctx.snapshot.vehicles if v.trip_id}
    else:
        update_by_trip, vehicles_by_trip = {}, {}

    now_epoch = time.time()
    live_items: list[dict[str, Any]] = []
    upcoming_today: list[dict[str, Any]] = []
    upcoming_tomorrow: list[dict[str, Any]] = []
    departed_recent: list[dict[str, Any]] = []
    seen_live_trips: set[str] = set()

    # Precompute segment distance between from_stop and to_stop.
    # Avoid sequential DB shape fetches across dozens of routes; only use shapes
    # already warm in memory and otherwise use road-factored haversine distance.
    fallback_dist_m = 0.0
    if from_stop and to_stop:
        fallback_dist_m = max(
            500.0,
            _haversine_m(
                from_stop["lat"], from_stop["lon"], to_stop["lat"], to_stop["lon"]
            )
            * 1.25,
        )
    segment_dist_cache: dict[str | None, float] = {}

    def segment_distance_m(shape_id: str | None) -> float:
        if shape_id in segment_dist_cache:
            return segment_dist_cache[shape_id]
        dist_m = fallback_dist_m
        if shape_id and from_stop and to_stop and shape_id in repo._shape_cache:
            shape = repo._shape_cache[shape_id]
            if shape and len(shape) >= 2:
                total_len = polyline_length_m(shape)
                f_from, _ = project_onto_polyline(shape, from_stop["lat"], from_stop["lon"])
                f_to, _ = project_onto_polyline(shape, to_stop["lat"], to_stop["lon"])
                if f_to > f_from and total_len > 0:
                    dist_m = max(500.0, total_len * (f_to - f_from))
        segment_dist_cache[shape_id] = dist_m
        return dist_m

    fare_cache: dict[tuple[str, str | None], dict[str, Any] | None] = {}

    def build_option(
        row: dict[str, Any],
        dep_epoch: float,
        arr_epoch: float,
        status: str,
        service_day_label: str,
        vehicle: Any | None,
        fare: dict[str, Any] | None,
    ) -> dict[str, Any]:
        trip_id = row["trip_id"]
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
        vehicle_payload_item = None
        if vehicle is not None:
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
        return {
            "tripId": trip_id,
            "routeId": row["route_id"],
            "routeShortName": row["route_short"],
            "routeLongName": row["route_long"],
            "headsign": row["headsign"] or row["short_name"],
            "serviceNumber": row["short_name"],
            "depTime": round(dep_epoch),
            "arrTime": round(arr_epoch),
            "status": status,
            "serviceDay": service_day_label,
            "etaAtDest": eta,
            "delaySeconds": delay,
            "vehicle": vehicle_payload_item,
            "fare": fare,
        }

    for row in rows:
        trip_id = row["trip_id"]
        service_id = row.get("service_id") or ""
        dep_sec = int(row["dep_seconds"])
        arr_sec = int(row["arr_seconds"])
        shape_id = row.get("shape_id")
        fare_key = (row["route_id"], shape_id)
        if fare_key not in fare_cache:
            seg_m = segment_distance_m(shape_id)
            fare_cache[fare_key] = calculate_fare(
                distance_m=seg_m,
                route_desc=row.get("route_desc"),
                route_long_name=row.get("route_long"),
                from_name=from_stop["name"] if from_stop else None,
                to_name=to_stop["name"] if to_stop else None,
                headsign=row.get("headsign"),
                short_name=row.get("short_name"),
            )
        row_fare = fare_cache[fare_key]

        # 1) Live vehicle currently operating this trip (today or overnight from yesterday)
        vehicle = vehicles_by_trip.get(trip_id)
        is_live_today = False
        if vehicle is not None and trip_id not in seen_live_trips:
            anchor_day = today
            if vehicle.start_date == yesterday.strftime("%Y%m%d"):
                anchor_day = yesterday
            dep_epoch = seconds_to_epoch_for_day(dep_sec, anchor_day)
            arr_epoch = seconds_to_epoch_for_day(arr_sec, anchor_day)
            live_items.append(
                build_option(row, dep_epoch, arr_epoch, "live", "today", vehicle, row_fare)
            )
            seen_live_trips.add(trip_id)
            is_live_today = True

        if not is_live_today:
            # 2) Overnight service started yesterday that departs/arrives today (>= 24:00)
            if dep_sec >= 86400 and (
                not service_id or repo.service_runs_on(service_id, yesterday)
            ):
                dep_y = seconds_to_epoch_for_day(dep_sec, yesterday)
                arr_y = seconds_to_epoch_for_day(arr_sec, yesterday)
                if dep_y >= now_epoch - 180:
                    upcoming_today.append(
                        build_option(row, dep_y, arr_y, "scheduled", "today", None, row_fare)
                    )

            # 3) Today's scheduled or departed trips
            if not service_id or repo.service_runs_on(service_id, today):
                dep_t = seconds_to_epoch_for_day(dep_sec, today)
                arr_t = seconds_to_epoch_for_day(arr_sec, today)
                if dep_t >= now_epoch - 180:
                    upcoming_today.append(
                        build_option(row, dep_t, arr_t, "scheduled", "today", None, row_fare)
                    )
                else:
                    departed_recent.append(
                        build_option(row, dep_t, arr_t, "completed", "today", None, row_fare)
                    )

        # 4) Tomorrow's upcoming schedule (early morning & full next-day departures)
        if not service_id or repo.service_runs_on(service_id, tomorrow):
            dep_tm = seconds_to_epoch_for_day(dep_sec, tomorrow)
            arr_tm = seconds_to_epoch_for_day(arr_sec, tomorrow)
            if dep_tm <= now_epoch + 72 * 3600:
                upcoming_tomorrow.append(
                    build_option(row, dep_tm, arr_tm, "scheduled", "tomorrow", None, row_fare)
                )

    live_items.sort(key=lambda o: o["etaAtDest"] or o["arrTime"] or o["depTime"])
    upcoming_today.sort(key=lambda o: o["depTime"])
    upcoming_tomorrow.sort(key=lambda o: o["depTime"])
    departed_recent.sort(key=lambda o: o["depTime"], reverse=True)

    # Assemble balanced results so live, upcoming today, tomorrow, and recent
    # departed each stay represented even on busy corridors with 60+ live buses.
    selected_tomorrow = upcoming_tomorrow[:10]
    selected_departed = departed_recent[:6]
    remaining_for_live_and_today = max(10, limit - len(selected_tomorrow) - len(selected_departed))
    selected_today = upcoming_today[: max(8, remaining_for_live_and_today // 2)]
    live_cap = max(10, remaining_for_live_and_today - len(selected_today))
    selected_live = live_items[:live_cap]

    options = (selected_live + selected_today + selected_tomorrow + selected_departed)[:limit]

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
