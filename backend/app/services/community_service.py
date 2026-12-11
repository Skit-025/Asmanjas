import uuid
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import BadRequest, Forbidden, NotFound
from app.core.profanity import validate_clean_text
from app.models.book import Book
from app.models.community import Comment, Follow, Notification, Report
from app.models.publication import PublishedEdition
from app.models.review import Review
from app.models.user import User
from app.schemas.community import (
    AdminReportItemOut,
    AuthorPortfolioOut,
    CommentCreateRequest,
    CommentOut,
    CommentUpdateRequest,
    NotificationOut,
    ReportCreateRequest,
    ReportOut,
)
from app.schemas.library import LibraryBookItemOut
from app.schemas.user import PublicUserOut


def create_notification(
    db: Session,
    *,
    user_id: uuid.UUID,
    kind: str,
    title: str,
    body: str = "",
    link: str = "",
) -> Notification:
    notif = Notification(
        user_id=user_id,
        kind=kind,
        title=title,
        body=body,
        link=link,
    )
    db.add(notif)
    return notif


def list_comments(db: Session, book_id: uuid.UUID) -> list[CommentOut]:
    rows = db.execute(
        select(Comment, User.name)
        .join(User, Comment.user_id == User.id)
        .where(Comment.book_id == book_id, Comment.is_hidden.is_(False))
        .order_by(Comment.created_at.asc())
    ).all()
    return [
        CommentOut(
            id=c.id,
            book_id=c.book_id,
            user_id=c.user_id,
            author_name=author_name,
            parent_id=c.parent_id,
            body=c.body,
            created_at=c.created_at,
            updated_at=c.updated_at,
        )
        for c, author_name in rows
    ]


def create_comment(
    db: Session,
    book_id: uuid.UUID,
    user: User,
    payload: CommentCreateRequest,
) -> CommentOut:
    edition = db.scalar(
        select(PublishedEdition).where(PublishedEdition.book_id == book_id).limit(1)
    )
    if edition is None:
        raise NotFound("Published book not found")

    parent: Comment | None = None
    if payload.parent_id is not None:
        parent = db.scalar(
            select(Comment).where(
                Comment.id == payload.parent_id, Comment.book_id == book_id
            )
        )
        if parent is None:
            raise NotFound("Parent comment not found")

    body = payload.body.strip()
    if not body:
        raise BadRequest("Comment cannot be empty")
    validate_clean_text(body, field_label="Comment")

    comment = Comment(
        book_id=book_id,
        user_id=user.id,
        parent_id=payload.parent_id,
        body=body,
    )
    db.add(comment)
    db.flush()

    if parent is not None and parent.user_id != user.id:
        create_notification(
            db,
            user_id=parent.user_id,
            kind="comment_reply",
            title=f"{user.name} replied to your comment",
            body=body[:140],
            link=f"/library/{book_id}",
        )
    else:
        book = db.get(Book, book_id)
        if book is not None and book.owner_id != user.id:
            create_notification(
                db,
                user_id=book.owner_id,
                kind="new_comment",
                title=f"{user.name} commented on {edition.title}",
                body=body[:140],
                link=f"/library/{book_id}",
            )

    db.commit()
    db.refresh(comment)
    return CommentOut(
        id=comment.id,
        book_id=comment.book_id,
        user_id=comment.user_id,
        author_name=user.name,
        parent_id=comment.parent_id,
        body=comment.body,
        created_at=comment.created_at,
        updated_at=comment.updated_at,
    )


def update_comment(
    db: Session,
    comment_id: uuid.UUID,
    user: User,
    payload: CommentUpdateRequest,
) -> CommentOut:
    comment = db.get(Comment, comment_id)
    if comment is None:
        raise NotFound("Comment not found")
    if comment.user_id != user.id:
        raise Forbidden("You can only edit your own comments")

    body = payload.body.strip()
    if not body:
        raise BadRequest("Comment cannot be empty")
    validate_clean_text(body, field_label="Comment")
    comment.body = body
    comment.updated_at = datetime.now(UTC)
    db.commit()
    db.refresh(comment)
    return CommentOut(
        id=comment.id,
        book_id=comment.book_id,
        user_id=comment.user_id,
        author_name=user.name,
        parent_id=comment.parent_id,
        body=comment.body,
        created_at=comment.created_at,
        updated_at=comment.updated_at,
    )


