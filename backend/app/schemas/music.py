import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class MusicTrackCreateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    artist: str = Field(default="", max_length=120)
    category: str = Field(default="focus", max_length=40)
    license_info: str = Field(default="CC0 / Public Domain", max_length=255)
    audio_url: str = Field(min_length=1, max_length=500)
    duration_seconds: int = Field(default=180, ge=1, le=7200)


class MusicTrackOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    artist: str
    category: str
    license_info: str
    audio_url: str
    duration_seconds: int


class AdminMusicTrackOut(BaseModel):
    id: uuid.UUID
    title: str
    artist: str
    album: str = ""
    description: str = ""
    genre: str = "Romantic"
    collection: str = "Admin's Choice"
    category: str = "focus"
    license_info: str = "CC0 / Public Domain"
    allow_library_add: bool = True
    file_format: str = "mp3"
    duration_seconds: int
    publication_status: str
    stream_url: str
    cover_url: str = ""
    created_at: datetime
    updated_at: datetime


class PaginatedAdminMusicOut(BaseModel):
    items: list[AdminMusicTrackOut]
    collections: list[str] = []
    genres: list[str] = []
    total: int
    page: int
    page_size: int


class AdminMusicUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=160)
    artist: str | None = Field(default=None, max_length=120)
    album: str | None = Field(default=None, max_length=160)
    description: str | None = Field(default=None, max_length=2000)
    genre: str | None = Field(default=None, max_length=80)
    collection: str | None = Field(default=None, max_length=80)
    license_info: str | None = Field(default=None, max_length=255)
    allow_library_add: bool | None = None
    publication_status: Literal["published", "unpublished"] | None = None


class UserMusicTrackOut(BaseModel):
    id: uuid.UUID
    source_type: Literal["user", "admin"] = "user"
    title: str
    artist: str
    album: str = ""
    genre: str = ""
    duration_seconds: int
    file_format: str = "mp3"
    file_size: int = 0
    upload_status: str = "ready"
    stream_url: str
    cover_url: str = ""
    added_at: datetime


class PaginatedUserMusicOut(BaseModel):
    items: list[UserMusicTrackOut]
    total: int
    page: int
    page_size: int
    quota_used_bytes: int = 0
    quota_limit_bytes: int = 500 * 1024 * 1024


class UserMusicUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=160)
    artist: str | None = Field(default=None, max_length=120)
    album: str | None = Field(default=None, max_length=160)


class PlaylistCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=1000)


class PlaylistUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=1000)


class PlaylistTrackItemOut(BaseModel):
    id: uuid.UUID
    source_type: Literal["admin", "user"]
    title: str
    artist: str
    album: str = ""
    duration_seconds: int
    stream_url: str
    cover_url: str = ""
    position: int


class PlaylistOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    description: str = ""
    created_at: datetime
    tracks: list[PlaylistTrackItemOut] = []


class PlaylistAddTrackRequest(BaseModel):
    track_id: uuid.UUID
    source_type: Literal["admin", "user"] = "admin"


class PlaybackHistoryUpsertRequest(BaseModel):
    track_source: Literal["admin", "user"]
    last_position_seconds: float = Field(default=0.0, ge=0.0, le=86400.0)


class PlaybackHistoryItemOut(BaseModel):
    track_id: uuid.UUID
    track_source: Literal["admin", "user"]
    title: str
    artist: str
    duration_seconds: int
    stream_url: str
    cover_url: str = ""
    last_position_seconds: float
    last_played_at: datetime


class ExternalProviderStatusOut(BaseModel):
    provider: Literal["spotify"]
    display_name: str
    configured: bool
    supported: bool
    connection_status: Literal["connected", "disconnected", "unavailable"]
    account_display_name: str = ""
    limitation_notice: str = ""


class ExternalPlaylistOut(BaseModel):
    id: str
    name: str
    track_count: int
    image_url: str = ""
    external_url: str = ""


class ExternalTrackOut(BaseModel):
    id: str
    uri: str
    title: str
    artist: str
    album: str = ""
    duration_seconds: int = 0
    cover_url: str = ""
    preview_url: str = ""
    external_url: str = ""


class SpotifyPlaybackTokenOut(BaseModel):
    access_token: str


class CuratedUnlockRequest(BaseModel):
    password: str = Field(min_length=1, max_length=256)


class CuratedUnlockOut(BaseModel):
    unlocked: bool
    unlock_token: str = ""
