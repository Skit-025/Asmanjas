from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict


class UserPreferencesOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    editor_font_family: str
    editor_font_size: str
    editor_line_height: str
    editor_page_width: str
    reader_font_size: str
    reader_line_height: str
    reader_page_width: str
    allow_recommendations: bool
    show_reading_activity: bool
    updated_at: datetime


class UserPreferencesUpdateRequest(BaseModel):
    editor_font_family: Literal["serif", "sans", "mono"] | None = None
    editor_font_size: Literal["sm", "md", "lg", "xl"] | None = None
    editor_line_height: Literal["normal", "relaxed", "loose"] | None = None
    editor_page_width: Literal["narrow", "prose", "wide"] | None = None
    reader_font_size: Literal["sm", "md", "lg", "xl"] | None = None
    reader_line_height: Literal["normal", "relaxed", "loose"] | None = None
    reader_page_width: Literal["narrow", "prose", "wide"] | None = None
    allow_recommendations: bool | None = None
    show_reading_activity: bool | None = None
