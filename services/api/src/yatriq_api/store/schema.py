"""SQLAlchemy Core schema for the transit store.

Dialect-agnostic: the same tables work on PostgreSQL (production, alongside the
PostGIS extension) and SQLite (Docker-free local development fallback). Point
geometries are kept as lat/lon doubles; the PostGIS migration additionally
provides geography columns for future spatial SQL.
"""

from __future__ import annotations

from sqlalchemy import (
    Column,
    Double,
    Float,
    Index,
    Integer,
    MetaData,
    String,
    Table,
    Text,
    UniqueConstraint,
)

metadata = MetaData()

routes = Table(
    "routes",
    metadata,
    Column("route_id", String(128), primary_key=True),
    Column("short_name", String(64), nullable=False),
    Column("long_name", Text, nullable=False),
    Column("route_desc", Text),
    Column("route_type", Integer, nullable=False, default=3),
    Index("ix_routes_short_name", "short_name"),
)

stops = Table(
    "stops",
    metadata,
    Column("stop_id", String(64), primary_key=True),
    Column("name", String(256), nullable=False),
    Column("code", String(64)),
    Column("lat", Double, nullable=False),
    Column("lon", Double, nullable=False),
)

trips = Table(
    "trips",
    metadata,
    Column("trip_id", String(128), primary_key=True),
    Column("route_id", String(128), nullable=False),
    Column("service_id", String(128), nullable=False),
    Column("headsign", String(256)),
    Column("short_name", String(64)),
    Column("shape_id", String(128)),
    Index("ix_trips_route", "route_id"),
    Index("ix_trips_service", "service_id"),
)

stop_times = Table(
    "stop_times",
    metadata,
    Column("trip_id", String(128), primary_key=True),
    Column("stop_sequence", Integer, primary_key=True),
    Column("stop_id", String(64), nullable=False),
    Column("arrival_raw", String(16), nullable=False),
    Column("arrival_seconds", Integer, nullable=False),
    Column("departure_seconds", Integer, nullable=False),
    Index("ix_stop_times_stop", "stop_id"),
)

# Shapes are stored as a JSON point array per shape_id — compact to load, serve
# and draw. The array is [[lat, lon], ...] in shape_pt_sequence order.
shapes = Table(
    "shapes",
    metadata,
    Column("shape_id", String(128), primary_key=True),
    Column("route_id", String(128), nullable=False),
    Column("points", Text, nullable=False),
    Column("point_count", Integer, nullable=False),
    Column("length_m", Float, nullable=False, default=0),
    Index("ix_shapes_route", "route_id"),
)

feed_meta = Table(
    "feed_meta",
    metadata,
    Column("key", String(64), primary_key=True),
    Column("value", Text, nullable=False),
)

# Explicit uniqueness note: (trip_id, stop_sequence) composite PK above carries
# the same guarantee as this constraint for dialects where it is preferred.
UniqueConstraint("trip_id", "stop_sequence", name="uq_stop_times_trip_seq")
