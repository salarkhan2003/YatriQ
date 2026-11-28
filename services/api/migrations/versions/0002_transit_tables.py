"""Transit data tables for the APSRTC GTFS pipeline.

Dialect-agnostic tables (routes, stops, trips, stop_times, shapes, feed_meta).
Latitudes/longitudes are stored as doubles; the PostGIS extension (migration
0001) is available for future spatial SQL on these coordinates.

Revision ID: 0002_transit_tables
Revises: 0001_enable_postgis
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0002_transit_tables"
down_revision = "0001_enable_postgis"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "routes",
        sa.Column("route_id", sa.String(128), primary_key=True),
        sa.Column("short_name", sa.String(64), nullable=False),
        sa.Column("long_name", sa.Text(), nullable=False),
        sa.Column("route_desc", sa.Text(), nullable=True),
        sa.Column("route_type", sa.Integer(), nullable=False, server_default="3"),
    )
    op.create_index("ix_routes_short_name", "routes", ["short_name"])

    op.create_table(
        "stops",
        sa.Column("stop_id", sa.String(64), primary_key=True),
        sa.Column("name", sa.String(256), nullable=False),
        sa.Column("code", sa.String(64), nullable=True),
        sa.Column("lat", sa.Double(), nullable=False),
        sa.Column("lon", sa.Double(), nullable=False),
    )

    op.create_table(
        "trips",
        sa.Column("trip_id", sa.String(128), primary_key=True),
        sa.Column("route_id", sa.String(128), nullable=False),
        sa.Column("service_id", sa.String(128), nullable=False),
        sa.Column("headsign", sa.String(256), nullable=True),
        sa.Column("short_name", sa.String(64), nullable=True),
        sa.Column("shape_id", sa.String(128), nullable=True),
    )
    op.create_index("ix_trips_route", "trips", ["route_id"])
    op.create_index("ix_trips_service", "trips", ["service_id"])

    op.create_table(
        "stop_times",
        sa.PrimaryKeyConstraint("trip_id", "stop_sequence"),
        sa.Column("trip_id", sa.String(128), nullable=False),
        sa.Column("stop_sequence", sa.Integer(), nullable=False),
        sa.Column("stop_id", sa.String(64), nullable=False),
        sa.Column("arrival_raw", sa.String(16), nullable=False),
        sa.Column("arrival_seconds", sa.Integer(), nullable=False),
        sa.Column("departure_seconds", sa.Integer(), nullable=False),
    )
    op.create_index("ix_stop_times_stop", "stop_times", ["stop_id"])

    op.create_table(
        "shapes",
        sa.Column("shape_id", sa.String(128), primary_key=True),
        sa.Column("route_id", sa.String(128), nullable=False),
        sa.Column("points", sa.Text(), nullable=False),
        sa.Column("point_count", sa.Integer(), nullable=False),
        sa.Column("length_m", sa.Float(), nullable=False, server_default="0"),
    )
    op.create_index("ix_shapes_route", "shapes", ["route_id"])

    op.create_table(
        "feed_meta",
        sa.Column("key", sa.String(64), primary_key=True),
        sa.Column("value", sa.Text(), nullable=False),
    )


def downgrade() -> None:
    for table in ("feed_meta", "shapes", "stop_times", "trips", "stops", "routes"):
        op.drop_table(table)
