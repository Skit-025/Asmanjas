import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.core.errors import BadRequest, Conflict, Forbidden, NotFound
from app.models.book import Book
from app.models.chapter import Chapter
from app.models.community import Report
from app.models.publication import (
    BookTranslationJob,
    CoverChangeRequest,
    PublicationRequest,
    PublishedEdition,
    ThemeChangeRequest,
)
from app.models.user import User
from app.schemas.book import PageThemeRange
from app.schemas.chapter import ChapterOut
from app.schemas.publication import (
    AdminAttentionCountOut,
    PaginatedPendingPublicationsOut,
    PendingCoverChangeItemOut,
    PendingPublicationItemOut,
    PendingThemeChangeItemOut,
    PublicationDetailOut,
    PublicationRejectRequest,
)
from app.services.book_service import EDITABLE_STATUSES, _normalize_page_themes
from app.services.community_service import create_notification


def _has_nonempty_content(chapter: Chapter) -> bool:
    if chapter.word_count > 0:
        return True
    nodes = chapter.content.get("content") if isinstance(chapter.content, dict) else None
    return bool(nodes)


def submit_book_for_review(
    db: Session,
    book_id: uuid.UUID,
    owner_id: uuid.UUID,
    author_note: str = "",
    audiobook_enabled: bool = False,
    audiobook_voice_id: str = "female_narrator",
    audiobook_language: str = "en",
    publish_as_audiobook_only: bool = False,
    bg_music_track_id: uuid.UUID | None = None,
    bg_music_source: str = "",
    bg_music_title: str = "",
    bg_music_volume: float = 0.25,
) -> PublicationRequest:
    book = db.scalar(
        select(Book)
        .where(Book.id == book_id, Book.owner_id == owner_id)
        .options(selectinload(Book.chapters))
        .with_for_update()
    )
    if book is None:
        raise NotFound("Book not found")

    if book.status not in EDITABLE_STATUSES:
        raise Conflict(f"Book cannot be submitted while status is '{book.status}'")

    if not book.chapters or not any(_has_nonempty_content(ch) for ch in book.chapters):
        raise BadRequest(
            "Book must have at least one chapter with content before submitting"
        )

    is_rejected_hindi = book.status == "rejected" and (
        book.language == "hi" or book.source_book_id is not None
    )
    if is_rejected_hindi:
        src_book = (
            db.get(Book, book.source_book_id) if book.source_book_id is not None else None
        )
        if src_book is not None:
            book.genre = src_book.genre
            book.cover_url = src_book.cover_url
            book.tags = list(src_book.tags or [])
            book.font_family = src_book.font_family
            book.book_size = src_book.book_size
            book.page_themes = list(src_book.page_themes or [])

        prev_hi_req = db.scalar(
            select(PublicationRequest)
            .where(PublicationRequest.book_id == book.id)
            .order_by(PublicationRequest.submitted_at.desc())
        )
        tjob = db.scalar(
            select(BookTranslationJob)
            .where(BookTranslationJob.translated_book_id == book.id)
            .order_by(BookTranslationJob.created_at.desc())
        )
        prev_src_req = (
            db.scalar(
                select(PublicationRequest)
                .where(PublicationRequest.book_id == book.source_book_id)
                .order_by(PublicationRequest.submitted_at.desc())
            )
            if book.source_book_id is not None
            else None
        )

        if prev_hi_req is not None:
            author_note = author_note or prev_hi_req.author_note
            audiobook_enabled = prev_hi_req.audiobook_enabled
            audiobook_voice_id = prev_hi_req.audiobook_voice_id
            audiobook_language = prev_hi_req.audiobook_language or "hi"
            publish_as_audiobook_only = prev_hi_req.publish_as_audiobook_only
            bg_music_track_id = prev_hi_req.bg_music_track_id
            bg_music_source = prev_hi_req.bg_music_source
            bg_music_title = prev_hi_req.bg_music_title
            bg_music_volume = prev_hi_req.bg_music_volume
        elif tjob is not None:
            author_note = author_note or tjob.author_note
            audiobook_enabled = bool(tjob.hindi_audio_enabled)
            audiobook_voice_id = tjob.hindi_voice_id or "hi-IN-SwaraNeural"
            audiobook_language = "hi"
            publish_as_audiobook_only = not bool(tjob.include_book)
            bg_music_track_id = tjob.bg_music_track_id
            bg_music_source = tjob.bg_music_source
            bg_music_title = tjob.bg_music_title
            bg_music_volume = tjob.bg_music_volume
        elif prev_src_req is not None:
            author_note = author_note or prev_src_req.author_note
            audiobook_enabled = prev_src_req.audiobook_enabled
            audiobook_language = "hi"
            publish_as_audiobook_only = prev_src_req.publish_as_audiobook_only
            bg_music_track_id = prev_src_req.bg_music_track_id
            bg_music_source = prev_src_req.bg_music_source
            bg_music_title = prev_src_req.bg_music_title
            bg_music_volume = prev_src_req.bg_music_volume

    book.status = "pending_review"
    book.rejection_reason = None

    pub_request = PublicationRequest(
        book_id=book.id,
        submitted_by=owner_id,
        status="pending",
        author_note=author_note.strip(),
        audiobook_enabled=audiobook_enabled,
        audiobook_voice_id=(audiobook_voice_id or "female_narrator").strip()[:80],
        audiobook_language=(audiobook_language or "en").strip()[:40],
        publish_as_audiobook_only=publish_as_audiobook_only,
        bg_music_track_id=bg_music_track_id,
        bg_music_source=(bg_music_source or "").strip()[:16],
        bg_music_title=(bg_music_title or "").strip()[:160],
        bg_music_volume=max(0.0, min(1.0, float(bg_music_volume))),
    )
    db.add(pub_request)
    db.commit()
    db.refresh(pub_request)
    return pub_request


