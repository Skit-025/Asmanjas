import uuid

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.reading import (
    BookmarkCreateRequest,
    BookmarkOut,
    FavouriteBookOut,
    ReadingHistoryItemOut,
    ReadingProgressOut,
    ReadingProgressUpdateRequest,
)
from app.services import reading_service

router = APIRouter(prefix="/reading", tags=["reading"])


@router.put("/progress", response_model=ReadingProgressOut)
def save_progress(
    payload: ReadingProgressUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReadingProgressOut:
    prog = reading_service.upsert_reading_progress(db, current_user.id, payload)
    return ReadingProgressOut.model_validate(prog)


@router.get("/progress/{book_id}", response_model=ReadingProgressOut | None)
def get_progress(
    book_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReadingProgressOut | None:
    prog = reading_service.get_reading_progress(db, current_user.id, book_id)
    return ReadingProgressOut.model_validate(prog) if prog else None


@router.get("/history", response_model=list[ReadingHistoryItemOut])
def get_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ReadingHistoryItemOut]:
    return reading_service.list_reading_history(db, current_user.id)


@router.post("/bookmarks", response_model=BookmarkOut, status_code=status.HTTP_201_CREATED)
def add_bookmark(
    payload: BookmarkCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BookmarkOut:
    bm = reading_service.create_bookmark(db, current_user.id, payload)
    return BookmarkOut.model_validate(bm)


@router.get("/bookmarks", response_model=list[BookmarkOut])
def get_bookmarks(
    book_id: uuid.UUID | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[BookmarkOut]:
    items = reading_service.list_bookmarks(db, current_user.id, book_id)
    return [BookmarkOut.model_validate(b) for b in items]


@router.delete("/bookmarks/{bookmark_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_bookmark(
    bookmark_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    reading_service.delete_bookmark(db, current_user.id, bookmark_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/favourites/{book_id}", response_model=FavouriteBookOut)
def add_favourite(
    book_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FavouriteBookOut:
    return reading_service.add_favourite(db, current_user.id, book_id)


@router.delete("/favourites/{book_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_favourite(
    book_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    reading_service.remove_favourite(db, current_user.id, book_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/favourites", response_model=list[FavouriteBookOut])
def list_favourites(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[FavouriteBookOut]:
    return reading_service.list_favourites(db, current_user.id)
