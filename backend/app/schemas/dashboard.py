import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.schemas.publication import PendingPublicationItemOut


class DashboardRecentBookOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    status: str
    genre: str
    updated_at: datetime


class UserDashboardOut(BaseModel):
    total_books: int
    draft_count: int
    pending_review_count: int
    published_count: int
    rejected_count: int
    recent_books: list[DashboardRecentBookOut]


class AdminDashboardOut(BaseModel):
    pending_count: int
    approved_count: int
    rejected_count: int
    oldest_pending: list[PendingPublicationItemOut]
