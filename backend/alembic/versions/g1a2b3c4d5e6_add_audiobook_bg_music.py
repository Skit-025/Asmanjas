"""add background music fields to audiobooks and publication_requests

Revision ID: g1a2b3c4d5e6
Revises: f6a7b8c9d0e1
Create Date: 2026-12-07 22:18:00.000000
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "g1a2b3c4d5e6"
down_revision: str | Sequence[str] | None = "f6a7b8c9d0e1"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    for tbl in ("audiobooks", "publication_requests"):
        op.add_column(
            tbl,
            sa.Column("bg_music_track_id", postgresql.UUID(as_uuid=True), nullable=True),
        )
        op.add_column(
            tbl,
            sa.Column("bg_music_source", sa.String(length=16), nullable=False, server_default=""),
        )
        op.add_column(
            tbl,
            sa.Column("bg_music_title", sa.String(length=160), nullable=False, server_default=""),
        )
        op.add_column(
            tbl,
            sa.Column("bg_music_volume", sa.Float(), nullable=False, server_default="0.25"),
        )


def downgrade() -> None:
    for tbl in ("publication_requests", "audiobooks"):
        op.drop_column(tbl, "bg_music_volume")
        op.drop_column(tbl, "bg_music_title")
        op.drop_column(tbl, "bg_music_source")
        op.drop_column(tbl, "bg_music_track_id")
