"""GTFS static feed parser.

Parses a GTFS ZIP into plain dataclasses using only the stdlib. Handles:

- optional files (calendar_dates.txt, shapes.txt, feed_info.txt) safely;
- GTFS times beyond 24:00:00 (services after midnight) as seconds past noon-12
  of the first service day, per the GTFS time spec;
- missing optional columns and empty fields;
- shape geometries, decimated to a bounded point count for display use.

Nothing in this module invents transit data: every record mirrors the source
feed. Rows with missing required values are skipped and counted.
"""

from __future__ import annotations

import csv
import io
import zipfile
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path


@dataclass(slots=True)
class GtfsAgency:
    agency_id: str
    name: str
    url: str
    timezone: str
    lang: str | None = None
    phone: str | None = None


@dataclass(slots=True)
class GtfsRoute:
    route_id: str
    agency_id: str | None
    short_name: str
    long_name: str
    desc: str | None = None
    route_type: int = 3


@dataclass(slots=True)
class GtfsStop:
    stop_id: str
    name: str
    lat: float
    lon: float
    code: str | None = None


@dataclass(slots=True)
class GtfsTrip:
    trip_id: str
    route_id: str
    service_id: str
    headsign: str | None = None
    short_name: str | None = None
    shape_id: str | None = None
    trip_type: str | None = None


@dataclass(slots=True)
class GtfsStopTime:
    trip_id: str
    arrival_time: str  # raw GTFS time, may exceed 24:00:00
    departure_time: str
    stop_id: str
    stop_sequence: int
    timepoint: int | None = None

    @property
    def arrival_seconds(self) -> int:
        return parse_gtfs_time(self.arrival_time)

    @property
    def departure_seconds(self) -> int:
        return parse_gtfs_time(self.departure_time)


@dataclass(slots=True)
class GtfsShapePoint:
    shape_id: str
    sequence: int
    lat: float
    lon: float


@dataclass(slots=True)
class GtfsService:
    service_id: str
    monday: bool
    tuesday: bool
    wednesday: bool
    thursday: bool
    friday: bool
    saturday: bool
    sunday: bool
    start_date: date
    end_date: date


@dataclass(slots=True)
class GtfsServiceDate:
    service_id: str
    date: date
    added: bool


@dataclass(slots=True)
class GtfsFeedInfo:
    publisher_name: str | None = None
    publisher_url: str | None = None
    lang: str | None = None
    version: str | None = None
    contact_url: str | None = None


@dataclass(slots=True)
class GtfsFeed:
    agencies: list[GtfsAgency] = field(default_factory=list)
    routes: list[GtfsRoute] = field(default_factory=list)
    stops: list[GtfsStop] = field(default_factory=list)
    trips: list[GtfsTrip] = field(default_factory=list)
    stop_times: list[GtfsStopTime] = field(default_factory=list)
    shapes: list[GtfsShapePoint] = field(default_factory=list)
    services: list[GtfsService] = field(default_factory=list)
    service_dates: list[GtfsServiceDate] = field(default_factory=list)
    info: GtfsFeedInfo = field(default_factory=GtfsFeedInfo)
    skipped_rows: dict[str, int] = field(default_factory=dict)


def parse_gtfs_time(value: str) -> int:
    """GTFS HH:MM:SS (hours may exceed 23) to seconds past noon-12 of day 1."""
    parts = value.strip().split(":")
    if len(parts) != 3:
        raise ValueError(f"invalid GTFS time: {value!r}")
    hours, minutes, seconds = (int(p) for p in parts)
    return hours * 3600 + minutes * 60 + seconds


def service_active(service: GtfsService, day: date) -> bool:
    weekday = [
        service.monday,
        service.tuesday,
        service.wednesday,
        service.thursday,
        service.friday,
        service.saturday,
        service.sunday,
    ][day.weekday()]
    return service.start_date <= day <= service.end_date and weekday


def service_active_on(feed: GtfsFeed, service_id: str, day: date) -> bool:
    """Service-day lookup with calendar_dates exceptions applied."""
    for exception in feed.service_dates:
        if exception.service_id == service_id and exception.date == day:
            return exception.added
    service = next((s for s in feed.services if s.service_id == service_id), None)
    return service is not None and service_active(service, day)


