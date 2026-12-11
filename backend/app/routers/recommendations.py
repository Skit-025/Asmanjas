import uuid
from typing import Literal

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, get_optional_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.recommendations import (
    GenrePreferencesUpdateRequest,
    InteractionCreateRequest,
    RecommendedBookOut,
)
from app.services import recommendation_service

router = APIRouter(prefix="/recommendations", tags=["recommendations"])


@router.get("/me", response_model=list[RecommendedBookOut])
def my_recommendations(
    limit: int = Query(default=10, ge=1, le=30),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[RecommendedBookOut]:
    return recommendation_service.get_recommendations_for_user(
        db, current_user.id, limit=limit
    )


@router.get("/similar/{book_id}", response_model=list[RecommendedBookOut])
def similar_books(
    book_id: uuid.UUID,
    limit: int = Query(default=6, ge=1, le=20),
    db: Session = Depends(get_db),
) -> list[RecommendedBookOut]:
    return recommendation_service.get_similar_books(db, book_id, limit=limit)


@router.get("/suggest", response_model=list[RecommendedBookOut])
async def suggest_books(
    book_id: uuid.UUID | None = None,
    sentiment: Literal["positive", "negative", "neutral"] = "neutral",
    limit: int = Query(default=4, ge=1, le=20),
    exclude_ids: list[uuid.UUID] | None = Query(default=None),
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> list[RecommendedBookOut]:
    return await recommendation_service.get_contextual_suggestions_ai(
        db,
        user_id=current_user.id if current_user else None,
        book_id=book_id,
        sentiment=sentiment,
        limit=limit,
        exclude_ids=set(exclude_ids) if exclude_ids else None,
    )


@router.get("/preferences", response_model=list[str])
def get_genre_preferences(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[str]:
    return recommendation_service.get_genre_preferences(db, current_user.id)


@router.put("/preferences", response_model=list[str])
@router.post("/preferences", response_model=list[str])
def update_genre_preferences(
    payload: GenrePreferencesUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[str]:
    return recommendation_service.set_genre_preferences(
        db, current_user.id, payload
    )


@router.post("/interactions", status_code=status.HTTP_204_NO_CONTENT)
def log_interaction(
    payload: InteractionCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    recommendation_service.record_interaction(db, current_user.id, payload)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
