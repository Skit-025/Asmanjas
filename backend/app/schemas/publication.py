import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.book import PageThemeRange
from app.schemas.chapter import ChapterOut


class PublicationSubmitRequest(BaseModel):
    author_note: str = Field(default="", max_length=2000)
    audiobook_enabled: bool = False
    audiobook_voice_id: str = Field(default="female_narrator", max_length=80)
    audiobook_language: str = Field(default="en", max_length=40)
    publish_as_audiobook_only: bool = False
    bg_music_track_id: uuid.UUID | None = None
    bg_music_source: str = Field(default="", max_length=16)
    bg_music_title: str = Field(default="", max_length=160)
    bg_music_volume: float = Field(default=0.25, ge=0.0, le=1.0)


class TranslationJobStartRequest(BaseModel):
    target_language: str = Field(default="hi", max_length=16)
    publish_mode: str = Field(default="both", max_length=30)
    include_book: bool = True
    audiobook_scope: str = Field(default="none", max_length=30)
    original_voice_id: str = Field(default="female_narrator", max_length=80)
    hindi_audio_enabled: bool = False
    hindi_voice_id: str = Field(default="mihika", max_length=40)
    author_note: str = Field(default="", max_length=2000)
    bg_music_track_id: uuid.UUID | None = None
    bg_music_source: str = Field(default="", max_length=16)
    bg_music_title: str = Field(default="", max_length=160)
    bg_music_volume: float = Field(default=0.25, ge=0.0, le=1.0)


class TranslationJobOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    book_id: uuid.UUID
    target_language: str
    publish_mode: str
    include_book: bool
    audiobook_scope: str
    original_voice_id: str
    hindi_audio_enabled: bool
    hindi_voice_id: str
    status: str
    stage: str
    total_items: int
    completed_items: int
    progress_percent: int
    translated_book_id: uuid.UUID | None = None
    error_message: str | None = None
    created_at: datetime
    updated_at: datetime


class PublicationRejectRequest(BaseModel):
    reason: str = Field(min_length=1, max_length=2000)


class PublicationRequestOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    book_id: uuid.UUID
    submitted_by: uuid.UUID
    status: str
    reason: str | None
    author_note: str = ""
    audiobook_enabled: bool = False
    audiobook_voice_id: str = "female_narrator"
    audiobook_language: str = "en"
    publish_as_audiobook_only: bool = False
    bg_music_track_id: uuid.UUID | None = None
    bg_music_source: str = ""
    bg_music_title: str = ""
    bg_music_volume: float = 0.25
    reviewed_by: uuid.UUID | None
    submitted_at: datetime
    reviewed_at: datetime | None


class PendingPublicationItemOut(BaseModel):
    id: uuid.UUID
    book_id: uuid.UUID
    book_title: str
    author_id: uuid.UUID
    author_name: str
    genre: str
    status: str
    submitted_at: datetime


class PaginatedPendingPublicationsOut(BaseModel):
    items: list[PendingPublicationItemOut]
    total: int
    page: int
    page_size: int


class PublicationDetailOut(BaseModel):
    id: uuid.UUID
    book_id: uuid.UUID
    status: str
    reason: str | None
    author_note: str = ""
    audiobook_enabled: bool = False
    audiobook_voice_id: str = "female_narrator"
    audiobook_language: str = "en"
    bg_music_track_id: uuid.UUID | None = None
    bg_music_source: str = ""
    bg_music_title: str = ""
    bg_music_volume: float = 0.25
    submitted_at: datetime
    reviewed_at: datetime | None
    author_id: uuid.UUID
    author_name: str
    title: str
    description: str
    genre: str
    cover_url: str = ""
    chapters: list[ChapterOut]


class PublishedEditionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    book_id: uuid.UUID
    request_id: uuid.UUID
    version: int
    title: str
    genre: str
    author_name: str
    snapshot: dict[str, Any]
    published_at: datetime


class ThemeChangeSubmitRequest(BaseModel):
    page_themes: list[PageThemeRange] = Field(default_factory=list, max_length=60)


class ThemeChangeRejectRequest(BaseModel):
    reason: str = Field(default="", max_length=500)


class ThemeChangeRequestOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    book_id: uuid.UUID
    submitted_by: uuid.UUID
    proposed_themes: list[dict[str, Any]] = []
    status: str
    reason: str | None = None
    created_at: datetime
    reviewed_at: datetime | None = None


class PendingThemeChangeItemOut(BaseModel):
    request_id: uuid.UUID
    book_id: uuid.UUID
    title: str
    genre: str
    author_id: uuid.UUID
    author_name: str
    theme_change_count: int
    current_themes: list[dict[str, Any]] = []
    proposed_themes: list[dict[str, Any]] = []
    created_at: datetime


class AdminAttentionCountOut(BaseModel):
    pending_publications: int = 0
    pending_theme_changes: int = 0
    pending_cover_changes: int = 0
    pending_reports: int = 0
    total_pending: int = 0


class CoverChangeSubmitRequest(BaseModel):
    proposed_cover_url: str = Field(min_length=1, max_length=500)


class CoverChangeApproveRequest(BaseModel):
    cover_url: str | None = Field(default=None, max_length=500)


class CoverChangeRejectRequest(BaseModel):
    reason: str = Field(default="", max_length=500)


class CoverChangeRequestOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    book_id: uuid.UUID
    submitted_by: uuid.UUID
    proposed_cover_url: str
    status: str
    reason: str | None = None
    created_at: datetime
    reviewed_at: datetime | None = None


class PendingCoverChangeItemOut(BaseModel):
    request_id: uuid.UUID
    book_id: uuid.UUID
    title: str
    genre: str
    author_id: uuid.UUID
    author_name: str
    current_cover_url: str
    proposed_cover_url: str
    created_at: datetime
