import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import NotFound
from app.models.publication import PublishedEdition
from app.models.reading import Bookmark, Favourite, ReadingProgress
from app.schemas.reading import (
    BookmarkCreateRequest,
    FavouriteBookOut,
    ReadingHistoryItemOut,
    ReadingProgressUpdateRequest,
)


def _ensure_published(db: Session, book_id: uuid.UUID) -> PublishedEdition:
    edition = db.scalar(
        select(PublishedEdition)
        .where(PublishedEdition.book_id == book_id)
        .order_by(PublishedEdition.version.desc())
        .limit(1)
    )
    if edition is None:
        raise NotFound("Published book not found")
    return edition


def upsert_reading_progress(
    db: Session, user_id: uuid.UUID, payload: ReadingProgressUpdateRequest
) -> ReadingProgress:
    _ensure_published(db, payload.book_id)
    progress = db.scalar(
        select(ReadingProgress).where(
            ReadingProgress.user_id == user_id,
            ReadingProgress.book_id == payload.book_id,
        )
    )
    if progress is None:
        progress = ReadingProgress(
            user_id=user_id,
            book_id=payload.book_id,
            chapter_number=payload.chapter_number,
            scroll_percent=payload.scroll_percent,
        )
        db.add(progress)
    else:
        progress.chapter_number = payload.chapter_number
        progress.scroll_percent = payload.scroll_percent
        progress.updated_at = datetime.now(UTC)

    db.commit()
    db.refresh(progress)
    return progress


def get_reading_progress(
    db: Session, user_id: uuid.UUID, book_id: uuid.UUID
) -> ReadingProgress | None:
    return db.scalar(
        select(ReadingProgress).where(
            ReadingProgress.user_id == user_id,
            ReadingProgress.book_id == book_id,
        )
    )


def list_reading_history(
    db: Session, user_id: uuid.UUID
) -> list[ReadingHistoryItemOut]:
    rows = db.execute(
        select(ReadingProgress, PublishedEdition)
        .join(
            PublishedEdition,
            ReadingProgress.book_id == PublishedEdition.book_id,
        )
        .where(ReadingProgress.user_id == user_id)
        .order_by(ReadingProgress.updated_at.desc())
    ).all()

    seen_books: set[uuid.UUID] = set()
    items: list[ReadingHistoryItemOut] = []
    for prog, ed in rows:
        if prog.book_id in seen_books:
            continue
        seen_books.add(prog.book_id)
        items.append(
            ReadingHistoryItemOut(
                book_id=prog.book_id,
                book_title=ed.title,
                author_name=ed.author_name,
                genre=ed.genre,
                chapter_number=prog.chapter_number,
                scroll_percent=prog.scroll_percent,
                updated_at=prog.updated_at,
            )
        )
    return items


def create_bookmark(
    db: Session, user_id: uuid.UUID, payload: BookmarkCreateRequest
) -> Bookmark:
    _ensure_published(db, payload.book_id)
    bookmark = Bookmark(
        user_id=user_id,
        book_id=payload.book_id,
        chapter_number=payload.chapter_number,
        label=payload.label.strip(),
    )
    db.add(bookmark)
    db.commit()
    db.refresh(bookmark)
    return bookmark


def list_bookmarks(
    db: Session, user_id: uuid.UUID, book_id: uuid.UUID | None = None
) -> list[Bookmark]:
    stmt = select(Bookmark).where(Bookmark.user_id == user_id)
    if book_id is not None:
        stmt = stmt.where(Bookmark.book_id == book_id)
    stmt = stmt.order_by(Bookmark.created_at.desc())
    return list(db.scalars(stmt).all())


def delete_bookmark(
    db: Session, user_id: uuid.UUID, bookmark_id: uuid.UUID
) -> None:
    bookmark = db.scalar(
        select(Bookmark).where(
            Bookmark.id == bookmark_id,
            Bookmark.user_id == user_id,
        )
    )
    if bookmark is None:
        raise NotFound("Bookmark not found")
    db.delete(bookmark)
    db.commit()


def add_favourite(
    db: Session, user_id: uuid.UUID, book_id: uuid.UUID
) -> FavouriteBookOut:
    edition = _ensure_published(db, book_id)
    fav = db.scalar(
        select(Favourite).where(
            Favourite.user_id == user_id,
            Favourite.book_id == book_id,
        )
    )
    if fav is None:
        fav = Favourite(user_id=user_id, book_id=book_id)
        db.add(fav)
        db.commit()
        db.refresh(fav)

    return FavouriteBookOut(
        book_id=book_id,
        title=edition.title,
        author_name=edition.author_name,
        genre=edition.genre,
        created_at=fav.created_at,
    )


def remove_favourite(
    db: Session, user_id: uuid.UUID, book_id: uuid.UUID
) -> None:
    fav = db.scalar(
        select(Favourite).where(
            Favourite.user_id == user_id,
            Favourite.book_id == book_id,
        )
    )
    if fav is not None:
        db.delete(fav)
        db.commit()


def list_favourites(db: Session, user_id: uuid.UUID) -> list[FavouriteBookOut]:
    rows = db.execute(
        select(Favourite, PublishedEdition)
        .join(PublishedEdition, Favourite.book_id == PublishedEdition.book_id)
        .where(Favourite.user_id == user_id)
        .order_by(Favourite.created_at.desc())
    ).all()

    seen: set[uuid.UUID] = set()
    items: list[FavouriteBookOut] = []
    for fav, ed in rows:
        if fav.book_id in seen:
            continue
        seen.add(fav.book_id)
        items.append(
            FavouriteBookOut(
                book_id=fav.book_id,
                title=ed.title,
                author_name=ed.author_name,
                genre=ed.genre,
                created_at=fav.created_at,
            )
        )
    return items
