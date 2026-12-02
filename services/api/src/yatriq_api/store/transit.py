"""Transit repository — one code path over SQLite (dev) and PostgreSQL (prod).

Loads a parsed GTFS feed, exposes route/stop/trip queries used by the API, and
performs the vehicle↔trip matching, ETA and route-progress calculations that the
mobile client consumes. All results mirror source data; estimates are labelled
by the API layer, never here.
"""

from __future__ import annotations

import json
import logging
import math
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

from sqlalchemy import MetaData, delete, func, insert, or_, select, text
from sqlalchemy.ext.asyncio import create_async_engine

from yatriq_api.core.config import asyncpg_connect_args, normalize_database_url
from yatriq_api.feeds.gtfs import GtfsFeed, iter_shape_rows, iter_stop_time_batches
from yatriq_api.store.schema import feed_meta, routes, shapes, stop_times, stops, trips

logger = logging.getLogger(__name__)

EARTH_RADIUS_M = 6_371_000.0
TZ_IDENTIFIER = "Asia/Kolkata"
SHAPE_INSERT_BATCH = 500


async def try_connect(database_url: str, label: str) -> tuple[Any, str] | None:
    """Create an engine only if the database answers a trivial query."""
    engine = None
    try:
        clean_url = normalize_database_url(database_url)
        connect_args = asyncpg_connect_args(clean_url, 5.0)
        engine = create_async_engine(clean_url, pool_pre_ping=True, connect_args=connect_args)
        async with engine.connect() as connection:
            await connection.execute(text("SELECT 1"))
        logger.info("Transit store connected via %s", label)
        return engine, label
    except Exception as exc:  # noqa: BLE001 - fallback is the intended path
        logger.warning("%s unavailable (%s)", label, exc.__class__.__name__)
        if engine is not None:
            await engine.dispose()
        return None


@dataclass(slots=True)
class ArrivalRow:
    trip_id: str
    route_id: str
    headsign: str | None
    service_number: str | None
    stop_sequence: int
    scheduled: float  # epoch seconds (Asia/Kolkata anchoring)
    predicted: float | None  # epoch seconds from GTFS-RT trip update
    delay_seconds: int | None
    vehicle_id: str | None
    estimate: float | None  # epoch seconds, position-based estimate (labelled)


@dataclass(slots=True)
class VehicleDetail:
    vehicle: dict[str, Any]
    trip: dict[str, Any] | None
    route: dict[str, Any] | None
    next_stops: list[dict[str, Any]]
    progress: float | None
    shape: list[list[float]] | None


