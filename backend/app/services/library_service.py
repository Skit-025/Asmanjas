import math
import uuid
from typing import Literal

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.errors import NotFound
from app.models.book import Book
from app.models.publication import PublishedEdition
from app.models.review import Review
from app.models.user import User
from app.schemas.library import (
    LibraryBookDetailOut,
    LibraryBookItemOut,
    LibraryChapterContentOut,
    LibraryChapterSummaryOut,
    LibraryFacetsOut,
    PaginatedLibraryBooksOut,
)
from app.schemas.user import PublicUserOut


def _latest_edition_subquery():
    """Return latest PublishedEdition.id per book_id."""
    ranked = (
        select(
            PublishedEdition.id.label("edition_id"),
            func.row_number()
            .over(
                partition_by=PublishedEdition.book_id,
                order_by=PublishedEdition.version.desc(),
            )
            .label("rn"),
        )
        .subquery()
    )
    return select(ranked.c.edition_id).where(ranked.c.rn == 1)


def _get_latest_edition(db: Session, book_id: uuid.UUID) -> PublishedEdition:
    edition = db.scalar(
        select(PublishedEdition)
        .where(PublishedEdition.book_id == book_id)
        .order_by(PublishedEdition.version.desc())
        .limit(1)
    )
    if edition is None:
        raise NotFound("Published book not found")
    return edition


def _estimate_pages(chapters: list[dict]) -> int:
    """Compute total book pages matching the 210 words/page reader pagination."""
    if not chapters:
        return 1
    first_page_budget = round(210 * 0.72)  # 151 words
    total_pages = 0
    for ch in chapters:
        wc = int(ch.get("word_count", 0))
        if wc <= first_page_budget:
            total_pages += 1
        else:
            total_pages += 1 + math.ceil((wc - first_page_budget) / 210)
    return max(1, total_pages)


def list_library_books(
    db: Session,
    *,
    q: str | None = None,
    genre: str | None = None,
    tag: str | None = None,
    sort: Literal["rating", "newest", "oldest", "title", "title_desc"] = "rating",
    page: int = 1,
    page_size: int = 20,
) -> PaginatedLibraryBooksOut:
    latest_ids = _latest_edition_subquery()
    filters = [
        PublishedEdition.id.in_(latest_ids),
        PublishedEdition.is_audiobook_only.is_(False),
    ]

    if q and q.strip():
        pattern = f"%{q.strip()}%"
        filters.append(
            or_(
                PublishedEdition.title.ilike(pattern),
                PublishedEdition.author_name.ilike(pattern),
            )
        )

    if genre and genre.strip():
        filters.append(func.lower(PublishedEdition.genre) == genre.strip().lower())

    if tag and tag.strip():
        filters.append(PublishedEdition.tags.contains([tag.strip().lower()]))

    total = db.scalar(select(func.count(PublishedEdition.id)).where(*filters))

    offset = (page - 1) * page_size
    if sort == "rating":
        rating_subq = (
            select(
                Review.book_id.label("book_id"),
                func.avg(Review.rating).label("avg_rating"),
                func.count(Review.id).label("rev_count"),
            )
            .group_by(Review.book_id)
            .subquery()
        )
        editions = list(
            db.scalars(
                select(PublishedEdition)
                .outerjoin(
                    rating_subq, PublishedEdition.book_id == rating_subq.c.book_id
                )
                .where(*filters)
                .order_by(
                    func.coalesce(rating_subq.c.avg_rating, 0).desc(),
                    func.coalesce(rating_subq.c.rev_count, 0).desc(),
                    PublishedEdition.published_at.desc(),
                    PublishedEdition.id.asc(),
                )
                .offset(offset)
                .limit(page_size)
            ).all()
        )
    else:
        sort_orders = {
            "newest": (PublishedEdition.published_at.desc(), PublishedEdition.id.desc()),
            "oldest": (PublishedEdition.published_at.asc(), PublishedEdition.id.asc()),
            "title": (func.lower(PublishedEdition.title).asc(), PublishedEdition.id.asc()),
            "title_desc": (func.lower(PublishedEdition.title).desc(), PublishedEdition.id.asc()),
        }
        order_clauses = sort_orders.get(
            sort, (PublishedEdition.published_at.desc(), PublishedEdition.id.desc())
        )
        editions = list(
            db.scalars(
                select(PublishedEdition)
                .where(*filters)
                .order_by(*order_clauses)
                .offset(offset)
                .limit(page_size)
            ).all()
        )

    book_ids = [ed.book_id for ed in editions]
    ratings_by_book: dict[uuid.UUID, tuple[float | None, int]] = {}
    lang_by_book: dict[uuid.UUID, str] = {}
    if book_ids:
        lang_rows = db.execute(
            select(Book.id, Book.language).where(Book.id.in_(book_ids))
        ).all()
        for b_id, lang in lang_rows:
            lang_by_book[b_id] = lang or "en"
        rating_rows = db.execute(
            select(
                Review.book_id,
                func.avg(Review.rating),
                func.count(Review.id),
            )
            .where(Review.book_id.in_(book_ids))
            .group_by(Review.book_id)
        ).all()
        for b_id, avg_val, cnt in rating_rows:
            ratings_by_book[b_id] = (
                round(float(avg_val), 2) if avg_val is not None else None,
                int(cnt),
            )

    items = [
        LibraryBookItemOut(
            id=ed.book_id,
            title=ed.title,
            author_id=uuid.UUID(ed.snapshot["author_id"]),
            author_name=ed.author_name,
            genre=ed.genre,
            description=str(ed.snapshot.get("description", "")),
            cover_url=ed.cover_url or "",
            tags=list(ed.tags or []),
            font_family=ed.font_family or "Lora",
            book_size=ed.book_size or "5.5 x 8.5",
            language=lang_by_book.get(ed.book_id, "en"),
            page_themes=list(ed.page_themes or []),
            estimated_pages=_estimate_pages(ed.snapshot.get("chapters", [])),
            version=ed.version,
            published_at=ed.published_at,
            average_rating=ratings_by_book.get(ed.book_id, (None, 0))[0],
            review_count=ratings_by_book.get(ed.book_id, (None, 0))[1],
        )
        for ed in editions
    ]

    return PaginatedLibraryBooksOut(
        items=items,
        total=int(total or 0),
        page=page,
        page_size=page_size,
    )


