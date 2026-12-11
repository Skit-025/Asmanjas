import uuid
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.library import LibraryBookItemOut


class GenrePreferencesUpdateRequest(BaseModel):
    genres: list[str] = Field(default_factory=list, max_length=20)


class InteractionCreateRequest(BaseModel):
    book_id: uuid.UUID
    interaction_type: Literal[
        "view", "read_start", "read_complete", "bookmark", "favourite"
    ]


class RecommendedBookOut(BaseModel):
    book: LibraryBookItemOut
    score: float
    reason: str