class TransitRepository:
    """Reads/writes transit data on whichever engine was negotiated."""

    def __init__(self, engine: Any, dialect: str) -> None:
        self.engine = engine
        self.dialect = dialect
        self.metadata = MetaData()
        self._trip_route: dict[str, str] | None = None
        self._trip_service: dict[str, str] | None = None
        self._trip_shape: dict[str, str | None] | None = None
        self._trip_info_cache: dict[str, dict[str, Any]] | None = None
        self._route_info_cache: dict[str, dict[str, Any]] | None = None
        self._shape_cache: dict[str, list[list[float]]] = {}
        self._stops_cache: list[dict[str, Any]] | None = None
        self._services: list[dict[str, Any]] = []
        self._service_dates: list[dict[str, Any]] = []

    # ------------------------------------------------------------------ #
    # Loading
    # ------------------------------------------------------------------ #

    async def create_tables(self) -> None:
        from yatriq_api.store.schema import metadata as schema

        async with self.engine.begin() as connection:
            await connection.run_sync(schema.create_all)

    async def load_feed(
        self,
        zip_path: Path,
        feed: GtfsFeed,
        source: str,
        licence: str,
        services_payload: dict[str, Any] | None = None,
    ) -> dict[str, int]:
        """Replace all transit tables with the parsed feed. Returns counts.

        ``feed`` carries the small header files; stop_times and shapes are
        streamed from the ZIP in bounded batches so peak memory stays far
        below what a full in-memory feed would need (512 MB-tier hosts).
        """
        skipped = dict(feed.skipped_rows or {})
        sentinel = object()
        async with self.engine.begin() as connection:
            for table in (stop_times, shapes, trips, stops, routes, feed_meta):
                await connection.execute(delete(table))

            await self._insert_chunked(
                connection,
                routes,
                [
                    {
                        "route_id": r.route_id,
                        "short_name": r.short_name,
                        "long_name": r.long_name,
                        "route_desc": r.desc,
                        "route_type": r.route_type,
                    }
                    for r in feed.routes
                ],
            )
            await self._insert_chunked(
                connection,
                stops,
                [
                    {
                        "stop_id": s.stop_id,
                        "name": s.name,
                        "code": s.code,
                        "lat": s.lat,
                        "lon": s.lon,
                    }
                    for s in feed.stops
                ],
            )
            await self._insert_chunked(
                connection,
                trips,
                [
                    {
                        "trip_id": t.trip_id,
                        "route_id": t.route_id,
                        "service_id": t.service_id,
                        "headsign": t.headsign,
                        "short_name": t.short_name,
                        "shape_id": t.shape_id,
                    }
                    for t in feed.trips
                ],
            )

            # stop_times: streamed in bounded batches, never fully in memory
            stop_times_count = 0
            batch_iter = iter_stop_time_batches(zip_path)
            while (item := next(batch_iter, sentinel)) is not sentinel:
                batch, skipped_total = item
                await connection.execute(
                    insert(stop_times),
                    [
                        {
                            "trip_id": st.trip_id,
                            "stop_sequence": st.stop_sequence,
                            "stop_id": st.stop_id,
                            "arrival_raw": st.arrival_time,
                            "arrival_seconds": st.arrival_seconds,
                            "departure_seconds": st.departure_seconds,
                        }
                        for st in batch
                    ],
                )
                stop_times_count += len(batch)
                skipped["stop_times"] = skipped_total

            # shapes: decimated geometry per shape_id, inserted in chunks
            trip_shape_route = {t.shape_id: t.route_id for t in feed.trips if t.shape_id}
            shapes_count = 0
            shape_rows: list[dict[str, Any]] = []
            shape_iter = iter_shape_rows(zip_path)
            while (item := next(shape_iter, sentinel)) is not sentinel:
                shape_id, points, skipped_total = item
                coords = [[p.lat, p.lon] for p in points]
                shape_rows.append(
                    {
                        "shape_id": shape_id,
                        "route_id": trip_shape_route.get(shape_id, ""),
                        "points": json.dumps(coords, separators=(",", ":")),
                        "point_count": len(coords),
                        "length_m": _polyline_length(coords),
                    }
                )
                skipped["shapes"] = skipped_total
                if len(shape_rows) >= SHAPE_INSERT_BATCH:
                    await connection.execute(insert(shapes), shape_rows)
                    shapes_count += len(shape_rows)
                    shape_rows = []
            if shape_rows:
                await connection.execute(insert(shapes), shape_rows)
                shapes_count += len(shape_rows)

            meta_values = {
                "feed_version": feed.info.version or "",
                "feed_publisher": feed.info.publisher_name or "",
                "source": source,
                "licence": licence,
                "loaded_at": datetime.now(UTC).isoformat(),
                "routes_count": str(len(feed.routes)),
                "trips_count": str(len(feed.trips)),
                "stops_count": str(len(feed.stops)),
                "stop_times_count": str(stop_times_count),
                "shapes_count": str(shapes_count),
                "skipped_rows": json.dumps(skipped),
                "services_json": json.dumps(services_payload or {}),
            }
            await connection.execute(
                insert(feed_meta), [{"key": k, "value": v} for k, v in meta_values.items()]
            )

        self._trip_route = None
        self._trip_info_cache = None
        self._shape_cache.clear()
        self._stops_cache = None
        return {
            "routes": len(feed.routes),
            "stops": len(feed.stops),
            "trips": len(feed.trips),
            "stop_times": stop_times_count,
            "shapes": shapes_count,
        }

    async def _insert_chunked(
        self,
        connection: Any,
        table: Any,
        rows: list[dict[str, Any]],
        size: int = 10_000,
    ) -> None:
        """Insert rows in bounded chunks to keep transient memory low."""
        for start in range(0, len(rows), size):
            await connection.execute(insert(table), rows[start : start + size])

    async def get_meta(self) -> dict[str, str]:
        async with self.engine.connect() as connection:
            rows = await connection.execute(select(feed_meta.c.key, feed_meta.c.value))
            return dict(rows.all())

    async def set_meta(self, key: str, value: str) -> None:
        # Upsert via delete+insert for cross-dialect compatibility.
        async with self.engine.begin() as connection:
            await connection.execute(delete(feed_meta).where(feed_meta.c.key == key))
            await connection.execute(insert(feed_meta).values(key=key, value=value))

    async def warm_caches(self) -> None:
        """Load small in-memory indexes used by hot request paths."""
        async with self.engine.connect() as connection:
            trip_rows = await connection.execute(
                select(
                    trips.c.trip_id,
                    trips.c.route_id,
                    trips.c.service_id,
                    trips.c.headsign,
                    trips.c.short_name,
                    trips.c.shape_id,
                )
            )
            self._trip_route = {}
            self._trip_service = {}
            self._trip_shape = {}
            self._trip_info_cache = {}
            for row in trip_rows:
                item = dict(row._mapping)
                trip_id = item["trip_id"]
                self._trip_route[trip_id] = item["route_id"]
                self._trip_service[trip_id] = item["service_id"]
                self._trip_shape[trip_id] = item["shape_id"]
                self._trip_info_cache[trip_id] = item
            route_rows = await connection.execute(
                select(
                    routes.c.route_id,
                    routes.c.short_name,
                    routes.c.long_name,
                    routes.c.route_desc,
                )
            )
            self._route_info_cache = {
                row._mapping["route_id"]: dict(row._mapping) for row in route_rows
            }
        self._stops_cache = None

    def set_services(
        self, services: list[dict[str, Any]], service_dates: list[dict[str, Any]]
    ) -> None:
        self._services = services
        self._service_dates = service_dates

    async def trip_ids(self) -> set[str]:
        if self._trip_route is None:
            await self.warm_caches()
        assert self._trip_route is not None
        return set(self._trip_route.keys())

    # ------------------------------------------------------------------ #
    # Queries
    # ------------------------------------------------------------------ #

    async def list_routes(
        self, search: str | None = None, limit: int = 50, offset: int = 0
    ) -> list[dict[str, Any]]:
        query = select(routes)
        if search:
            pattern = f"%{search.lower()}%"
            query = query.where(
                (func.lower(routes.c.short_name).like(pattern))
                | (func.lower(routes.c.long_name).like(pattern))
            )
        query = query.order_by(routes.c.short_name).limit(limit).offset(offset)
        async with self.engine.connect() as connection:
            rows = await connection.execute(query)
            return [dict(r._mapping) for r in rows]

    async def get_route(self, route_id: str) -> dict[str, Any] | None:
        async with self.engine.connect() as connection:
            row = await connection.execute(select(routes).where(routes.c.route_id == route_id))
            mapping = row.first()
            return dict(mapping._mapping) if mapping else None

    async def nearby_stop_ids(self, stop_id: str, radius_m: float = 650.0) -> list[str]:
        """Return stop_id plus co-located sibling stop IDs within radius_m."""
        origin = await self.get_stop(stop_id)
        if origin is None:
            return [stop_id]
        stops_list = await self.stops_list()
        matches = [
            s["stop_id"]
            for s in stops_list
            if haversine_m(origin["lat"], origin["lon"], s["lat"], s["lon"]) <= radius_m
        ]
        return matches if stop_id in matches else [stop_id, *matches]

    async def journey_trips(
        self,
        from_stop: str | list[str],
        to_stop: str | list[str],
        limit: int = 1000,
    ) -> list[dict[str, Any]]:
        """Trips serving both stops in order, with times at each end.

        Joins the two stop_times rows per trip; departure at the origin and
        arrival at the destination, plus the route identity.
        """
        a = stop_times.alias("a")
        b = stop_times.alias("b")
        from_ids = [from_stop] if isinstance(from_stop, str) else list(from_stop)
        to_ids = [to_stop] if isinstance(to_stop, str) else list(to_stop)
        from_cond = a.c.stop_id == from_ids[0] if len(from_ids) == 1 else a.c.stop_id.in_(from_ids)
        to_cond = b.c.stop_id == to_ids[0] if len(to_ids) == 1 else b.c.stop_id.in_(to_ids)
        async with self.engine.connect() as connection:
            query = (
                select(
                    a.c.trip_id,
                    a.c.stop_sequence.label("from_seq"),
                    a.c.departure_seconds.label("dep_seconds"),
                    b.c.stop_sequence.label("to_seq"),
                    b.c.arrival_seconds.label("arr_seconds"),
                    trips.c.route_id,
                    trips.c.service_id,
                    trips.c.headsign,
                    trips.c.short_name,
                    trips.c.shape_id,
                    routes.c.short_name.label("route_short"),
                    routes.c.long_name.label("route_long"),
                    routes.c.route_desc.label("route_desc"),
                )
                .select_from(
                    a.join(
                        b,
                        (b.c.trip_id == a.c.trip_id) & (b.c.stop_sequence > a.c.stop_sequence),
                    )
                    .join(trips, trips.c.trip_id == a.c.trip_id)
                    .join(routes, routes.c.route_id == trips.c.route_id)
                )
                .where(from_cond, to_cond)
                .order_by(a.c.departure_seconds)
                .limit(limit)
            )
            rows = await connection.execute(query)
            seen_trips: set[str] = set()
            deduped: list[dict[str, Any]] = []
            for r in rows:
                item = dict(r._mapping)
                tid = item["trip_id"]
                if tid in seen_trips:
                    continue
                seen_trips.add(tid)
                deduped.append(item)
            return deduped

    async def route_stops(self, route_id: str, limit: int = 100) -> list[dict[str, Any]]:
        """Ordered stops of the route's most complete trip (its longest run)."""
        async with self.engine.connect() as connection:
            trip_row = await connection.execute(
                text(
                    """
                    SELECT t.trip_id, COUNT(*) AS n
                    FROM trips t JOIN stop_times s ON s.trip_id = t.trip_id
                    WHERE t.route_id = :route_id
                    GROUP BY t.trip_id ORDER BY n DESC LIMIT 1
                    """
                ),
                {"route_id": route_id},
            )
            trip = trip_row.first()
            if trip is None:
                return []
            stops_rows = await connection.execute(
                text(
                    """
                    SELECT s.stop_sequence, st.stop_id, st.name, st.lat, st.lon, s.arrival_raw
                    FROM stop_times s JOIN stops st ON st.stop_id = s.stop_id
                    WHERE s.trip_id = :trip_id
                    ORDER BY s.stop_sequence
                    LIMIT :limit
                    """
                ),
                {"trip_id": trip[0], "limit": limit},
            )
            return [dict(r._mapping) for r in stops_rows]

    async def route_shape(self, route_id: str) -> list[list[float]] | None:
        async with self.engine.connect() as connection:
            row = await connection.execute(
                select(shapes.c.points)
                .where(shapes.c.route_id == route_id)
                .order_by(shapes.c.point_count.desc())
                .limit(1)
            )
            value = row.scalar()
            return json.loads(value) if value else None

    async def route_length_m(self, route_id: str) -> float:
        async with self.engine.connect() as connection:
            row = await connection.execute(
                select(shapes.c.length_m)
                .where(shapes.c.route_id == route_id)
                .order_by(shapes.c.point_count.desc())
                .limit(1)
            )
            value = row.scalar()
            return float(value) if value else 0.0

    async def trip_info(self, trip_id: str) -> dict[str, Any] | None:
        if self._trip_info_cache is None:
            await self.warm_caches()
        assert self._trip_info_cache is not None
        return self._trip_info_cache.get(trip_id)

    async def route_info(self, route_id: str | None) -> dict[str, Any] | None:
        if not route_id:
            return None
        if self._route_info_cache is None:
            await self.warm_caches()
        assert self._route_info_cache is not None
        return self._route_info_cache.get(route_id)

    async def trip_shape(self, shape_id: str | None) -> list[list[float]] | None:
        if not shape_id:
            return None
        if shape_id in self._shape_cache:
            return self._shape_cache[shape_id]
        async with self.engine.connect() as connection:
            row = await connection.execute(
                select(shapes.c.points).where(shapes.c.shape_id == shape_id)
            )
            value = row.scalar()
            if not value:
                return None
            points = json.loads(value)
            if len(self._shape_cache) < 500:
                self._shape_cache[shape_id] = points
            return points

    async def stops_list(self) -> list[dict[str, Any]]:
        if self._stops_cache is None:
            async with self.engine.connect() as connection:
                rows = await connection.execute(select(stops))
                self._stops_cache = [dict(r._mapping) for r in rows]
        return self._stops_cache

    async def get_stop(self, stop_id: str) -> dict[str, Any] | None:
        stops_list = await self.stops_list()
        for stop in stops_list:
            if stop["stop_id"] == stop_id:
                return stop
        return None

    async def nearby_stops(self, lat: float, lon: float, limit: int = 6) -> list[dict[str, Any]]:
        stops_list = await self.stops_list()
        ranked = sorted(
            stops_list,
            key=lambda s: haversine_m(lat, lon, s["lat"], s["lon"]),
        )[:limit]
        return [
            {
                **stop,
                "distance_m": round(haversine_m(lat, lon, stop["lat"], stop["lon"])),
                "category": classify_stop_name(stop["name"]),
            }
            for stop in ranked
        ]

    async def search(self, term: str, limit: int = 25) -> dict[str, list[dict[str, Any]]]:
        q_norm = " ".join(term.lower().strip().split())
        if not q_norm:
            return {"routes": [], "stops": []}

        patterns = _expand_search_terms(q_norm)
        route_clauses = [
            (func.lower(routes.c.short_name).like(f"%{p}%"))
            | (func.lower(routes.c.long_name).like(f"%{p}%"))
            for p in patterns
        ]

        # Also support multi-word queries where words are separated by hyphens/etc.
        raw_tokens = [t for t in q_norm.split(" ") if len(t) >= 2]
        city_tokens = [t for t in raw_tokens if t not in _SEARCH_NOISE_WORDS]
        hub_intent = any(w in q_norm for w in _HUB_INTENT_WORDS)
        if len(raw_tokens) > 1:
            token_route_clause = func.lower(routes.c.long_name).like(f"%{raw_tokens[0]}%")
            for tok in raw_tokens[1:]:
                token_route_clause = token_route_clause & func.lower(
                    routes.c.long_name
                ).like(f"%{tok}%")
            route_clauses.append(token_route_clause)

        candidate_limit = max(limit * 4, 80)
        async with self.engine.connect() as connection:
            route_rows = await connection.execute(
                select(routes)
                .where(or_(*route_clauses))
                .order_by(routes.c.short_name)
                .limit(candidate_limit)
            )
            raw_routes = [dict(r._mapping) for r in route_rows]

        # Match stops against the full cached catalog in Python so broad aliases
        # (like bus-stand synonyms) never crowd out real hubs via arbitrary SQL LIMIT.
        all_stops = await self.stops_list()
        matched_stops: list[dict[str, Any]] = []
        for s in all_stops:
            name_low = str(s.get("name") or "").lower()
            code_low = str(s.get("code") or "").lower()
            if _stop_matches(
                name_low, code_low, q_norm, patterns, raw_tokens, city_tokens, hub_intent
            ):
                matched_stops.append(s)

        ranked_routes = sorted(
            raw_routes, key=lambda r: _route_rank_key(r, q_norm, patterns)
        )[:limit]
        ranked_stops = []
        for s in sorted(
            matched_stops,
            key=lambda s: _stop_rank_key(s, q_norm, patterns, city_tokens, hub_intent),
        )[:limit]:
            ranked_stops.append({**s, "category": classify_stop_name(s["name"])})

        return {"routes": ranked_routes, "stops": ranked_stops}

    async def stop_times_for_trip(self, trip_id: str) -> list[dict[str, Any]]:
        """All scheduled stop times of a trip, in sequence order."""
        async with self.engine.connect() as connection:
            rows = await connection.execute(
                text(
                    """
                    SELECT s.trip_id, s.stop_sequence, s.stop_id, s.arrival_raw,
                           s.arrival_seconds, s.departure_seconds
                    FROM stop_times s WHERE s.trip_id = :trip_id
                    ORDER BY s.stop_sequence
                    """
                ),
                {"trip_id": trip_id},
            )
            return [dict(r._mapping) for r in rows]

    async def stop_times_for_stop(self, stop_id: str, day: date) -> list[dict[str, Any]]:
        """Upcoming scheduled stop times for a stop on the given service day,
        including trip + route identity."""
        async with self.engine.connect() as connection:
            rows = await connection.execute(
                text(
                    """
                    SELECT s.trip_id, s.stop_sequence, s.arrival_raw, s.arrival_seconds,
                           s.departure_seconds, t.route_id, t.headsign, t.short_name,
                           t.service_id, t.shape_id, r.route_desc, r.long_name AS route_long
                    FROM stop_times s
                    JOIN trips t ON t.trip_id = s.trip_id
                    LEFT JOIN routes r ON r.route_id = t.route_id
                    WHERE s.stop_id = :stop_id
                    ORDER BY s.arrival_seconds
                    """
                ),
                {"stop_id": stop_id},
            )
            results = []
            for row in rows:
                record = dict(row._mapping)
                service_id = record["service_id"]
                if self._services:
                    if not self._service_runs(service_id, day):
                        continue
                results.append(record)
            return results

    def service_runs_on(self, service_id: str, day: date) -> bool:
        """Return whether ``service_id`` operates on ``day`` when calendar data is loaded."""
        if not self._services:
            return True
        return self._service_runs(service_id, day)

    def _service_runs(self, service_id: str, day: date) -> bool:
        exception = next(
            (e for e in self._service_dates if e["service_id"] == service_id and e["date"] == day),
            None,
        )
        if exception:
            return exception["added"]
        service = next(
            (
                {
                    "start_date": datetime.strptime(s["start_date"], "%Y%m%d").date(),
                    "end_date": datetime.strptime(s["end_date"], "%Y%m%d").date(),
                    "days": [
                        s[d] == 1
                        for d in (
                            "monday",
                            "tuesday",
                            "wednesday",
                            "thursday",
                            "friday",
                            "saturday",
                            "sunday",
                        )
                    ],
                }
                for s in self._services
                if s["service_id"] == service_id
            ),
            None,
        )
        if service is None:
            return False
        weekday = service["days"][day.weekday()]
        return service["start_date"] <= day <= service["end_date"] and weekday

    async def services_from_feed(self, feed: GtfsFeed) -> list[dict[str, Any]]:
        return [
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
        ]

    async def route_of_trip(self, trip_id: str) -> str | None:
        if self._trip_route is None:
            await self.warm_caches()
        assert self._trip_route is not None
        return self._trip_route.get(trip_id)


