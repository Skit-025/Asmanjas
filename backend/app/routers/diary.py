import uuid
from datetime import date

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.diary import (
    DiaryAutosaveOut,
    DiaryContentUpdateRequest,
    DiaryEntryCreateRequest,
    DiaryEntryOut,
    DiaryEntryUpdateRequest,
)
from app.services import diary_service

router = APIRouter(prefix="/diary", tags=["diary"])


@router.post("", response_model=DiaryEntryOut, status_code=status.HTTP_201_CREATED)
def create_entry(
    payload: DiaryEntryCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DiaryEntryOut:
    return diary_service.create_diary_entry(db, current_user.id, payload)


@router.get("", response_model=list[DiaryEntryOut])
def list_entries(
    q: str | None = None,
    tag: str | None = None,
    from_date: date | None = None,
    to_date: date | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[DiaryEntryOut]:
    return diary_service.list_diary_entries(
        db,
        current_user.id,
        q=q,
        tag=tag,
        from_date=from_date,
        to_date=to_date,
    )


@router.get("/{entry_id}", response_model=DiaryEntryOut)
def get_entry(
    entry_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DiaryEntryOut:
    return diary_service.get_diary_entry(db, entry_id, current_user.id)


@router.patch("/{entry_id}", response_model=DiaryEntryOut)
def update_entry(
    entry_id: uuid.UUID,
    payload: DiaryEntryUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DiaryEntryOut:
    return diary_service.update_diary_entry(db, entry_id, current_user.id, payload)


@router.put("/{entry_id}/content", response_model=DiaryAutosaveOut)
def autosave_entry_content(
    entry_id: uuid.UUID,
    payload: DiaryContentUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DiaryAutosaveOut:
    entry = diary_service.autosave_diary_content(
        db, entry_id, current_user.id, payload
    )
    return DiaryAutosaveOut(word_count=entry.word_count, updated_at=entry.updated_at)


@router.delete("/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_entry(
    entry_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    diary_service.delete_diary_entry(db, entry_id, current_user.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
