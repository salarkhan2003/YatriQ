"""Enable PostGIS in the application database.

Revision ID: 0001_enable_postgis
Revises:
Create Date: 2026-01-01 00:00:00
"""

from alembic import op

revision: str = "0001_enable_postgis"
down_revision: str | None = None
branch_labels: str | None = None
depends_on: str | None = None


def upgrade() -> None:
    # PostGIS is required for future route geometries and geospatial queries.
    op.execute("CREATE EXTENSION IF NOT EXISTS postgis")


def downgrade() -> None:
    # Extensions may be shared by other schemas, so they are intentionally not dropped.
    pass