# ---------------------------------------------------------------------- #
# Shared helpers
# ---------------------------------------------------------------------- #


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    to_rad = math.radians
    d_lat = to_rad(lat2 - lat1)
    d_lon = to_rad(lon2 - lon1)
    a = (
        math.sin(d_lat / 2) ** 2
        + math.cos(to_rad(lat1)) * math.cos(to_rad(lat2)) * math.sin(d_lon / 2) ** 2
    )
    return 2 * EARTH_RADIUS_M * math.asin(math.sqrt(a))


def polyline_length(points: list[list[float]]) -> float:
    return _polyline_length(points)


def _polyline_length(points: list[list[float]]) -> float:
    total = 0.0
    for a, b in zip(points, points[1:], strict=False):
        total += haversine_m(a[0], a[1], b[0], b[1])
    return round(total)


def project_onto_polyline(points: list[list[float]], lat: float, lon: float) -> tuple[float, float]:
    """Fraction + distance-remaining of a position along a polyline.

    Returns (fraction_along, metres_remaining_to_end) using nearest segment
    midpoint projection, which is accurate enough for progress display.
    """
    if not points:
        return 0.0, 0.0
    if len(points) == 1:
        return 0.0, 0.0
    best_index = 0
    best_distance = float("inf")
    for i, (lat_p, lon_p) in enumerate(points):
        d = haversine_m(lat, lon, lat_p, lon_p)
        if d < best_distance:
            best_distance = d
            best_index = i
    fraction = best_index / (len(points) - 1)
    remaining = _polyline_length(points[best_index:])
    return fraction, remaining