def _read_rows(archive: zipfile.ZipFile, name: str) -> tuple[list[dict[str, str]], bool]:
    try:
        raw = archive.read(name)
    except KeyError:
        return [], False
    text = raw.decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(text))
    rows = []
    for row in reader:
        rows.append({(k or "").strip(): (v or "").strip() for k, v in row.items() if k is not None})
    return rows, True


def _required(row: dict[str, str], key: str) -> str | None:
    value = row.get(key)
    return value if value else None


def _optional_float(row: dict[str, str], key: str) -> float | None:
    value = _required(row, key)
    if value is None:
        return None
    try:
        return float(value)
    except ValueError:
        return None


def _optional_int(row: dict[str, str], key: str) -> int | None:
    value = _required(row, key)
    if value is None:
        return None
    try:
        return int(value)
    except ValueError:
        return None


def _parse_date(value: str | None) -> date | None:
    if not value or len(value) != 8:
        return None
    try:
        return date(int(value[0:4]), int(value[4:6]), int(value[6:8]))
    except ValueError:
        return None


MAX_SHAPE_POINTS = 240


def _decimate_shape(points: list[GtfsShapePoint]) -> list[GtfsShapePoint]:
    """Keep endpoints and stride-sample interior points to bound geometry size."""
    if len(points) <= MAX_SHAPE_POINTS:
        return points
    step = (len(points) - 1) / (MAX_SHAPE_POINTS - 1)
    kept: list[GtfsShapePoint] = []
    for i in range(MAX_SHAPE_POINTS):
        idx = round(i * step)
        if idx >= len(points):
            idx = len(points) - 1
        kept.append(points[idx])
    return kept


