import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, String, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class UserPreferences(Base):
    __tablename__ = "user_preferences"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    editor_font_family: Mapped[str] = mapped_column(
        String(40), nullable=False, default="serif", server_default="serif"
    )
    editor_font_size: Mapped[str] = mapped_column(
        String(16), nullable=False, default="md", server_default="md"
    )
    editor_line_height: Mapped[str] = mapped_column(
        String(16), nullable=False, default="relaxed", server_default="relaxed"
    )
    editor_page_width: Mapped[str] = mapped_column(
        String(16), nullable=False, default="prose", server_default="prose"
    )
    reader_font_size: Mapped[str] = mapped_column(
        String(16), nullable=False, default="md", server_default="md"
    )
    reader_line_height: Mapped[str] = mapped_column(
        String(16), nullable=False, default="relaxed", server_default="relaxed"
    )
    reader_page_width: Mapped[str] = mapped_column(
        String(16), nullable=False, default="prose", server_default="prose"
    )
    allow_recommendations: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )
    show_reading_activity: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )
