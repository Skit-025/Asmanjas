import json
import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.core.errors import BadRequest, Conflict, NotFound, Unauthorized
from app.core.security import verify_password
from app.models.book import Book
from app.models.chapter import EMPTY_TIPTAP_DOC, Chapter
from app.models.review import Review
from app.models.user import User
from app.schemas.book import BookCreateRequest, BookUpdateRequest, PageThemeRange
from app.schemas.chapter import (
    ChapterContentUpdateRequest,
    ChapterCreateRequest,
    ChapterReorderRequest,
    ChapterUpdateRequest,
)

EDITABLE_STATUSES = {"draft", "rejected"}
MAX_CHAPTER_CONTENT_BYTES = 1_048_576  # 1 MB


def compute_word_count(node: Any) -> int:
    """Recursively count whitespace-delimited words in a Tiptap JSON document."""
    if not isinstance(node, dict):
        return 0
    total = 0
    text = node.get("text")
    if isinstance(text, str):
        total += len(text.split())
    children = node.get("content")
    if isinstance(children, list):
        for child in children:
            total += compute_word_count(child)
    return total


def _get_owned_book(
    db: Session, book_id: uuid.UUID, owner_id: uuid.UUID, *, with_chapters: bool = False
) -> Book:
    stmt = select(Book).where(Book.id == book_id, Book.owner_id == owner_id)
    if with_chapters:
        stmt = stmt.options(selectinload(Book.chapters))
    book = db.scalar(stmt)
    if book is None:
        raise NotFound("Book not found")
    return book


def _get_owned_chapter(
    db: Session, chapter_id: uuid.UUID, owner_id: uuid.UUID
) -> tuple[Chapter, Book]:
    stmt = (
        select(Chapter)
        .join(Book, Chapter.book_id == Book.id)
        .where(Chapter.id == chapter_id, Book.owner_id == owner_id)
    )
    chapter = db.scalar(stmt)
    if chapter is None:
        raise NotFound("Chapter not found")
    return chapter, chapter.book


def _ensure_editable(book: Book) -> None:
    if book.status not in EDITABLE_STATUSES:
        raise Conflict(f"Book cannot be modified while status is '{book.status}'")


def _normalize_tags(tags: list[str]) -> list[str]:
    cleaned = [t.strip().lower() for t in tags if t and t.strip()]
    return list(dict.fromkeys(cleaned))[:15]


def _normalize_page_themes(ranges: list[PageThemeRange]) -> list[dict[str, Any]]:
    cleaned: list[dict[str, Any]] = []
    for idx, item in enumerate(ranges):
        theme_id = item.theme_id.strip()
        if not theme_id:
            continue
        cleaned.append(
            {
                "id": item.id.strip() or f"range-{idx + 1}",
                "start_page": int(item.start_page),
                "end_page": int(item.end_page),
                "theme_id": theme_id,
                "label": item.label.strip(),
            }
        )
    cleaned.sort(key=lambda r: (r["start_page"], r["end_page"]))
    return cleaned


def create_book(db: Session, owner_id: uuid.UUID, payload: BookCreateRequest) -> Book:
    title = payload.title.strip()
    if not title:
        raise BadRequest("Book title cannot be empty")
    book = Book(
        owner_id=owner_id,
        title=title,
        description=payload.description.strip(),
        genre=payload.genre.strip(),
        cover_url=payload.cover_url.strip(),
        tags=_normalize_tags(payload.tags),
        font_family=payload.font_family.strip() or "Lora",
        book_size=payload.book_size.strip() or "5.5 x 8.5",
        page_themes=_normalize_page_themes(payload.page_themes),
        status="draft",
    )
    db.add(book)
    db.commit()
    db.refresh(book)
    return book


def list_my_books(db: Session, owner_id: uuid.UUID) -> list[Book]:
    stmt = (
        select(Book)
        .where(Book.owner_id == owner_id)
        .order_by(Book.updated_at.desc())
    )
    books = list(db.scalars(stmt).all())
    if books:
        book_ids = [b.id for b in books]
        rows = db.execute(
            select(
                Review.book_id,
                func.avg(Review.rating),
                func.count(Review.id),
            )
            .where(Review.book_id.in_(book_ids))
            .group_by(Review.book_id)
        ).all()
        ratings_map = {
            b_id: (
                round(float(avg_val), 2) if avg_val is not None else None,
                int(cnt),
            )
            for b_id, avg_val, cnt in rows
        }
        for b in books:
            avg_val, cnt = ratings_map.get(b.id, (None, 0))
            setattr(b, "average_rating", avg_val)
            setattr(b, "review_count", cnt)
    return books


def get_my_book(db: Session, book_id: uuid.UUID, owner_id: uuid.UUID) -> Book:
    return _get_owned_book(db, book_id, owner_id, with_chapters=True)


