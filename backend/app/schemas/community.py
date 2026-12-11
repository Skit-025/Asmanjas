import uuid
from datetime import datetime

from pydantic import BaseModel, Field

from app.schemas.library import LibraryBookItemOut
from app.schemas.user import PublicUserOut


class CommentCreateRequest(BaseModel):
    body: str = Field(min_length=1, max_length=2000)
    parent_id: uuid.UUID | None = None


class CommentUpdateRequest(BaseModel):
    body: str = Field(min_length=1, max_length=2000)


class CommentOut(BaseModel):
    id: uuid.UUID
    book_id: uuid.UUID
    user_id: uuid.UUID
    author_name: str
    parent_id: uuid.UUID | None
    body: str
    created_at: datetime
    updated_at: datetime


class AuthorPortfolioOut(BaseModel):
    user: PublicUserOut
    follower_count: int
    following_count: int
    is_following: bool
    published_books: list[LibraryBookItemOut]


class NotificationOut(BaseModel):
    id: uuid.UUID
    kind: str
    title: str
    body: str
    link: str
    is_read: bool
    created_at: datetime


class ReportCreateRequest(BaseModel):
    target_type: str = Field(min_length=1, max_length=30)
    target_id: uuid.UUID
    reason: str = Field(min_length=3, max_length=2000)


class ReportOut(BaseModel):
    id: uuid.UUID
    target_type: str
    target_id: uuid.UUID
    reason: str
    status: str
    created_at: datetime


class AdminReportItemOut(BaseModel):
    id: uuid.UUID
    target_type: str
    target_id: uuid.UUID
    reason: str
    status: str
    reporter_name: str
    target_author_name: str | None = None
    target_text: str | None = None
    target_rating: int | None = None
    book_id: uuid.UUID | None = None
    book_title: str | None = None
    created_at: datetime
