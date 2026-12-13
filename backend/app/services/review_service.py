import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import Conflict, Forbidden, NotFound
from app.core.profanity import validate_clean_text
from app.models.book import Book
from app.models.publication import PublishedEdition
from app.models.review import Review
from app.models.user import User
from app.schemas.review import (
    PaginatedReviewsOut,
    ReviewCreateRequest,
    ReviewOut,
    ReviewUpdateRequest,
)


def create_review(
    db: Session,
    book_id: uuid.UUID,
    user: User,
    payload: ReviewCreateRequest,
) -> ReviewOut:
    edition_exists = db.scalar(
        select(PublishedEdition.id)
        .where(PublishedEdition.book_id == book_id)
        .limit(1)
    )
    if edition_exists is None:
        raise NotFound("Published book not found")

    book = db.get(Book, book_id)
    if book is None or book.status != "published":
        raise NotFound("Published book not found")

    if book.owner_id == user.id:
        raise Forbidden("You cannot review your own book")

    existing = db.scalar(
        select(Review.id).where(
            Review.user_id == user.id,
            Review.book_id == book_id,
        )
    )
    if existing is not None:
        raise Conflict("You have already reviewed this book")

    cleaned_text = payload.text.strip()
    validate_clean_text(cleaned_text, field_label="Review")

    review = Review(
        book_id=book_id,
        user_id=user.id,
        rating=payload.rating,
        text=cleaned_text,
    )
    db.add(review)
    db.commit()
    db.refresh(review)

    return ReviewOut(
        id=review.id,
        book_id=review.book_id,
        user_id=review.user_id,
        reviewer_name=user.name,
        rating=review.rating,
        text=review.text,
        created_at=review.created_at,
    )


def list_book_reviews(
    db: Session,
    book_id: uuid.UUID,
    *,
    page: int = 1,
    page_size: int = 20,
) -> PaginatedReviewsOut:
    edition_exists = db.scalar(
        select(PublishedEdition.id)
        .where(PublishedEdition.book_id == book_id)
        .limit(1)
    )
    if edition_exists is None:
        raise NotFound("Published book not found")

    total = db.scalar(
        select(func.count(Review.id)).where(Review.book_id == book_id)
    )
    offset = (page - 1) * page_size
    rows = db.execute(
        select(Review, User.name)
        .join(User, Review.user_id == User.id)
        .where(Review.book_id == book_id)
        .order_by(Review.created_at.desc())
        .offset(offset)
        .limit(page_size)
    ).all()

    items = [
        ReviewOut(
            id=rev.id,
            book_id=rev.book_id,
            user_id=rev.user_id,
            reviewer_name=reviewer_name,
            rating=rev.rating,
            text=rev.text,
            created_at=rev.created_at,
        )
        for rev, reviewer_name in rows
    ]

    return PaginatedReviewsOut(
        items=items,
        total=int(total or 0),
        page=page,
        page_size=page_size,
    )


def update_review(
    db: Session,
    review_id: uuid.UUID,
    user: User,
    payload: ReviewUpdateRequest,
) -> ReviewOut:
    review = db.get(Review, review_id)
    if review is None:
        raise NotFound("Review not found")

    if review.user_id != user.id and user.role != "admin":
        raise Forbidden("You do not have permission to edit this review")

    created_at = review.created_at
    if created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=UTC)
    if datetime.now(UTC) - created_at > timedelta(hours=1):
        raise Forbidden("Reviews can only be edited within 1 hour of posting")

    if payload.rating is not None:
        review.rating = payload.rating
    if payload.text is not None:
        cleaned_text = payload.text.strip()
        validate_clean_text(cleaned_text, field_label="Review")
        review.text = cleaned_text

    db.commit()
    db.refresh(review)

    reviewer = db.get(User, review.user_id)
    return ReviewOut(
        id=review.id,
        book_id=review.book_id,
        user_id=review.user_id,
        reviewer_name=reviewer.name if reviewer else user.name,
        rating=review.rating,
        text=review.text,
        created_at=review.created_at,
    )


def delete_review(
    db: Session,
    review_id: uuid.UUID,
    user: User,
) -> None:
    review = db.get(Review, review_id)
    if review is None:
        raise NotFound("Review not found")

    if review.user_id != user.id and user.role != "admin":
        raise Forbidden("You do not have permission to delete this review")

    db.delete(review)
    db.commit()
