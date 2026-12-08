"""initial_empty

Revision ID: 40a1419d4ff5
Revises: 
Create Date: 2026-12-04 22:14:42.481867
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa


revision: str = '40a1419d4ff5'
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