def list_pending_publications(
    db: Session, page: int = 1, page_size: int = 20
) -> PaginatedPendingPublicationsOut:
    total = db.scalar(
        select(func.count(PublicationRequest.id)).where(
            PublicationRequest.status == "pending"
        )
    )
    offset = (page - 1) * page_size
    rows = db.execute(
        select(PublicationRequest, Book, User)
        .join(Book, PublicationRequest.book_id == Book.id)
        .join(User, PublicationRequest.submitted_by == User.id)
        .where(PublicationRequest.status == "pending")
        .order_by(PublicationRequest.submitted_at.asc())
        .offset(offset)
        .limit(page_size)
    ).all()

    items = [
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
        for req, book, author in rows
    ]
    return PaginatedPendingPublicationsOut(
        items=items,
        total=int(total or 0),
        page=page,
        page_size=page_size,
    )


def get_publication_detail(
    db: Session, request_id: uuid.UUID
) -> PublicationDetailOut:
    row = db.execute(
        select(PublicationRequest, Book, User)
        .join(Book, PublicationRequest.book_id == Book.id)
        .join(User, PublicationRequest.submitted_by == User.id)
        .where(PublicationRequest.id == request_id)
        .options(selectinload(Book.chapters))
    ).first()
    if row is None:
        raise NotFound("Publication request not found")

    req, book, author = row
    return PublicationDetailOut(
        id=req.id,
        book_id=book.id,
        status=req.status,
        reason=req.reason,
        author_note=req.author_note,
        audiobook_enabled=req.audiobook_enabled,
        audiobook_voice_id=req.audiobook_voice_id,
        audiobook_language=req.audiobook_language,
        bg_music_track_id=req.bg_music_track_id,
        bg_music_source=req.bg_music_source,
        bg_music_title=req.bg_music_title,
        bg_music_volume=req.bg_music_volume,
        submitted_at=req.submitted_at,
        reviewed_at=req.reviewed_at,
        author_id=author.id,
        author_name=author.name,
        title=book.title,
        description=book.description,
        genre=book.genre,
        cover_url=book.cover_url,
        chapters=[ChapterOut.model_validate(ch) for ch in book.chapters],
    )


def _build_snapshot(book: Book, author: User, version: int) -> dict[str, Any]:
    return {
        "book_id": str(book.id),
        "title": book.title,
        "description": book.description,
        "genre": book.genre,
        "cover_url": book.cover_url,
        "tags": list(book.tags or []),
        "font_family": book.font_family or "Lora",
        "book_size": book.book_size or "5.5 x 8.5",
        "page_themes": list(book.page_themes or []),
        "author_id": str(author.id),
        "author_name": author.name,
        "version": version,
        "chapters": [
            {
                "id": str(ch.id),
                "position": ch.position,
                "title": ch.title,
                "content": ch.content,
                "word_count": ch.word_count,
            }
            for ch in book.chapters
        ],
    }


