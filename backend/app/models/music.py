import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class MusicTrack(Base):
    """Admin's Choice curated music catalog."""

    __tablename__ = "music_tracks"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    artist: Mapped[str] = mapped_column(
        String(120), nullable=False, default="", server_default=""
    )
    album: Mapped[str] = mapped_column(
        String(160), nullable=False, default="", server_default=""
    )
    description: Mapped[str] = mapped_column(
        Text, nullable=False, default="", server_default=""
    )
    genre: Mapped[str] = mapped_column(
        String(80), nullable=False, index=True, default="Romantic", server_default="Romantic"
    )
    collection: Mapped[str] = mapped_column(
        String(80),
        nullable=False,
        index=True,
        default="Admin's Choice",
        server_default="Admin's Choice",
    )
    category: Mapped[str] = mapped_column(
        String(40), nullable=False, index=True, default="focus", server_default="focus"
    )
    license_info: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
        default="CC0 / Public Domain",
        server_default="CC0 / Public Domain",
    )
    allow_library_add: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )
    audio_url: Mapped[str] = mapped_column(
        String(500), nullable=False, default="", server_default=""
    )
    storage_key: Mapped[str] = mapped_column(
        String(500), nullable=False, default="", server_default=""
    )
    cover_image_key: Mapped[str] = mapped_column(
        String(500), nullable=False, default="", server_default=""
    )
    file_format: Mapped[str] = mapped_column(
        String(20), nullable=False, default="mp3", server_default="mp3"
    )
    duration_seconds: Mapped[int] = mapped_column(
        Integer, nullable=False, default=180, server_default="180"
    )
    publication_status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="published", server_default="published"
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )
    uploaded_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )


class UserMusicTrack(Base):
    """Private music uploaded by an authenticated user."""

    __tablename__ = "user_music_tracks"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    artist: Mapped[str] = mapped_column(
        String(120), nullable=False, default="", server_default=""
    )
    album: Mapped[str] = mapped_column(
        String(160), nullable=False, default="", server_default=""
    )
    duration_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    file_format: Mapped[str] = mapped_column(String(20), nullable=False)
    file_size: Mapped[int] = mapped_column(Integer, nullable=False)
    storage_key: Mapped[str] = mapped_column(String(500), nullable=False)
    cover_image_key: Mapped[str] = mapped_column(
        String(500), nullable=False, default="", server_default=""
    )
    upload_status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="ready", server_default="ready"
    )
    rights_confirmed: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )


class UserMusicLibrary(Base):
    """Tracks saved in a user's personal library (uploaded or licensed Admin's Choice)."""

    __tablename__ = "user_music_library"
    __table_args__ = (
        UniqueConstraint("user_id", "source_type", "source_track_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    source_type: Mapped[str] = mapped_column(String(20), nullable=False)  # user | admin
    source_track_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), index=True, nullable=False
    )
    added_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class Playlist(Base):
    __tablename__ = "playlists"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str] = mapped_column(
        Text, nullable=False, default="", server_default=""
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )


class PlaylistTrack(Base):
    __tablename__ = "playlist_tracks"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    playlist_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("playlists.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    track_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("music_tracks.id", ondelete="CASCADE"),
        index=True,
        nullable=True,
    )
    source_type: Mapped[str] = mapped_column(
        String(20), nullable=False, default="admin", server_default="admin"
    )
    source_track_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), index=True, nullable=True
    )
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    added_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class ExternalMusicConnection(Base):
    """Encrypted OAuth connection for external music providers (e.g. Spotify)."""

    __tablename__ = "external_music_connections"
    __table_args__ = (UniqueConstraint("user_id", "provider"),)

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    provider: Mapped[str] = mapped_column(String(40), nullable=False)
    encrypted_access_token: Mapped[str] = mapped_column(
        Text, nullable=False, default="", server_default=""
    )
    encrypted_refresh_token: Mapped[str] = mapped_column(
        Text, nullable=False, default="", server_default=""
    )
    token_expiry: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    account_display_name: Mapped[str] = mapped_column(
        String(160), nullable=False, default="", server_default=""
    )
    connection_status: Mapped[str] = mapped_column(
        String(30), nullable=False, default="disconnected", server_default="disconnected"
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )


class MusicPlaybackHistory(Base):
    """Tracks recently played music and last playback position per user."""

    __tablename__ = "music_playback_history"
    __table_args__ = (
        UniqueConstraint("user_id", "track_source", "track_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    track_source: Mapped[str] = mapped_column(String(20), nullable=False)  # admin | user
    track_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), index=True, nullable=False
    )
    last_position_seconds: Mapped[float] = mapped_column(
        Float, nullable=False, default=0.0, server_default="0"
    )
    last_played_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
