import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.book import Book
from app.models.publication import PublicationRequest
from app.models.user import User
from app.schemas.dashboard import (
    AdminDashboardOut,
    DashboardRecentBookOut,
    UserDashboardOut,
)
from app.schemas.publication import PendingPublicationItemOut


def get_user_dashboard(db: Session, user_id: uuid.UUID) -> UserDashboardOut:
    rows = db.execute(
        select(Book.status, func.count(Book.id))
        .where(Book.owner_id == user_id)
        .group_by(Book.status)
    ).all()
    counts = {status: int(cnt) for status, cnt in rows}

    draft_count = counts.get("draft", 0)
    pending_review_count = counts.get("pending_review", 0)
    published_count = counts.get("published", 0)
    rejected_count = counts.get("rejected", 0)
    total_books = draft_count + pending_review_count + published_count + rejected_count

    recent = list(
        db.scalars(
            select(Book)
            .where(Book.owner_id == user_id)
            .order_by(Book.updated_at.desc())
            .limit(5)
        ).all()
    )

    return UserDashboardOut(
        total_books=total_books,
        draft_count=draft_count,
        pending_review_count=pending_review_count,
        published_count=published_count,
        rejected_count=rejected_count,
        recent_books=[DashboardRecentBookOut.model_validate(b) for b in recent],
    )


def get_admin_dashboard(db: Session) -> AdminDashboardOut:
    rows = db.execute(
        select(PublicationRequest.status, func.count(PublicationRequest.id)).group_by(
            PublicationRequest.status
        )
    ).all()
    counts = {status: int(cnt) for status, cnt in rows}

    oldest_rows = db.execute(
        select(PublicationRequest, Book, User)
        .join(Book, PublicationRequest.book_id == Book.id)
        .join(User, PublicationRequest.submitted_by == User.id)
        .where(PublicationRequest.status == "pending")
        .order_by(PublicationRequest.submitted_at.asc())
        .limit(5)
    ).all()

    oldest_pending = [
        PendingPublicationItemOut(
            id=req.id,
            book_id=book.id,
            book_title=book.title,
            author_id=author.id,
            author_name=author.name,
            genre=book.genre,
            status=req.status,
            submitted_at=req.submitted_at,
        )
        for req, book, author in oldest_rows
    ]

    return AdminDashboardOut(
        pending_count=counts.get("pending", 0),
        approved_count=counts.get("approved", 0),
        rejected_count=counts.get("rejected", 0),
        oldest_pending=oldest_pending,
    )
