import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator


def validate_tiptap_doc(value: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise ValueError("Content must be a JSON object")
    if value.get("type") != "doc":
        raise ValueError("Tiptap document root 'type' must be 'doc'")
    if not isinstance(value.get("content"), list):
        raise ValueError("Tiptap document 'content' must be a list")
    return value


class ChapterCreateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    content: dict[str, Any] | None = None

    @field_validator("content")
    @classmethod
    def check_content_shape(
        cls, value: dict[str, Any] | None
    ) -> dict[str, Any] | None:
        if value is not None:
            return validate_tiptap_doc(value)
        return value


class ChapterUpdateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=200)


class ChapterContentUpdateRequest(BaseModel):
    content: dict[str, Any]

    @field_validator("content")
    @classmethod
    def check_content_shape(cls, value: dict[str, Any]) -> dict[str, Any]:
        return validate_tiptap_doc(value)


class ChapterAutosaveOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    word_count: int
    updated_at: datetime


class ChapterReorderRequest(BaseModel):
    chapter_ids: list[uuid.UUID] = Field(min_length=1)


class ChapterOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    book_id: uuid.UUID
    title: str
    position: int
    content: dict[str, Any]
    word_count: int
    created_at: datetime
    updated_at: datetime
