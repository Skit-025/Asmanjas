"""add voice_choice_by to audiobooks

Revision ID: a7c2e9f4b1d3
Revises: f3a8d1e2b4c5
Create Date: 2026-12-06 13:55:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a7c2e9f4b1d3"
down_revision: Union[str, Sequence[str], None] = "f3a8d1e2b4c5"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "audiobooks",
        sa.Column(
            "voice_choice_by",
            sa.String(length=20),
            nullable=False,
            server_default="author",
        ),
    )


def downgrade() -> None:
    op.drop_column("audiobooks", "voice_choice_by")