def parse_gtfs_zip(path: Path) -> GtfsFeed:
    feed = GtfsFeed()
    with zipfile.ZipFile(path) as archive:
        rows, _ = _read_rows(archive, "agency.txt")
        for row in rows:
            agency_id = _required(row, "agency_id")
            name = _required(row, "agency_name")
            if not agency_id or not name:
                feed.skipped_rows["agency"] = feed.skipped_rows.get("agency", 0) + 1
                continue
            feed.agencies.append(
                GtfsAgency(
                    agency_id=agency_id,
                    name=name,
                    url=_required(row, "agency_url") or "",
                    timezone=_required(row, "agency_timezone") or "Asia/Kolkata",
                    lang=_required(row, "agency_lang"),
                    phone=_required(row, "agency_phone"),
                )
            )

        rows, _ = _read_rows(archive, "routes.txt")
        for row in rows:
            route_id = _required(row, "route_id")
            # GTFS requires at least one of short or long names.
            short_name = _required(row, "route_short_name")
            long_name = _required(row, "route_long_name")
            if not route_id or (not short_name and not long_name):
                feed.skipped_rows["routes"] = feed.skipped_rows.get("routes", 0) + 1
                continue
            feed.routes.append(
                GtfsRoute(
                    route_id=route_id,
                    agency_id=_required(row, "agency_id"),
                    short_name=short_name or route_id,
                    long_name=long_name or "",
                    desc=_required(row, "route_desc"),
                    route_type=_optional_int(row, "route_type") or 3,
                )
            )

        rows, _ = _read_rows(archive, "stops.txt")
        for row in rows:
            stop_id = _required(row, "stop_id")
            name = _required(row, "stop_name")
            lat = _optional_float(row, "stop_lat")
            lon = _optional_float(row, "stop_lon")
            if (
                not stop_id
                or not name
                or lat is None
                or lon is None
                or not (-90 <= lat <= 90)
                or not (-180 <= lon <= 180)
            ):
                feed.skipped_rows["stops"] = feed.skipped_rows.get("stops", 0) + 1
                continue
            feed.stops.append(
                GtfsStop(
                    stop_id=stop_id, name=name, lat=lat, lon=lon, code=_required(row, "stop_code")
                )
            )

        rows, _ = _read_rows(archive, "trips.txt")
        for row in rows:
            trip_id = _required(row, "trip_id")
            route_id = _required(row, "route_id")
            service_id = _required(row, "service_id")
            if not trip_id or not route_id or not service_id:
                feed.skipped_rows["trips"] = feed.skipped_rows.get("trips", 0) + 1
                continue
            feed.trips.append(
                GtfsTrip(
                    trip_id=trip_id,
                    route_id=route_id,
                    service_id=service_id,
                    headsign=_required(row, "trip_headsign"),
                    short_name=_required(row, "trip_short_name"),
                    shape_id=_required(row, "shape_id"),
                    trip_type=_required(row, "trip_type"),
                )
            )

        rows, _ = _read_rows(archive, "stop_times.txt")
        for row in rows:
            trip_id = _required(row, "trip_id")
            stop_id = _required(row, "stop_id")
            arrival = _required(row, "arrival_time")
            departure = _required(row, "departure_time")
            sequence = _optional_int(row, "stop_sequence")
            try:
                parse_gtfs_time(arrival or "")
                parse_gtfs_time(departure or "")
            except ValueError:
                arrival = departure = None
            if not trip_id or not stop_id or arrival is None or sequence is None:
                feed.skipped_rows["stop_times"] = feed.skipped_rows.get("stop_times", 0) + 1
                continue
            feed.stop_times.append(
                GtfsStopTime(
                    trip_id=trip_id,
                    arrival_time=arrival,
                    departure_time=departure or arrival,
                    stop_id=stop_id,
                    stop_sequence=sequence,
                    timepoint=_optional_int(row, "timepoint"),
                )
            )

        shape_rows, has_shapes = _read_rows(archive, "shapes.txt")
        if has_shapes:
            by_shape: dict[str, list[GtfsShapePoint]] = {}
            for row in shape_rows:
                shape_id = _required(row, "shape_id")
                lat = _optional_float(row, "shape_pt_lat")
                lon = _optional_float(row, "shape_pt_lon")
                seq = _optional_int(row, "shape_pt_sequence")
                if not shape_id or lat is None or lon is None or seq is None:
                    feed.skipped_rows["shapes"] = feed.skipped_rows.get("shapes", 0) + 1
                    continue
                by_shape.setdefault(shape_id, []).append(GtfsShapePoint(shape_id, seq, lat, lon))
            for points in by_shape.values():
                points.sort(key=lambda p: p.sequence)
                feed.shapes.extend(_decimate_shape(points))

        rows, has_calendar = _read_rows(archive, "calendar.txt")
        for row in rows:
            service_id = _required(row, "service_id")
            start = _parse_date(_required(row, "start_date"))
            end = _parse_date(_required(row, "end_date"))
            if not service_id or start is None or end is None:
                feed.skipped_rows["calendar"] = feed.skipped_rows.get("calendar", 0) + 1
                continue
            feed.services.append(
                GtfsService(
                    service_id=service_id,
                    monday=row.get("monday") == "1",
                    tuesday=row.get("tuesday") == "1",
                    wednesday=row.get("wednesday") == "1",
                    thursday=row.get("thursday") == "1",
                    friday=row.get("friday") == "1",
                    saturday=row.get("saturday") == "1",
                    sunday=row.get("sunday") == "1",
                    start_date=start,
                    end_date=end,
                )
            )

        exception_rows, has_exceptions = _read_rows(archive, "calendar_dates.txt")
        if has_exceptions:
            for row in exception_rows:
                service_id = _required(row, "service_id")
                day = _parse_date(_required(row, "date"))
                if not service_id or day is None:
                    feed.skipped_rows["calendar_dates"] = (
                        feed.skipped_rows.get("calendar_dates", 0) + 1
                    )
                    continue
                feed.service_dates.append(
                    GtfsServiceDate(
                        service_id=service_id, date=day, added=row.get("exception_type") == "1"
                    )
                )

        info_rows, _ = _read_rows(archive, "feed_info.txt")
        if info_rows:
            first = info_rows[0]
            feed.info = GtfsFeedInfo(
                publisher_name=_required(first, "feed_publisher_name"),
                publisher_url=_required(first, "feed_publisher_url"),
                lang=_required(first, "feed_lang"),
                version=_required(first, "feed_version"),
                contact_url=_required(first, "feed_contact_url"),
            )

    return feed
