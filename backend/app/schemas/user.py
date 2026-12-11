import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    email: EmailStr
    role: str
    bio: str
    nationality: str = ""
    preferred_genres: list[str] = Field(default_factory=list)
    ai_enabled: bool
    is_suspended: bool = False
    created_at: datetime


class PublicUserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    bio: str
    created_at: datetime


class UserUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    bio: str | None = Field(default=None, max_length=2000)
    nationality: str | None = Field(default=None, max_length=80)
    preferred_genres: list[str] | None = Field(default=None, max_length=30)


class UserSettingsUpdateRequest(BaseModel):
    ai_enabled: bool


class AdminUserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    email: EmailStr
    role: str
    is_suspended: bool
    created_at: datetime


class PaginatedAdminUsersOut(BaseModel):
    items: list[AdminUserOut]
    total: int
    page: int
    page_size: int


class AdminSuspendUserRequest(BaseModel):
    suspended: bool
