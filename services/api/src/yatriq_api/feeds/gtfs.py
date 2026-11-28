"""GTFS static feed parser.

Parses a GTFS ZIP into plain dataclasses using only the stdlib. Handles:

- optional files (calendar_dates.txt, shapes.txt, feed_info.txt) safely;
- GTFS times beyond 24:00:00 (services after midnight) as seconds past noon-12
  of the first service day, per the GTFS time spec;
- missing optional columns and empty fields;
- shape geometries, decimated to a bounded point count for display use.

Nothing in this module invents transit data: every record mirrors the source
feed. Rows with missing required values are skipped and counted.

Memory model: rows are streamed lazily out of the ZIP (never decoded whole),
and the two large files get dedicated helpers so callers never need to hold
them fully in memory:

- ``iter_stop_time_batches`` yields stop_times in bounded batches;
- ``iter_shape_rows`` yields finished (decimated) shape geometries, buffering
  raw points compactly in ``array`` objects (~60 MB for a 2.5 M-point feed
  instead of ~1 GB of Python objects).

``parse_gtfs_zip`` keeps the eager all-in-one behaviour for small feeds and
tests; production loading uses ``parse_gtfs_static`` + the two iterators.
"""

from __future__ import annotations

import csv
import io
import zipfile
from array import array
from collections.abc import Iterator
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


# ---------------------------------------------------------------------- #
# Streaming row reader
# ---------------------------------------------------------------------- #


def _rows(archive: zipfile.ZipFile, name: str) -> Iterator[dict[str, str]]:
    """Stream cleaned CSV rows from a ZIP member without materialising the file.

    Yields nothing when the optional file is absent. Rows are decoded and
    dict-cleaned one at a time, so peak memory is independent of file size.
    """
    try:
        raw_stream = archive.open(name)
    except KeyError:
        return
    with raw_stream:
        text_stream = io.TextIOWrapper(raw_stream, encoding="utf-8-sig", newline="")
        reader = csv.DictReader(text_stream)
        for row in reader:
            yield {
                (k or "").strip(): (v or "").strip() for k, v in row.items() if k is not None
            }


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


# ---------------------------------------------------------------------- #
# Per-row builders (shared by eager and streaming paths)
# ---------------------------------------------------------------------- #


def _agency_from_row(row: dict[str, str]) -> GtfsAgency | None:
    agency_id = _required(row, "agency_id")
    name = _required(row, "agency_name")
    if not agency_id or not name:
        return None
    return GtfsAgency(
        agency_id=agency_id,
        name=name,
        url=_required(row, "agency_url") or "",
        timezone=_required(row, "agency_timezone") or "Asia/Kolkata",
        lang=_required(row, "agency_lang"),
        phone=_required(row, "agency_phone"),
    )


def _route_from_row(row: dict[str, str]) -> GtfsRoute | None:
    route_id = _required(row, "route_id")
    # GTFS requires at least one of short or long names.
    short_name = _required(row, "route_short_name")
    long_name = _required(row, "route_long_name")
    if not route_id or (not short_name and not long_name):
        return None
    return GtfsRoute(
        route_id=route_id,
        agency_id=_required(row, "agency_id"),
        short_name=short_name or route_id,
        long_name=long_name or "",
        desc=_required(row, "route_desc"),
        route_type=_optional_int(row, "route_type") or 3,
    )


def _stop_from_row(row: dict[str, str]) -> GtfsStop | None:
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
        return None
    return GtfsStop(
        stop_id=stop_id, name=name, lat=lat, lon=lon, code=_required(row, "stop_code")
    )


def _trip_from_row(row: dict[str, str]) -> GtfsTrip | None:
    trip_id = _required(row, "trip_id")
    route_id = _required(row, "route_id")
    service_id = _required(row, "service_id")
    if not trip_id or not route_id or not service_id:
        return None
    return GtfsTrip(
        trip_id=trip_id,
        route_id=route_id,
        service_id=service_id,
        headsign=_required(row, "trip_headsign"),
        short_name=_required(row, "trip_short_name"),
        shape_id=_required(row, "shape_id"),
        trip_type=_required(row, "trip_type"),
    )