def seconds_to_epoch_for_day(seconds: int, day: date) -> float:
    """GTFS time (seconds from noon-12h of the service day) to a UTC epoch.

    Handles times beyond 24:00:00 by rolling into following days, anchored to
    the Asia/Kolkata service-day calendar."""
    from zoneinfo import ZoneInfo

    tz = ZoneInfo(TZ_IDENTIFIER)
    noon = datetime(day.year, day.month, day.day, 12, 0, 0, tzinfo=tz)
    return (noon + timedelta(seconds=seconds - 12 * 3600)).timestamp()


_SEARCH_ALIASES: dict[str, tuple[str, ...]] = {
    "tirupati": ("tirupathi",),
    "tirupathi": ("tirupati",),
    "vizag": ("visakhapatnam", "vsp"),
    "visakhapatnam": ("vsp",),
    "vijayawada": ("vja", "pnbs", "autonagar bus station"),
    "pandit nehru": ("pnbs", "vijayawada"),
    "pandit": ("pnbs",),
    "nehru bus": ("pnbs",),
    "pnbs": ("pnbs", "vijayawada"),
    "vja": ("vijayawada", "pnbs"),
    "rajahmundry": ("rajamahendravaram", "rjy"),
    "rajamahendravaram": ("rajahmundry", "rjy"),
    "bangalore": ("bng", "kempegowda", "majestic"),
    "bengaluru": ("bng", "kempegowda", "majestic"),
    "hyderabad": ("mgbs", "cbs", "bhel"),
    "mahatma gandhi": ("mgbs",),
    "cuddapah": ("kadapa", "kdp"),
    "kadapa": ("kdp",),
    "anantapur": ("ananthapur",),
    "ananthapur": ("anantapur",),
    "guntur": ("gnt", "guntur bs"),
    "eluru": ("elr",),
    "ongole": ("ogl",),
    "kakinada": ("kkd",),
    "nellore": ("nlr",),
    "bus stand": ("busstand", "bustand", "bus station"),
    "busstand": ("bus stand", "bustand", "bus station"),
    "bustand": ("bus stand", "busstand", "bus station"),
    "bus station": ("bus stand", "busstand", "bustand"),
}

