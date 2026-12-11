import uuid
from datetime import date, datetime
from typing import Any

from pydantic import BaseModel, Field, field_validator

from app.schemas.chapter import validate_tiptap_doc


class DiaryEntryCreateRequest(BaseModel):
    title: str = Field(default="", max_length=200)
    entry_date: date | None = None
    mood: str = Field(default="", max_length=40)
    tags: list[str] = Field(default_factory=list, max_length=20)
    content: dict[str, Any] | None = None

    @field_validator("content")
    @classmethod
    def check_content_shape(
        cls, value: dict[str, Any] | None
    ) -> dict[str, Any] | None:
        if value is not None:
            return validate_tiptap_doc(value)
        return value


class DiaryEntryUpdateRequest(BaseModel):
    title: str | None = Field(default=None, max_length=200)
    entry_date: date | None = None
    mood: str | None = Field(default=None, max_length=40)
    tags: list[str] | None = Field(default=None, max_length=20)
    content: dict[str, Any] | None = None

    @field_validator("content")
    @classmethod
    def check_content_shape(
        cls, value: dict[str, Any] | None
    ) -> dict[str, Any] | None:
        if value is not None:
            return validate_tiptap_doc(value)
        return value


class DiaryContentUpdateRequest(BaseModel):
    content: dict[str, Any]

    @field_validator("content")
    @classmethod
    def check_content_shape(cls, value: dict[str, Any]) -> dict[str, Any]:
        return validate_tiptap_doc(value)


class DiaryAutosaveOut(BaseModel):
    word_count: int
    updated_at: datetime


class DiaryEntryOut(BaseModel):
    id: uuid.UUID
    title: str
    entry_date: date
    mood: str
    tags: list[str]
    content: dict[str, Any]
    word_count: int
    created_at: datetime
    updated_at: datetime