def _stop_time_from_row(row: dict[str, str]) -> GtfsStopTime | None:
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
        return None
    return GtfsStopTime(
        trip_id=trip_id,
        arrival_time=arrival,
        departure_time=departure or arrival,
        stop_id=stop_id,
        stop_sequence=sequence,
        timepoint=_optional_int(row, "timepoint"),
    )


def _shape_point_from_row(row: dict[str, str]) -> GtfsShapePoint | None:
    shape_id = _required(row, "shape_id")
    lat = _optional_float(row, "shape_pt_lat")
    lon = _optional_float(row, "shape_pt_lon")
    seq = _optional_int(row, "shape_pt_sequence")
    if not shape_id or lat is None or lon is None or seq is None:
        return None
    return GtfsShapePoint(shape_id, seq, lat, lon)


def _service_from_row(row: dict[str, str]) -> GtfsService | None:
    service_id = _required(row, "service_id")
    start = _parse_date(_required(row, "start_date"))
    end = _parse_date(_required(row, "end_date"))
    if not service_id or start is None or end is None:
        return None
    return GtfsService(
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


def _service_date_from_row(row: dict[str, str]) -> GtfsServiceDate | None:
    service_id = _required(row, "service_id")
    day = _parse_date(_required(row, "date"))
    if not service_id or day is None:
        return None
    return GtfsServiceDate(
        service_id=service_id, date=day, added=row.get("exception_type") == "1"
    )


# ---------------------------------------------------------------------- #
# Compact shape buffering
# ---------------------------------------------------------------------- #


class _ShapeBuffer:
    """Compact per-shape point store.

    shapes.txt rows are not guaranteed to be grouped by shape_id (the APSRTC
    feed is not), so points are buffered until end-of-file. Raw points live in
    typed ``array`` columns (~20 bytes/point) instead of Python tuples
    (~100+ bytes/point), keeping a 2.5 M-row feed at ~60 MB peak.
    """

    __slots__ = ("points", "skipped")

    def __init__(self) -> None:
        # shape_id -> (sequences, latitudes, longitudes) as parallel arrays
        self.points: dict[str, tuple[array, array, array]] = {}
        self.skipped = 0

    def add_row(self, row: dict[str, str]) -> None:
        point = _shape_point_from_row(row)
        if point is None:
            self.skipped += 1
            return
        entry = self.points.get(point.shape_id)
        if entry is None:
            entry = (array("q"), array("d"), array("d"))
            self.points[point.shape_id] = entry
        entry[0].append(point.sequence)
        entry[1].append(point.lat)
        entry[2].append(point.lon)

    def finalized(self) -> Iterator[tuple[str, list[GtfsShapePoint]]]:
        """Yield each shape's points sequence-ordered and decimated."""
        for shape_id, (seqs, lats, lons) in self.points.items():
            order = sorted(range(len(seqs)), key=seqs.__getitem__)
            ordered = [
                GtfsShapePoint(shape_id, seqs[i], lats[i], lons[i]) for i in order
            ]
            yield shape_id, _decimate_shape(ordered)


# ---------------------------------------------------------------------- #
# Streaming loaders for the large files
# ---------------------------------------------------------------------- #

STOP_TIME_BATCH_SIZE = 20_000


def _stop_time_batches(
    archive: zipfile.ZipFile, batch_size: int
) -> Iterator[tuple[list[GtfsStopTime], int]]:
    """Yield ``(batch, skipped_total)`` for stop_times.txt. skipped_total is
    cumulative, so the last yield carries the file's final skip count."""
    skipped_total = 0
    batch: list[GtfsStopTime] = []
    for row in _rows(archive, "stop_times.txt"):
        stop_time = _stop_time_from_row(row)
        if stop_time is None:
            skipped_total += 1
            continue
        batch.append(stop_time)
        if len(batch) >= batch_size:
            yield batch, skipped_total
            batch = []
    if batch or skipped_total:
        yield batch, skipped_total


def iter_stop_time_batches(
    path: Path, batch_size: int = STOP_TIME_BATCH_SIZE
) -> Iterator[tuple[list[GtfsStopTime], int]]:
    """Stream a feed's stop_times.txt in bounded batches of parsed objects.

    Yields ``(batch, skipped_total_so_far)``. Peak memory is bounded by one
    batch regardless of feed size.
    """
    with zipfile.ZipFile(path) as archive:
        yield from _stop_time_batches(archive, batch_size)


def iter_shape_rows(
    path: Path,
) -> Iterator[tuple[str, list[GtfsShapePoint], int]]:
    """Stream a feed's shapes.txt as finished, decimated geometries.

    Yields ``(shape_id, points, skipped_total)`` where points are
    sequence-ordered ``GtfsShapePoint`` objects bounded by MAX_SHAPE_POINTS
    per shape. skipped_total is cumulative and constant across yields.
    """
    buffer = _ShapeBuffer()
    with zipfile.ZipFile(path) as archive:
        for row in _rows(archive, "shapes.txt"):
            buffer.add_row(row)
    # Buffers must be drained after the archive is closed; the data is already
    # fully in memory (compactly) at this point.
    yield from (
        (shape_id, points, buffer.skipped) for shape_id, points in buffer.finalized()
    )


# ---------------------------------------------------------------------- #
# Small-file parsing
# ---------------------------------------------------------------------- #


def _parse_feed_headers(feed: GtfsFeed, archive: zipfile.ZipFile) -> None:
    """Parse the small header/schedule files into ``feed``."""
    for row in _rows(archive, "agency.txt"):
        agency = _agency_from_row(row)
        if agency is None:
            feed.skipped_rows["agency"] = feed.skipped_rows.get("agency", 0) + 1
            continue
        feed.agencies.append(agency)

    for row in _rows(archive, "routes.txt"):
        route = _route_from_row(row)
        if route is None:
            feed.skipped_rows["routes"] = feed.skipped_rows.get("routes", 0) + 1
            continue
        feed.routes.append(route)

    for row in _rows(archive, "stops.txt"):
        stop = _stop_from_row(row)
        if stop is None:
            feed.skipped_rows["stops"] = feed.skipped_rows.get("stops", 0) + 1
            continue
        feed.stops.append(stop)

    for row in _rows(archive, "trips.txt"):
        trip = _trip_from_row(row)
        if trip is None:
            feed.skipped_rows["trips"] = feed.skipped_rows.get("trips", 0) + 1
            continue
        feed.trips.append(trip)

    for row in _rows(archive, "calendar.txt"):
        service = _service_from_row(row)
        if service is None:
            feed.skipped_rows["calendar"] = feed.skipped_rows.get("calendar", 0) + 1
            continue
        feed.services.append(service)

    for row in _rows(archive, "calendar_dates.txt"):
        exception = _service_date_from_row(row)
        if exception is None:
            feed.skipped_rows["calendar_dates"] = (
                feed.skipped_rows.get("calendar_dates", 0) + 1
            )
            continue
        feed.service_dates.append(exception)

    for first in _rows(archive, "feed_info.txt"):
        feed.info = GtfsFeedInfo(
            publisher_name=_required(first, "feed_publisher_name"),
            publisher_url=_required(first, "feed_publisher_url"),
            lang=_required(first, "feed_lang"),
            version=_required(first, "feed_version"),
            contact_url=_required(first, "feed_contact_url"),
        )
        break


def parse_gtfs_zip(path: Path) -> GtfsFeed:
    """Parse the full feed eagerly (small feeds, tests). For production loads
    of large feeds prefer ``parse_gtfs_static`` + the streaming iterators."""
    feed = GtfsFeed()
    with zipfile.ZipFile(path) as archive:
        _parse_feed_headers(feed, archive)

        for batch, skipped_total in _stop_time_batches(archive, STOP_TIME_BATCH_SIZE):
            feed.stop_times.extend(batch)
            feed.skipped_rows["stop_times"] = skipped_total

        buffer = _ShapeBuffer()
        for row in _rows(archive, "shapes.txt"):
            buffer.add_row(row)
        feed.skipped_rows["shapes"] = buffer.skipped
        for _, points in buffer.finalized():
            feed.shapes.extend(points)

    return feed


def parse_gtfs_static(path: Path) -> GtfsFeed:
    """Parse everything except stop_times.txt and shapes.txt.

    Pairs with ``iter_stop_time_batches`` / ``iter_shape_rows`` so large feeds
    are never fully materialised.
    """
    feed = GtfsFeed()
    with zipfile.ZipFile(path) as archive:
        _parse_feed_headers(feed, archive)
    return feed