_SEARCH_NOISE_WORDS = frozenset({
    "rtc",
    "apsrtc",
    "tsrtc",
    "bus",
    "stand",
    "bustand",
    "busstand",
    "station",
    "bs",
    "stop",
    "depot",
    "complex",
    "terminal",
})

_HUB_INTENT_WORDS = (
    "bus stand",
    "bustand",
    "busstand",
    "bus station",
    "rtc",
    "bs",
    "terminal",
    "depot",
    "pnbs",
    "mgbs",
    "cbs",
    "pandit nehru",
)

_HUB_TOKENS = (
    "bus stand",
    "busstand",
    "bustand",
    "bus station",
    "pnbs",
    "mgbs",
    "cbs",
    "o b s",
    "obs",
    "terminal",
    "hi-tech",
    "hitech",
    "depot",
)


def _expand_search_terms(q_norm: str) -> list[str]:
    terms: list[str] = [q_norm]
    if " " in q_norm:
        collapsed = q_norm.replace(" ", "")
        if collapsed not in terms:
            terms.append(collapsed)
    for key, aliases in _SEARCH_ALIASES.items():
        if q_norm == key or (len(key) >= 4 and key in q_norm):
            for alias in aliases:
                if alias not in terms:
                    terms.append(alias)
    return terms


