"""add bg_music fields to book_translation_jobs

Revision ID: h2a3b4c5d6e7
Revises: g1a2b3c4d5e6
Create Date: 2026-12-07 22:36:00.000000
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "h2a3b4c5d6e7"
down_revision: str | Sequence[str] | None = "g1a2b3c4d5e6"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "book_translation_jobs",
        sa.Column("bg_music_track_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.add_column(
        "book_translation_jobs",
        sa.Column("bg_music_source", sa.String(length=16), nullable=False, server_default=""),
    )
    op.add_column(
        "book_translation_jobs",
        sa.Column("bg_music_title", sa.String(length=160), nullable=False, server_default=""),
    )
    op.add_column(
        "book_translation_jobs",
        sa.Column("bg_music_volume", sa.Float(), nullable=False, server_default="0.25"),
    )


def downgrade() -> None:
    op.drop_column("book_translation_jobs", "bg_music_volume")
    op.drop_column("book_translation_jobs", "bg_music_title")
    op.drop_column("book_translation_jobs", "bg_music_source")
    op.drop_column("book_translation_jobs", "bg_music_track_id")
