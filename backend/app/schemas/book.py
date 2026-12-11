import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.chapter import ChapterOut


class PageThemeRange(BaseModel):
    id: str = Field(default="", max_length=64)
    start_page: int = Field(ge=1, le=10000)
    end_page: int = Field(ge=1, le=10000)
    theme_id: str = Field(min_length=1, max_length=80)
    label: str = Field(default="", max_length=120)

    @model_validator(mode="after")
    def validate_range(self) -> "PageThemeRange":
        if self.end_page < self.start_page:
            raise ValueError("end_page must be >= start_page")
        return self


class BookCreateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=5000)
    genre: str = Field(default="", max_length=80)
    cover_url: str = Field(default="", max_length=500)
    tags: list[str] = Field(default_factory=list, max_length=15)
    font_family: str = Field(default="Lora", max_length=100)
    book_size: str = Field(default="5.5 x 8.5", max_length=40)
    page_themes: list[PageThemeRange] = Field(default_factory=list, max_length=60)


class BookUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    genre: str | None = Field(default=None, max_length=80)
    cover_url: str | None = Field(default=None, max_length=500)
    tags: list[str] | None = Field(default=None, max_length=15)
    font_family: str | None = Field(default=None, max_length=100)
    book_size: str | None = Field(default=None, max_length=40)
    page_themes: list[PageThemeRange] | None = Field(default=None, max_length=60)


class BookDeleteConfirmRequest(BaseModel):
    password: str = Field(min_length=1, max_length=128)


class BookOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    owner_id: uuid.UUID
    title: str
    description: str
    genre: str
    cover_url: str = ""
    tags: list[str] = []
    font_family: str = "Lora"
    book_size: str = "5.5 x 8.5"
    page_themes: list[dict[str, Any]] = []
    theme_change_count: int = 0
    pending_theme_change: bool = False
    pending_cover_change: bool = False
    language: str = "en"
    source_book_id: uuid.UUID | None = None
    status: str
    rejection_reason: str | None
    average_rating: float | None = None
    review_count: int = 0
    created_at: datetime
    updated_at: datetime


class BookDetailOut(BookOut):
    chapters: list[ChapterOut] = []