def approve_publication(
    db: Session,
    request_id: uuid.UUID,
    admin_user_id: uuid.UUID,
    cover_url_override: str | None = None,
) -> PublishedEdition:
    req = db.scalar(
        select(PublicationRequest)
        .where(PublicationRequest.id == request_id)
        .with_for_update()
    )
    if req is None:
        raise NotFound("Publication request not found")

    if req.status != "pending":
        raise Conflict("Publication request has already been reviewed")

    book = db.scalar(
        select(Book)
        .where(Book.id == req.book_id)
        .options(selectinload(Book.chapters))
        .with_for_update()
    )
    if book is None:
        raise NotFound("Book not found")

    if book.status != "pending_review":
        raise Conflict(f"Book cannot be approved while status is '{book.status}'")

    author = db.get(User, book.owner_id)
    if author is None:
        raise NotFound("Author not found")

    if cover_url_override is not None and cover_url_override.strip():
        book.cover_url = cover_url_override.strip()

    max_version = db.scalar(
        select(func.coalesce(func.max(PublishedEdition.version), 0)).where(
            PublishedEdition.book_id == book.id
        )
    )
    next_version = int(max_version or 0) + 1
    snapshot = _build_snapshot(book, author, next_version)

    approved_at = datetime.now(UTC)

    edition = PublishedEdition(
        book_id=book.id,
        request_id=req.id,
        version=next_version,
        snapshot=snapshot,
        author_name=author.name,
        genre=book.genre,
        title=book.title,
        cover_url=book.cover_url,
        tags=list(book.tags or []),
        font_family=book.font_family or "Lora",
        book_size=book.book_size or "5.5 x 8.5",
        page_themes=list(book.page_themes or []),
        language=book.language or "en",
        is_audiobook_only=bool(req.publish_as_audiobook_only),
        published_at=approved_at,
    )
    db.add(edition)

    book.status = "published"
    book.rejection_reason = None
    req.status = "approved"
    req.reviewed_by = admin_user_id
    req.reviewed_at = approved_at

    create_notification(
        db,
        user_id=book.owner_id,
        kind="publication_approved",
        title=f"Your book '{book.title}' was published!",
        link=f"/library/{book.id}",
    )

    db.commit()
    db.refresh(edition)
    return edition


def reject_publication(
    db: Session,
    request_id: uuid.UUID,
    admin_user_id: uuid.UUID,
    payload: PublicationRejectRequest,
) -> PublicationRequest:
    reason = payload.reason.strip()
    if not reason:
        raise BadRequest("Rejection reason is required")

    req = db.scalar(
        select(PublicationRequest)
        .where(PublicationRequest.id == request_id)
        .with_for_update()
    )
    if req is None:
        raise NotFound("Publication request not found")

    if req.status != "pending":
        raise Conflict("Publication request has already been reviewed")

    book = db.scalar(
        select(Book).where(Book.id == req.book_id).with_for_update()
    )
    if book is None:
        raise NotFound("Book not found")

    req.status = "rejected"
    req.reason = reason
    req.reviewed_by = admin_user_id
    req.reviewed_at = datetime.now(UTC)

    book.status = "rejected"
    book.rejection_reason = reason

    create_notification(
        db,
        user_id=book.owner_id,
        kind="publication_rejected",
        title=f"Revisions requested for '{book.title}'",
        body=reason[:160],
        link=f"/books/{book.id}/edit",
    )

    db.commit()
    db.refresh(req)
    return req


MAX_POST_PUBLISH_THEME_CHANGES = 2


def submit_theme_change_request(
    db: Session,
    book_id: uuid.UUID,
    user_id: uuid.UUID,
    page_themes: list[PageThemeRange],
) -> ThemeChangeRequest:
    book = db.scalar(select(Book).where(Book.id == book_id).with_for_update())
    if book is None or book.owner_id != user_id:
        raise NotFound("Book not found")
    if book.status != "published":
        raise Conflict("Only published books require an admin theme-change request")
    if int(book.theme_change_count or 0) >= MAX_POST_PUBLISH_THEME_CHANGES:
        raise Conflict(
            f"Maximum of {MAX_POST_PUBLISH_THEME_CHANGES} post-publication theme changes already used"
        )
    existing_pending = db.scalar(
        select(ThemeChangeRequest).where(
            ThemeChangeRequest.book_id == book.id,
            ThemeChangeRequest.status == "pending",
        )
    )
    if existing_pending is not None:
        raise Conflict("A theme change request is already pending admin review")

    normalized = _normalize_page_themes(page_themes)
    req = ThemeChangeRequest(
        book_id=book.id,
        submitted_by=user_id,
        proposed_themes=normalized,
        status="pending",
    )
    db.add(req)
    db.commit()
    db.refresh(req)
    return req