def delete_comment(db: Session, comment_id: uuid.UUID, user: User) -> None:
    comment = db.get(Comment, comment_id)
    if comment is None:
        raise NotFound("Comment not found")
    if comment.user_id != user.id and user.role != "admin":
        raise Forbidden("You cannot delete this comment")
    db.delete(comment)
    db.commit()


def list_my_following_ids(db: Session, follower_id: uuid.UUID) -> list[uuid.UUID]:
    return list(
        db.scalars(
            select(Follow.following_id).where(Follow.follower_id == follower_id)
        ).all()
    )


def list_my_following_authors(
    db: Session, follower_id: uuid.UUID
) -> list[PublicUserOut]:
    users = list(
        db.scalars(
            select(User)
            .join(Follow, Follow.following_id == User.id)
            .where(Follow.follower_id == follower_id)
            .order_by(Follow.created_at.desc())
        ).all()
    )
    return [PublicUserOut.model_validate(u) for u in users]


def follow_author(
    db: Session, follower: User, target_user_id: uuid.UUID
) -> None:
    if follower.id == target_user_id:
        raise BadRequest("You cannot follow yourself")
    target = db.get(User, target_user_id)
    if target is None:
        raise NotFound("Author not found")

    existing = db.scalar(
        select(Follow.id).where(
            Follow.follower_id == follower.id,
            Follow.following_id == target_user_id,
        )
    )
    if existing is None:
        db.add(Follow(follower_id=follower.id, following_id=target_user_id))
        create_notification(
            db,
            user_id=target_user_id,
            kind="new_follower",
            title=f"{follower.name} started following you",
            link=f"/authors/{follower.id}",
        )
        db.commit()


def unfollow_author(
    db: Session, follower_id: uuid.UUID, target_user_id: uuid.UUID
) -> None:
    follow = db.scalar(
        select(Follow).where(
            Follow.follower_id == follower_id,
            Follow.following_id == target_user_id,
        )
    )
    if follow is not None:
        db.delete(follow)
        db.commit()


def get_author_portfolio(
    db: Session,
    author_id: uuid.UUID,
    viewer_id: uuid.UUID | None = None,
) -> AuthorPortfolioOut:
    author = db.get(User, author_id)
    if author is None:
        raise NotFound("Author not found")

    follower_count = int(
        db.scalar(
            select(func.count(Follow.id)).where(Follow.following_id == author_id)
        )
        or 0
    )
    following_count = int(
        db.scalar(
            select(func.count(Follow.id)).where(Follow.follower_id == author_id)
        )
        or 0
    )
    is_following = False
    if viewer_id is not None and viewer_id != author_id:
        is_following = (
            db.scalar(
                select(Follow.id).where(
                    Follow.follower_id == viewer_id,
                    Follow.following_id == author_id,
                )
            )
            is not None
        )

    editions = list(
        db.scalars(
            select(PublishedEdition)
            .join(Book, PublishedEdition.book_id == Book.id)
            .where(Book.owner_id == author_id)
            .order_by(PublishedEdition.published_at.desc())
        ).all()
    )
    seen_books: set[uuid.UUID] = set()
    unique_editions: list[PublishedEdition] = []
    for ed in editions:
        if ed.book_id not in seen_books:
            seen_books.add(ed.book_id)
            unique_editions.append(ed)

    book_ids = [ed.book_id for ed in unique_editions]
    ratings: dict[uuid.UUID, tuple[float | None, int]] = {}
    if book_ids:
        for b_id, avg_val, cnt in db.execute(
            select(Review.book_id, func.avg(Review.rating), func.count(Review.id))
            .where(Review.book_id.in_(book_ids))
            .group_by(Review.book_id)
        ).all():
            ratings[b_id] = (
                round(float(avg_val), 2) if avg_val is not None else None,
                int(cnt),
            )

    published_books = [
        LibraryBookItemOut(
            id=ed.book_id,
            title=ed.title,
            author_id=author.id,
            author_name=ed.author_name,
            genre=ed.genre,
            description=str(ed.snapshot.get("description", "")),
            version=ed.version,
            published_at=ed.published_at,
            average_rating=ratings.get(ed.book_id, (None, 0))[0],
            review_count=ratings.get(ed.book_id, (None, 0))[1],
        )
        for ed in unique_editions
    ]

    return AuthorPortfolioOut(
        user=PublicUserOut.model_validate(author),
        follower_count=follower_count,
        following_count=following_count,
        is_following=is_following,
        published_books=published_books,
    )


