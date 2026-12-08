"""add translation jobs and hindi publishing fields

Revision ID: f6a7b8c9d0e1
Revises: e2f3a4b5c6d7
Create Date: 2026-12-07 17:15:00.000000
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "f6a7b8c9d0e1"
down_revision: str | Sequence[str] | None = "e2f3a4b5c6d7"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "books",
        sa.Column("language", sa.String(length=16), nullable=False, server_default="en"),
    )
    op.add_column(
        "books",
        sa.Column("source_book_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_index("ix_books_source_book_id", "books", ["source_book_id"])
    op.create_foreign_key(
        "fk_books_source_book_id",
        "books",
        "books",
        ["source_book_id"],
        ["id"],
        ondelete="SET NULL",
    )

    op.add_column(
        "publication_requests",
        sa.Column(
            "publish_as_audiobook_only",
            sa.Boolean(),
            nullable=False,
            server_default="false",
        ),
    )
    op.add_column(
        "published_editions",
        sa.Column("language", sa.String(length=16), nullable=False, server_default="en"),
    )
    op.add_column(
        "published_editions",
        sa.Column(
            "is_audiobook_only",
            sa.Boolean(),
            nullable=False,
            server_default="false",
        ),
    )

    op.create_table(
        "book_translation_jobs",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("book_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("target_language", sa.String(length=16), nullable=False, server_default="hi"),
        sa.Column("publish_mode", sa.String(length=30), nullable=False, server_default="both"),
        sa.Column("include_book", sa.Boolean(), nullable=False, server_default="true"),
        sa.Column("audiobook_scope", sa.String(length=30), nullable=False, server_default="none"),
        sa.Column("original_voice_id", sa.String(length=80), nullable=False, server_default="female_narrator"),
        sa.Column("hindi_audio_enabled", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("hindi_voice_id", sa.String(length=40), nullable=False, server_default="mihika"),
        sa.Column("author_note", sa.Text(), nullable=False, server_default=""),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="running"),
        sa.Column("stage", sa.String(length=160), nullable=False, server_default="Queued for translation..."),
        sa.Column("total_items", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("completed_items", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("progress_percent", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("translated_book_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["book_id"], ["books.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["translated_book_id"], ["books.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_book_translation_jobs_book_id", "book_translation_jobs", ["book_id"])
    op.create_index("ix_book_translation_jobs_user_id", "book_translation_jobs", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_book_translation_jobs_user_id", table_name="book_translation_jobs")
    op.drop_index("ix_book_translation_jobs_book_id", table_name="book_translation_jobs")
    op.drop_table("book_translation_jobs")
    op.drop_column("published_editions", "is_audiobook_only")
    op.drop_column("published_editions", "language")
    op.drop_column("publication_requests", "publish_as_audiobook_only")
    op.drop_constraint("fk_books_source_book_id", "books", type_="foreignkey")
    op.drop_index("ix_books_source_book_id", table_name="books")
    op.drop_column("books", "source_book_id")
    op.drop_column("books", "language")