def list_pending_theme_changes(db: Session) -> list[PendingThemeChangeItemOut]:
    rows = db.execute(
        select(ThemeChangeRequest, Book, User)
        .join(Book, ThemeChangeRequest.book_id == Book.id)
        .join(User, ThemeChangeRequest.submitted_by == User.id)
        .where(ThemeChangeRequest.status == "pending")
        .order_by(ThemeChangeRequest.created_at.asc())
    ).all()
    return [
        PendingThemeChangeItemOut(
            request_id=req.id,
            book_id=book.id,
            title=book.title,
            genre=book.genre,
            author_id=user.id,
            author_name=user.name,
            theme_change_count=int(book.theme_change_count or 0),
            current_themes=list(book.page_themes or []),
            proposed_themes=list(req.proposed_themes or []),
            created_at=req.created_at,
        )
        for req, book, user in rows
    ]


def approve_theme_change(
    db: Session,
    request_id: uuid.UUID,
    admin_user_id: uuid.UUID,
) -> ThemeChangeRequest:
    req = db.scalar(
        select(ThemeChangeRequest)
        .where(ThemeChangeRequest.id == request_id)
        .with_for_update()
    )
    if req is None:
        raise NotFound("Theme change request not found")
    if req.status != "pending":
        raise Conflict("Theme change request has already been reviewed")

    book = db.scalar(select(Book).where(Book.id == req.book_id).with_for_update())
    if book is None:
        raise NotFound("Book not found")
    if int(book.theme_change_count or 0) >= MAX_POST_PUBLISH_THEME_CHANGES:
        raise Conflict("Maximum post-publication theme changes already used")

    new_themes = list(req.proposed_themes or [])
    book.page_themes = new_themes
    book.theme_change_count = int(book.theme_change_count or 0) + 1

    latest_edition = db.scalar(
        select(PublishedEdition)
        .where(PublishedEdition.book_id == book.id)
        .order_by(PublishedEdition.version.desc())
        .with_for_update()
    )
    if latest_edition is not None:
        latest_edition.page_themes = new_themes
        snap = dict(latest_edition.snapshot or {})
        snap["page_themes"] = new_themes
        latest_edition.snapshot = snap

    req.status = "approved"
    req.reviewed_by = admin_user_id
    req.reviewed_at = datetime.now(UTC)

    create_notification(
        db,
        user_id=book.owner_id,
        kind="theme_change_approved",
        title=f"Page theme update approved for '{book.title}'!",
        link=f"/library/{book.id}/read/1",
    )

    db.commit()
    db.refresh(req)
    return req


def reject_theme_change(
    db: Session,
    request_id: uuid.UUID,
    admin_user_id: uuid.UUID,
    reason: str = "",
) -> ThemeChangeRequest:
    req = db.scalar(
        select(ThemeChangeRequest)
        .where(ThemeChangeRequest.id == request_id)
        .with_for_update()
    )
    if req is None:
        raise NotFound("Theme change request not found")
    if req.status != "pending":
        raise Conflict("Theme change request has already been reviewed")

    book = db.get(Book, req.book_id)
    req.status = "rejected"
    req.reason = reason.strip() or None
    req.reviewed_by = admin_user_id
    req.reviewed_at = datetime.now(UTC)

    if book is not None:
        create_notification(
            db,
            user_id=book.owner_id,
            kind="theme_change_rejected",
            title=f"Page theme update declined for '{book.title}'",
            body=(reason.strip()[:160] if reason.strip() else None),
            link=f"/books/{book.id}/edit",
        )

    db.commit()
    db.refresh(req)
    return req


def get_admin_attention_counts(db: Session) -> AdminAttentionCountOut:
    pending_pubs = int(
        db.scalar(
            select(func.count(PublicationRequest.id)).where(
                PublicationRequest.status == "pending"
            )
        )
        or 0
    )
    pending_themes = int(
        db.scalar(
            select(func.count(ThemeChangeRequest.id)).where(
                ThemeChangeRequest.status == "pending"
            )
        )
        or 0
    )
    pending_covers = int(
        db.scalar(
            select(func.count(CoverChangeRequest.id)).where(
                CoverChangeRequest.status == "pending"
            )
        )
        or 0
    )
    pending_reports = int(
        db.scalar(
            select(func.count(Report.id)).where(Report.status == "pending")
        )
        or 0
    )
    return AdminAttentionCountOut(
        pending_publications=pending_pubs,
        pending_theme_changes=pending_themes,
        pending_cover_changes=pending_covers,
        pending_reports=pending_reports,
        total_pending=pending_pubs + pending_themes + pending_covers + pending_reports,
    )