def list_notifications(db: Session, user_id: uuid.UUID) -> list[NotificationOut]:
    rows = list(
        db.scalars(
            select(Notification)
            .where(Notification.user_id == user_id)
            .order_by(Notification.created_at.desc())
            .limit(50)
        ).all()
    )
    return [
        NotificationOut(
            id=n.id,
            kind=n.kind,
            title=n.title,
            body=n.body,
            link=n.link,
            is_read=n.is_read,
            created_at=n.created_at,
        )
        for n in rows
    ]


def mark_notification_read(
    db: Session, user_id: uuid.UUID, notification_id: uuid.UUID
) -> None:
    notif = db.scalar(
        select(Notification).where(
            Notification.id == notification_id,
            Notification.user_id == user_id,
        )
    )
    if notif is None:
        raise NotFound("Notification not found")
    notif.is_read = True
    db.commit()


def create_report(
    db: Session, user_id: uuid.UUID, payload: ReportCreateRequest
) -> ReportOut:
    target_type = payload.target_type.strip()
    if target_type == "review":
        review = db.get(Review, payload.target_id)
        if review is None:
            raise NotFound("Review not found")
        if review.user_id == user_id:
            raise BadRequest("You cannot report your own review")

    report = Report(
        reporter_id=user_id,
        target_type=target_type,
        target_id=payload.target_id,
        reason=payload.reason.strip(),
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    return ReportOut(
        id=report.id,
        target_type=report.target_type,
        target_id=report.target_id,
        reason=report.reason,
        status=report.status,
        created_at=report.created_at,
    )


def list_admin_reports(db: Session) -> list[AdminReportItemOut]:
    rows = db.execute(
        select(Report, User.name)
        .join(User, Report.reporter_id == User.id)
        .where(Report.status == "open")
        .order_by(Report.created_at.desc())
    ).all()

    results: list[AdminReportItemOut] = []
    for report, reporter_name in rows:
        target_author_name: str | None = None
        target_text: str | None = None
        target_rating: int | None = None
        book_id: uuid.UUID | None = None
        book_title: str | None = None

        if report.target_type == "review":
            rev = db.get(Review, report.target_id)
            if rev is not None:
                author = db.get(User, rev.user_id)
                book = db.get(Book, rev.book_id)
                target_author_name = author.name if author else None
                target_text = rev.text
                target_rating = rev.rating
                book_id = rev.book_id
                book_title = book.title if book else None
        elif report.target_type == "comment":
            comment = db.get(Comment, report.target_id)
            if comment is not None:
                author = db.get(User, comment.user_id)
                book = db.get(Book, comment.book_id)
                target_author_name = author.name if author else None
                target_text = comment.body
                book_id = comment.book_id
                book_title = book.title if book else None

        results.append(
            AdminReportItemOut(
                id=report.id,
                target_type=report.target_type,
                target_id=report.target_id,
                reason=report.reason,
                status=report.status,
                reporter_name=reporter_name,
                target_author_name=target_author_name,
                target_text=target_text,
                target_rating=target_rating,
                book_id=book_id,
                book_title=book_title,
                created_at=report.created_at,
            )
        )
    return results


def delete_reported_target(db: Session, report_id: uuid.UUID) -> None:
    report = db.get(Report, report_id)
    if report is None:
        raise NotFound("Report not found")

    if report.target_type == "review":
        rev = db.get(Review, report.target_id)
        if rev is not None:
            db.delete(rev)
    elif report.target_type == "comment":
        comment = db.get(Comment, report.target_id)
        if comment is not None:
            db.delete(comment)

    matching = list(
        db.scalars(
            select(Report).where(
                Report.target_type == report.target_type,
                Report.target_id == report.target_id,
                Report.status == "open",
            )
        ).all()
    )
    for r in matching:
        r.status = "resolved"
    db.commit()


def dismiss_report(db: Session, report_id: uuid.UUID) -> None:
    report = db.get(Report, report_id)
    if report is None:
        raise NotFound("Report not found")
    report.status = "dismissed"
    db.commit()
