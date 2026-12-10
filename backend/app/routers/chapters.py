import uuid

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.chapter import (
    ChapterAutosaveOut,
    ChapterContentUpdateRequest,
    ChapterCreateRequest,
    ChapterOut,
    ChapterReorderRequest,
    ChapterUpdateRequest,
)
from app.services import book_service

router = APIRouter(tags=["chapters"])


@router.post(
    "/books/{book_id}/chapters",
    response_model=ChapterOut,
    status_code=status.HTTP_201_CREATED,
)
def create_chapter(
    book_id: uuid.UUID,
    payload: ChapterCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ChapterOut:
    chapter = book_service.create_chapter(db, book_id, current_user.id, payload)
    return ChapterOut.model_validate(chapter)


@router.patch("/books/{book_id}/chapters/reorder", response_model=list[ChapterOut])
def reorder_chapters(
    book_id: uuid.UUID,
    payload: ChapterReorderRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ChapterOut]:
    chapters = book_service.reorder_chapters(db, book_id, current_user.id, payload)
    return [ChapterOut.model_validate(ch) for ch in chapters]


@router.patch("/chapters/{chapter_id}", response_model=ChapterOut)
def update_chapter(
    chapter_id: uuid.UUID,
    payload: ChapterUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ChapterOut:
    chapter = book_service.update_chapter_title(
        db, chapter_id, current_user.id, payload
    )
    return ChapterOut.model_validate(chapter)


@router.put("/chapters/{chapter_id}/content", response_model=ChapterAutosaveOut)
def update_chapter_content(
    chapter_id: uuid.UUID,
    payload: ChapterContentUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ChapterAutosaveOut:
    chapter = book_service.update_chapter_content(
        db, chapter_id, current_user.id, payload
    )
    return ChapterAutosaveOut.model_validate(chapter)


@router.delete("/chapters/{chapter_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_chapter(
    chapter_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    book_service.delete_chapter(db, chapter_id, current_user.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
