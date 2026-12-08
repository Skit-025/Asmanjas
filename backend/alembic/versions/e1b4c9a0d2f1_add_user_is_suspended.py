"""add user is_suspended

Revision ID: e1b4c9a0d2f1
Revises: da37d782469a
Create Date: 2026-12-06 01:40:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e1b4c9a0d2f1"
down_revision: Union[str, Sequence[str], None] = "da37d782469a"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column(
            "is_suspended",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
    )


def downgrade() -> None:
    op.drop_column("users", "is_suspended")