def submit_cover_change_request(
    db: Session,
    book_id: uuid.UUID,
    user_id: uuid.UUID,
    proposed_cover_url: str,
) -> CoverChangeRequest:
    url = proposed_cover_url.strip()
    if not url:
        raise BadRequest("Cover URL cannot be empty")
    book = db.scalar(select(Book).where(Book.id == book_id).with_for_update())
    if book is None or book.owner_id != user_id:
        raise NotFound("Book not found")
    if book.status != "published":
        raise Conflict("Only published books require an admin cover-change request")
    existing_pending = db.scalar(
        select(CoverChangeRequest).where(
            CoverChangeRequest.book_id == book.id,
            CoverChangeRequest.status == "pending",
        )
    )
    if existing_pending is not None:
        raise Conflict("A cover change request is already pending admin review")

    req = CoverChangeRequest(
        book_id=book.id,
        submitted_by=user_id,
        proposed_cover_url=url,
        status="pending",
    )
    db.add(req)
    db.commit()
    db.refresh(req)
    return req


def list_pending_cover_changes(db: Session) -> list[PendingCoverChangeItemOut]:
    rows = db.execute(
        select(CoverChangeRequest, Book, User)
        .join(Book, CoverChangeRequest.book_id == Book.id)
        .join(User, CoverChangeRequest.submitted_by == User.id)
        .where(CoverChangeRequest.status == "pending")
        .order_by(CoverChangeRequest.created_at.asc())
    ).all()
    return [
        PendingCoverChangeItemOut(
            request_id=req.id,
            book_id=book.id,
            title=book.title,
            genre=book.genre,
            author_id=user.id,
            author_name=user.name,
            current_cover_url=book.cover_url or "",
            proposed_cover_url=req.proposed_cover_url,
            created_at=req.created_at,
        )
        for req, book, user in rows
    ]


def approve_cover_change(
    db: Session,
    request_id: uuid.UUID,
    admin_user_id: uuid.UUID,
    cover_url_override: str | None = None,
) -> CoverChangeRequest:
    req = db.scalar(
        select(CoverChangeRequest)
        .where(CoverChangeRequest.id == request_id)
        .with_for_update()
    )
    if req is None:
        raise NotFound("Cover change request not found")
    if req.status != "pending":
        raise Conflict("Cover change request has already been reviewed")

    book = db.scalar(select(Book).where(Book.id == req.book_id).with_for_update())
    if book is None:
        raise NotFound("Book not found")

    final_url = (
        cover_url_override.strip()
        if cover_url_override and cover_url_override.strip()
        else req.proposed_cover_url
    )
    book.cover_url = final_url

    latest_edition = db.scalar(
        select(PublishedEdition)
        .where(PublishedEdition.book_id == book.id)
        .order_by(PublishedEdition.version.desc())
        .with_for_update()
    )
    if latest_edition is not None:
        latest_edition.cover_url = final_url
        snap = dict(latest_edition.snapshot or {})
        snap["cover_url"] = final_url
        latest_edition.snapshot = snap

    req.status = "approved"
    req.reviewed_by = admin_user_id
    req.reviewed_at = datetime.now(UTC)

    create_notification(
        db,
        user_id=book.owner_id,
        kind="cover_change_approved",
        title=f"New cover approved & published for '{book.title}'!",
        link=f"/library/{book.id}",
    )

    db.commit()
    db.refresh(req)
    return req


def reject_cover_change(
    db: Session,
    request_id: uuid.UUID,
    admin_user_id: uuid.UUID,
    reason: str = "",
) -> CoverChangeRequest:
    req = db.scalar(
        select(CoverChangeRequest)
        .where(CoverChangeRequest.id == request_id)
        .with_for_update()
    )
    if req is None:
        raise NotFound("Cover change request not found")
    if req.status != "pending":
        raise Conflict("Cover change request has already been reviewed")

    book = db.get(Book, req.book_id)
    req.status = "rejected"
    req.reason = reason.strip() or None
    req.reviewed_by = admin_user_id
    req.reviewed_at = datetime.now(UTC)

    if book is not None:
        create_notification(
            db,
            user_id=book.owner_id,
            kind="cover_change_rejected",
            title=f"Cover update declined for '{book.title}'",
            body=(reason.strip()[:160] if reason.strip() else None),
            link=f"/books/{book.id}/edit",
        )

    db.commit()
    db.refresh(req)
    return req
