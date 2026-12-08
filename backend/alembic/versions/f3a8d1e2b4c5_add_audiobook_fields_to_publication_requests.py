"""add audiobook fields to publication_requests

Revision ID: f3a8d1e2b4c5
Revises: e1b4c9a0d2f1
Create Date: 2026-12-06 13:45:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "f3a8d1e2b4c5"
down_revision: Union[str, Sequence[str], None] = "e1b4c9a0d2f1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "publication_requests",
        sa.Column(
            "audiobook_enabled",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
    )
    op.add_column(
        "publication_requests",
        sa.Column(
            "audiobook_voice_id",
            sa.String(length=80),
            nullable=False,
            server_default="female_narrator",
        ),
    )
    op.add_column(
        "publication_requests",
        sa.Column(
            "audiobook_language",
            sa.String(length=40),
            nullable=False,
            server_default="en",
        ),
    )


def downgrade() -> None:
    op.drop_column("publication_requests", "audiobook_language")
    op.drop_column("publication_requests", "audiobook_voice_id")
    op.drop_column("publication_requests", "audiobook_enabled")
