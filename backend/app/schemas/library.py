import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel

from app.schemas.user import PublicUserOut


class LibraryBookItemOut(BaseModel):
    id: uuid.UUID
    title: str
    author_id: uuid.UUID
    author_name: str
    genre: str
    description: str
    cover_url: str = ""
    tags: list[str] = []
    font_family: str = "Lora"
    book_size: str = "5.5 x 8.5"
    language: str = "en"
    page_themes: list[dict[str, Any]] = []
    estimated_pages: int = 1
    version: int
    published_at: datetime
    average_rating: float | None = None
    review_count: int = 0


class PaginatedLibraryBooksOut(BaseModel):
    items: list[LibraryBookItemOut]
    total: int
    page: int
    page_size: int


class LibraryChapterSummaryOut(BaseModel):
    position: int
    title: str
    word_count: int


class LibraryBookDetailOut(BaseModel):
    id: uuid.UUID
    title: str
    description: str
    genre: str
    cover_url: str = ""
    tags: list[str] = []
    font_family: str = "Lora"
    book_size: str = "5.5 x 8.5"
    language: str = "en"
    page_themes: list[dict[str, Any]] = []
    estimated_pages: int = 1
    version: int
    published_at: datetime
    author: PublicUserOut
    average_rating: float | None = None
    review_count: int = 0
    chapters: list[LibraryChapterSummaryOut]


class LibraryChapterContentOut(BaseModel):
    book_id: uuid.UUID
    book_title: str
    font_family: str = "Lora"
    book_size: str = "5.5 x 8.5"
    language: str = "en"
    page_themes: list[dict[str, Any]] = []
    position: int
    title: str
    content: dict[str, Any]
    word_count: int


class LibraryFacetsOut(BaseModel):
    genres: list[str]
    tags: list[str]
