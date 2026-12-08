"""add page_themes to books and published_editions

Revision ID: c4d5e6f7a8b9
Revises: b9e4f2a1c6d8
Create Date: 2026-12-06 19:45:00.000000
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "c4d5e6f7a8b9"
down_revision: str | Sequence[str] | None = "b9e4f2a1c6d8"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "books",
        sa.Column(
            "page_themes",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default="[]",
            nullable=False,
        ),
    )
    op.add_column(
        "published_editions",
        sa.Column(
            "page_themes",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default="[]",
            nullable=False,
        ),
    )


def downgrade() -> None:
    op.drop_column("published_editions", "page_themes")
    op.drop_column("books", "page_themes")
