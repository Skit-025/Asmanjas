import uuid

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.review import (
    PaginatedReviewsOut,
    ReviewCreateRequest,
    ReviewOut,
    ReviewUpdateRequest,
)
from app.services import review_service

router = APIRouter(tags=["reviews"])


@router.post(
    "/books/{book_id}/reviews",
    response_model=ReviewOut,
    status_code=status.HTTP_201_CREATED,
)
def create_review(
    book_id: uuid.UUID,
    payload: ReviewCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReviewOut:
    return review_service.create_review(db, book_id, current_user, payload)


@router.get(
    "/library/books/{book_id}/reviews",
    response_model=PaginatedReviewsOut,
)
def list_reviews(
    book_id: uuid.UUID,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    db: Session = Depends(get_db),
) -> PaginatedReviewsOut:
    return review_service.list_book_reviews(
        db, book_id, page=page, page_size=page_size
    )


@router.patch("/reviews/{review_id}", response_model=ReviewOut)
def update_review(
    review_id: uuid.UUID,
    payload: ReviewUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReviewOut:
    return review_service.update_review(db, review_id, current_user, payload)


@router.delete("/reviews/{review_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_review(
    review_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    review_service.delete_review(db, review_id, current_user)