def update_book(
    db: Session, book_id: uuid.UUID, owner_id: uuid.UUID, payload: BookUpdateRequest
) -> Book:
    book = _get_owned_book(db, book_id, owner_id)
    _ensure_editable(book)

    if payload.title is not None:
        title = payload.title.strip()
        if not title:
            raise BadRequest("Book title cannot be empty")
        book.title = title
    if payload.description is not None:
        book.description = payload.description.strip()
    if payload.genre is not None:
        book.genre = payload.genre.strip()
    if payload.cover_url is not None:
        book.cover_url = payload.cover_url.strip()
    if payload.tags is not None:
        book.tags = _normalize_tags(payload.tags)
    if payload.font_family is not None:
        book.font_family = payload.font_family.strip() or "Lora"
    if payload.book_size is not None:
        book.book_size = payload.book_size.strip() or "5.5 x 8.5"
    if payload.page_themes is not None:
        book.page_themes = _normalize_page_themes(payload.page_themes)

    db.commit()
    db.refresh(book)
    return book


def delete_book(
    db: Session, book_id: uuid.UUID, owner_id: uuid.UUID, *, is_admin: bool = False
) -> None:
    if is_admin:
        book = db.get(Book, book_id)
        if book is None:
            raise NotFound("Book not found")
    else:
        book = _get_owned_book(db, book_id, owner_id)
        _ensure_editable(book)
    db.delete(book)
    db.commit()


def delete_book_with_password(
    db: Session, book_id: uuid.UUID, owner: User, password: str
) -> None:
    if not verify_password(password, owner.password_hash):
        raise Unauthorized("Incorrect password")
    book = _get_owned_book(db, book_id, owner.id)
    db.delete(book)
    db.commit()


def create_chapter(
    db: Session, book_id: uuid.UUID, owner_id: uuid.UUID, payload: ChapterCreateRequest
) -> Chapter:
    book = _get_owned_book(db, book_id, owner_id)
    _ensure_editable(book)

    title = payload.title.strip()
    if not title:
        raise BadRequest("Chapter title cannot be empty")

    max_pos = db.scalar(
        select(func.coalesce(func.max(Chapter.position), 0)).where(
            Chapter.book_id == book.id
        )
    )
    content = payload.content if payload.content is not None else dict(EMPTY_TIPTAP_DOC)
    chapter = Chapter(
        book_id=book.id,
        title=title,
        position=int(max_pos or 0) + 1,
        content=content,
        word_count=compute_word_count(content),
    )
    db.add(chapter)
    db.commit()
    db.refresh(chapter)
    return chapter


def update_chapter_title(
    db: Session,
    chapter_id: uuid.UUID,
    owner_id: uuid.UUID,
    payload: ChapterUpdateRequest,
) -> Chapter:
    chapter, book = _get_owned_chapter(db, chapter_id, owner_id)
    _ensure_editable(book)

    title = payload.title.strip()
    if not title:
        raise BadRequest("Chapter title cannot be empty")
    chapter.title = title
    db.commit()
    db.refresh(chapter)
    return chapter


def update_chapter_content(
    db: Session,
    chapter_id: uuid.UUID,
    owner_id: uuid.UUID,
    payload: ChapterContentUpdateRequest,
) -> Chapter:
    chapter, book = _get_owned_chapter(db, chapter_id, owner_id)
    _ensure_editable(book)

    serialized_size = len(
        json.dumps(payload.content, separators=(",", ":")).encode("utf-8")
    )
    if serialized_size > MAX_CHAPTER_CONTENT_BYTES:
        raise BadRequest("Chapter content exceeds maximum allowed size of 1 MB")

    chapter.content = payload.content
    chapter.word_count = compute_word_count(payload.content)
    chapter.updated_at = datetime.now(UTC)
    db.commit()
    db.refresh(chapter)
    return chapter


def reorder_chapters(
    db: Session,
    book_id: uuid.UUID,
    owner_id: uuid.UUID,
    payload: ChapterReorderRequest,
) -> list[Chapter]:
    book = _get_owned_book(db, book_id, owner_id, with_chapters=True)
    _ensure_editable(book)

    existing_by_id = {ch.id: ch for ch in book.chapters}
    requested_ids = payload.chapter_ids

    if (
        len(requested_ids) != len(existing_by_id)
        or len(set(requested_ids)) != len(requested_ids)
        or set(requested_ids) != set(existing_by_id.keys())
    ):
        raise BadRequest("chapter_ids must contain every chapter of the book exactly once")

    for index, ch_id in enumerate(requested_ids, start=1):
        existing_by_id[ch_id].position = index

    db.commit()
    return [existing_by_id[ch_id] for ch_id in requested_ids]


def delete_chapter(
    db: Session, chapter_id: uuid.UUID, owner_id: uuid.UUID
) -> None:
    chapter, book = _get_owned_chapter(db, chapter_id, owner_id)
    _ensure_editable(book)

    book_id = book.id
    db.delete(chapter)
    db.flush()

    remaining = list(
        db.scalars(
            select(Chapter)
            .where(Chapter.book_id == book_id)
            .order_by(Chapter.position.asc())
        ).all()
    )
    for index, ch in enumerate(remaining, start=1):
        ch.position = index

    db.commit()
