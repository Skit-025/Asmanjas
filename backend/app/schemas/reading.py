import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class ReadingProgressUpdateRequest(BaseModel):
    book_id: uuid.UUID
    chapter_number: int = Field(ge=1)
    scroll_percent: float = Field(default=0.0, ge=0.0, le=100.0)


class ReadingProgressOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    book_id: uuid.UUID
    chapter_number: int
    scroll_percent: float
    updated_at: datetime


class ReadingHistoryItemOut(BaseModel):
    book_id: uuid.UUID
    book_title: str
    author_name: str
    genre: str
    chapter_number: int
    scroll_percent: float
    updated_at: datetime


class BookmarkCreateRequest(BaseModel):
    book_id: uuid.UUID
    chapter_number: int = Field(ge=1)
    label: str = Field(default="", max_length=160)


class BookmarkOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    book_id: uuid.UUID
    chapter_number: int
    label: str
    created_at: datetime


class FavouriteBookOut(BaseModel):
    book_id: uuid.UUID
    title: str
    author_name: str
    genre: str
    created_at: datetime
