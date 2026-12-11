import json
import uuid
from datetime import UTC, date, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.encryption import decrypt_json, encrypt_json
from app.core.errors import BadRequest, NotFound
from app.models.chapter import EMPTY_TIPTAP_DOC
from app.models.diary import DiaryEntry
from app.schemas.diary import (
    DiaryContentUpdateRequest,
    DiaryEntryCreateRequest,
    DiaryEntryOut,
    DiaryEntryUpdateRequest,
)
from app.services.book_service import MAX_CHAPTER_CONTENT_BYTES, compute_word_count


def _extract_plain_text(node: Any) -> str:
    if not isinstance(node, dict):
        return ""
    parts: list[str] = []
    if isinstance(node.get("text"), str):
        parts.append(node["text"])
    for child in node.get("content", []) or []:
        parts.append(_extract_plain_text(child))
    return " ".join(p for p in parts if p)


def _normalize_tags(tags: list[str]) -> list[str]:
    seen: set[str] = set()
    result: list[str] = []
    for raw in tags:
        clean = raw.strip().lower()[:40]
        if clean and clean not in seen:
            seen.add(clean)
            result.append(clean)
    return result


def _to_out(entry: DiaryEntry, decrypted_content: dict[str, Any] | None = None) -> DiaryEntryOut:
    content = (
        decrypted_content
        if decrypted_content is not None
        else decrypt_json(entry.content_encrypted)
    )
    return DiaryEntryOut(
        id=entry.id,
        title=entry.title,
        entry_date=entry.entry_date,
        mood=entry.mood,
        tags=list(entry.tags or []),
        content=content,
        word_count=entry.word_count,
        created_at=entry.created_at,
        updated_at=entry.updated_at,
    )


def _get_owned_entry(
    db: Session, entry_id: uuid.UUID, user_id: uuid.UUID
) -> DiaryEntry:
    entry = db.scalar(
        select(DiaryEntry).where(
            DiaryEntry.id == entry_id,
            DiaryEntry.user_id == user_id,
        )
    )
    if entry is None:
        raise NotFound("Diary entry not found")
    return entry


def create_diary_entry(
    db: Session, user_id: uuid.UUID, payload: DiaryEntryCreateRequest
) -> DiaryEntryOut:
    content = payload.content if payload.content is not None else dict(EMPTY_TIPTAP_DOC)
    entry = DiaryEntry(
        user_id=user_id,
        title=payload.title.strip(),
        entry_date=payload.entry_date or datetime.now(UTC).date(),
        mood=payload.mood.strip(),
        tags=_normalize_tags(payload.tags),
        content_encrypted=encrypt_json(content),
        word_count=compute_word_count(content),
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return _to_out(entry, content)


def list_diary_entries(
    db: Session,
    user_id: uuid.UUID,
    *,
    q: str | None = None,
    tag: str | None = None,
    from_date: date | None = None,
    to_date: date | None = None,
) -> list[DiaryEntryOut]:
    stmt = select(DiaryEntry).where(DiaryEntry.user_id == user_id)
    if from_date is not None:
        stmt = stmt.where(DiaryEntry.entry_date >= from_date)
    if to_date is not None:
        stmt = stmt.where(DiaryEntry.entry_date <= to_date)
    stmt = stmt.order_by(DiaryEntry.entry_date.desc(), DiaryEntry.updated_at.desc())

    entries = list(db.scalars(stmt).all())
    tag_filter = tag.strip().lower() if tag and tag.strip() else None
    q_filter = q.strip().lower() if q and q.strip() else None

    results: list[DiaryEntryOut] = []
    for entry in entries:
        if tag_filter and tag_filter not in (entry.tags or []):
            continue
        decrypted = decrypt_json(entry.content_encrypted)
        if q_filter:
            haystack = (
                f"{entry.title} {entry.mood} {_extract_plain_text(decrypted)}"
            ).lower()
            if q_filter not in haystack:
                continue
        results.append(_to_out(entry, decrypted))
    return results


def get_diary_entry(
    db: Session, entry_id: uuid.UUID, user_id: uuid.UUID
) -> DiaryEntryOut:
    entry = _get_owned_entry(db, entry_id, user_id)
    return _to_out(entry)


def update_diary_entry(
    db: Session,
    entry_id: uuid.UUID,
    user_id: uuid.UUID,
    payload: DiaryEntryUpdateRequest,
) -> DiaryEntryOut:
    entry = _get_owned_entry(db, entry_id, user_id)
    decrypted: dict[str, Any] | None = None

    if payload.title is not None:
        entry.title = payload.title.strip()
    if payload.entry_date is not None:
        entry.entry_date = payload.entry_date
    if payload.mood is not None:
        entry.mood = payload.mood.strip()
    if payload.tags is not None:
        entry.tags = _normalize_tags(payload.tags)
    if payload.content is not None:
        serialized_size = len(
            json.dumps(payload.content, separators=(",", ":")).encode("utf-8")
        )
        if serialized_size > MAX_CHAPTER_CONTENT_BYTES:
            raise BadRequest("Diary entry exceeds maximum allowed size of 1 MB")
        entry.content_encrypted = encrypt_json(payload.content)
        entry.word_count = compute_word_count(payload.content)
        decrypted = payload.content

    entry.updated_at = datetime.now(UTC)
    db.commit()
    db.refresh(entry)
    return _to_out(entry, decrypted)


def autosave_diary_content(
    db: Session,
    entry_id: uuid.UUID,
    user_id: uuid.UUID,
    payload: DiaryContentUpdateRequest,
) -> DiaryEntry:
    entry = _get_owned_entry(db, entry_id, user_id)
    serialized_size = len(
        json.dumps(payload.content, separators=(",", ":")).encode("utf-8")
    )
    if serialized_size > MAX_CHAPTER_CONTENT_BYTES:
        raise BadRequest("Diary entry exceeds maximum allowed size of 1 MB")

    entry.content_encrypted = encrypt_json(payload.content)
    entry.word_count = compute_word_count(payload.content)
    entry.updated_at = datetime.now(UTC)
    db.commit()
    db.refresh(entry)
    return entry


def delete_diary_entry(
    db: Session, entry_id: uuid.UUID, user_id: uuid.UUID
) -> None:
    entry = _get_owned_entry(db, entry_id, user_id)
    db.delete(entry)
    db.commit()
