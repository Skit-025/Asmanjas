"""add audiobook_ratings table

Revision ID: b9e4f2a1c6d8
Revises: a7c2e9f4b1d3
Create Date: 2026-12-06 14:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "b9e4f2a1c6d8"
down_revision: Union[str, Sequence[str], None] = "a7c2e9f4b1d3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "audiobook_ratings",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("audiobook_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("rating", sa.Integer(), nullable=False),
        sa.Column("feedback_text", sa.Text(), nullable=False, server_default=""),
        sa.Column("sentiment", sa.String(length=20), nullable=False, server_default="neutral"),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.ForeignKeyConstraint(
            ["audiobook_id"], ["audiobooks.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("audiobook_id", "user_id"),
    )
    op.create_index(
        op.f("ix_audiobook_ratings_audiobook_id"),
        "audiobook_ratings",
        ["audiobook_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_audiobook_ratings_user_id"),
        "audiobook_ratings",
        ["user_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        op.f("ix_audiobook_ratings_user_id"), table_name="audiobook_ratings"
    )
    op.drop_index(
        op.f("ix_audiobook_ratings_audiobook_id"), table_name="audiobook_ratings"
    )
    op.drop_table("audiobook_ratings")