def get_library_book_detail(
    db: Session, book_id: uuid.UUID
) -> LibraryBookDetailOut:
    edition = _get_latest_edition(db, book_id)
    author_id = uuid.UUID(edition.snapshot["author_id"])
    author = db.get(User, author_id)
    if author is None:
        raise NotFound("Author not found")

    raw_chapters = edition.snapshot.get("chapters", [])
    chapters = [
        LibraryChapterSummaryOut(
            position=ch["position"],
            title=ch["title"],
            word_count=ch.get("word_count", 0),
        )
        for ch in raw_chapters
    ]

    rating_row = db.execute(
        select(func.avg(Review.rating), func.count(Review.id)).where(
            Review.book_id == edition.book_id
        )
    ).first()
    avg_rating = (
        round(float(rating_row[0]), 2)
        if rating_row is not None and rating_row[0] is not None
        else None
    )
    review_count = int(rating_row[1]) if rating_row is not None else 0

    return LibraryBookDetailOut(
        id=edition.book_id,
        title=edition.title,
        description=str(edition.snapshot.get("description", "")),
        genre=edition.genre,
        cover_url=edition.cover_url or "",
        tags=list(edition.tags or []),
        font_family=edition.font_family or "Lora",
        book_size=edition.book_size or "5.5 x 8.5",
        page_themes=list(edition.page_themes or []),
        estimated_pages=_estimate_pages(raw_chapters),
        version=edition.version,
        published_at=edition.published_at,
        author=PublicUserOut.model_validate(author),
        average_rating=avg_rating,
        review_count=review_count,
        chapters=chapters,
    )


def get_library_facets(db: Session) -> LibraryFacetsOut:
    latest_ids = _latest_edition_subquery()
    rows = db.execute(
        select(PublishedEdition.genre, PublishedEdition.tags).where(
            PublishedEdition.id.in_(latest_ids)
        )
    ).all()
    genres_set: set[str] = set()
    tags_set: set[str] = set()
    for g, t_list in rows:
        if g and g.strip():
            genres_set.add(g.strip())
        if isinstance(t_list, list):
            for t in t_list:
                if isinstance(t, str) and t.strip():
                    tags_set.add(t.strip().lower())
    return LibraryFacetsOut(
        genres=sorted(genres_set, key=str.lower),
        tags=sorted(tags_set, key=str.lower),
    )


def get_library_chapter(
    db: Session, book_id: uuid.UUID, chapter_number: int
) -> LibraryChapterContentOut:
    edition = _get_latest_edition(db, book_id)
    for ch in edition.snapshot.get("chapters", []):
        if ch.get("position") == chapter_number:
            return LibraryChapterContentOut(
                book_id=edition.book_id,
                book_title=edition.title,
                font_family=edition.font_family or "Lora",
                book_size=edition.book_size or "5.5 x 8.5",
                page_themes=list(edition.page_themes or []),
                position=ch["position"],
                title=ch["title"],
                content=ch["content"],
                word_count=ch.get("word_count", 0),
            )
    raise NotFound("Chapter not found")