def _stop_matches(
    name_low: str,
    code_low: str,
    q_norm: str,
    patterns: list[str],
    raw_tokens: list[str],
    city_tokens: list[str],
    hub_intent: bool,
) -> bool:
    if any(p in name_low or p in code_low for p in patterns):
        return True
    if len(raw_tokens) > 1 and all(tok in name_low for tok in raw_tokens):
        return True
    if hub_intent and city_tokens:
        # Handle natural city + hub phrasing like "Guntur RTC Bustand" matching "Guntur Bs"
        city_match = all(
            tok in name_low or any(a in name_low for a in _SEARCH_ALIASES.get(tok, ()))
            for tok in city_tokens
        )
        if city_match:
            return True
    return False


def classify_stop_name(name: str) -> str:
    low = name.lower().strip()
    words = low.replace("-", " ").split()
    if any(tok in low for tok in _HUB_TOKENS) or "bs" in words:
        return "bus_stand"
    if "railway" in low or "rly" in words:
        return "railway"
    if "airport" in low or "rgia" in words:
        return "airport"
    return "stop"


def _stop_rank_key(
    stop: dict[str, Any],
    q_norm: str,
    patterns: list[str],
    city_tokens: list[str] | None = None,
    hub_intent: bool = False,
) -> tuple[int, int, int, int, str]:
    name_low = str(stop.get("name") or "").lower().strip()
    cat = classify_stop_name(name_low)
    exact = 0 if name_low == q_norm else 1
    city_and_hub = (
        0
        if (
            hub_intent
            and cat == "bus_stand"
            and city_tokens
            and any(
                tok in name_low or any(a in name_low for a in _SEARCH_ALIASES.get(tok, ()))
                for tok in city_tokens
            )
        )
        else 1
    )
    is_hub = 0 if cat == "bus_stand" else (1 if cat in ("railway", "airport") else 2)
    starts = 0 if any(name_low.startswith(p) for p in patterns) else 1
    return (exact, city_and_hub, is_hub, starts, name_low)


def _route_rank_key(
    route: dict[str, Any], q_norm: str, patterns: list[str]
) -> tuple[int, int, str]:
    short_low = str(route.get("short_name") or "").lower().strip()
    long_low = str(route.get("long_name") or "").lower().strip()
    exact_short = 0 if short_low == q_norm else (1 if short_low.startswith(q_norm) else 2)
    direct = 0 if (q_norm in short_low or q_norm in long_low) else 1
    if direct == 1 and any(p in long_low for p in patterns):
        direct = 0
    return (exact_short, direct, short_low)
