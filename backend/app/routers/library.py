import uuid
from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.library import (
    LibraryBookDetailOut,
    LibraryChapterContentOut,
    LibraryFacetsOut,
    PaginatedLibraryBooksOut,
)
from app.services import library_service

router = APIRouter(prefix="/library", tags=["library"])


@router.get("/facets", response_model=LibraryFacetsOut)
def get_facets(db: Session = Depends(get_db)) -> LibraryFacetsOut:
    return library_service.get_library_facets(db)


@router.get("/books", response_model=PaginatedLibraryBooksOut)
def list_books(
    q: str | None = None,
    genre: str | None = None,
    tag: str | None = None,
    sort: Literal["rating", "newest", "oldest", "title", "title_desc"] = "rating",
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    db: Session = Depends(get_db),
) -> PaginatedLibraryBooksOut:
    return library_service.list_library_books(
        db,
        q=q,
        genre=genre,
        tag=tag,
        sort=sort,
        page=page,
        page_size=page_size,
    )


@router.get("/books/{book_id}", response_model=LibraryBookDetailOut)
def get_book_detail(
    book_id: uuid.UUID,
    db: Session = Depends(get_db),
) -> LibraryBookDetailOut:
    return library_service.get_library_book_detail(db, book_id)


@router.get(
    "/books/{book_id}/chapters/{chapter_number}",
    response_model=LibraryChapterContentOut,
)
def get_book_chapter(
    book_id: uuid.UUID,
    chapter_number: int,
    db: Session = Depends(get_db),
) -> LibraryChapterContentOut:
    return library_service.get_library_chapter(db, book_id, chapter_number)
