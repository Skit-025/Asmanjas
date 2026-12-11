import uuid

from fastapi import APIRouter, Body, Depends, Query, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_admin
from app.db.session import get_db
from app.models.publication import PublicationRequest
from app.models.user import User
from app.schemas.publication import (
    AdminAttentionCountOut,
    CoverChangeApproveRequest,
    CoverChangeRejectRequest,
    CoverChangeRequestOut,
    CoverChangeSubmitRequest,
    PaginatedPendingPublicationsOut,
    PendingCoverChangeItemOut,
    PendingThemeChangeItemOut,
    PublicationDetailOut,
    PublicationRejectRequest,
    PublicationRequestOut,
    PublicationSubmitRequest,
    PublishedEditionOut,
    ThemeChangeRejectRequest,
    ThemeChangeRequestOut,
    ThemeChangeSubmitRequest,
    TranslationJobOut,
    TranslationJobStartRequest,
)
from app.services import (
    audiobook_service,
    entitlement_service,
    publishing_service,
    translation_service,
)

router = APIRouter(tags=["publishing"])


@router.post(
    "/books/{book_id}/submit",
    response_model=PublicationRequestOut,
    status_code=status.HTTP_201_CREATED,
)
def submit_book(
    book_id: uuid.UUID,
    payload: PublicationSubmitRequest | None = Body(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PublicationRequestOut:
    req = publishing_service.submit_book_for_review(
        db,
        book_id,
        current_user.id,
        author_note=payload.author_note if payload else "",
        audiobook_enabled=payload.audiobook_enabled if payload else False,
        audiobook_voice_id=payload.audiobook_voice_id if payload else "female_narrator",
        audiobook_language=payload.audiobook_language if payload else "en",
        publish_as_audiobook_only=payload.publish_as_audiobook_only if payload else False,
        bg_music_track_id=payload.bg_music_track_id if payload else None,
        bg_music_source=payload.bg_music_source if payload else "",
        bg_music_title=payload.bg_music_title if payload else "",
        bg_music_volume=payload.bg_music_volume if payload else 0.25,
    )
    return PublicationRequestOut.model_validate(req)


@router.post(
    "/books/{book_id}/translation-jobs",
    response_model=TranslationJobOut,
    status_code=status.HTTP_201_CREATED,
)
async def start_translation_job(
    book_id: uuid.UUID,
    payload: TranslationJobStartRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TranslationJobOut:
    entitlement_service.require_pro_or_admin(db, current_user)
    job = translation_service.start_translation_publish_job(
        db,
        book_id=book_id,
        user_id=current_user.id,
        target_language=payload.target_language,
        publish_mode=payload.publish_mode,
        include_book=payload.include_book,
        audiobook_scope=payload.audiobook_scope,
        original_voice_id=payload.original_voice_id,
        hindi_audio_enabled=payload.hindi_audio_enabled,
        hindi_voice_id=payload.hindi_voice_id,
        author_note=payload.author_note,
        bg_music_track_id=payload.bg_music_track_id,
        bg_music_source=payload.bg_music_source,
        bg_music_title=payload.bg_music_title,
        bg_music_volume=payload.bg_music_volume,
    )
    return TranslationJobOut.model_validate(job)


@router.get(
    "/books/{book_id}/translation-jobs",
    response_model=list[TranslationJobOut],
)
def list_translation_jobs(
    book_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[TranslationJobOut]:
    jobs = translation_service.list_book_translation_jobs(
        db, book_id=book_id, user_id=current_user.id
    )
    return [TranslationJobOut.model_validate(j) for j in jobs]


@router.post(
    "/translation-jobs/{job_id}/pause",
    response_model=TranslationJobOut,
)
def pause_translation_job(
    job_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TranslationJobOut:
    entitlement_service.require_pro_or_admin(db, current_user)
    job = translation_service.pause_translation_job(
        db, job_id=job_id, user_id=current_user.id
    )
    return TranslationJobOut.model_validate(job)


@router.post(
    "/translation-jobs/{job_id}/resume",
    response_model=TranslationJobOut,
)
async def resume_translation_job(
    job_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TranslationJobOut:
    entitlement_service.require_pro_or_admin(db, current_user)
    job = translation_service.resume_translation_job(
        db, job_id=job_id, user_id=current_user.id
    )
    return TranslationJobOut.model_validate(job)


@router.delete(
    "/translation-jobs/{job_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_translation_job(
    job_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    entitlement_service.require_pro_or_admin(db, current_user)
    translation_service.delete_translation_job(
        db, job_id=job_id, user_id=current_user.id
    )


@router.get(
    "/admin/publications/pending",
    response_model=PaginatedPendingPublicationsOut,
)
def list_pending(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> PaginatedPendingPublicationsOut:
    return publishing_service.list_pending_publications(db, page=page, page_size=page_size)


@router.get(
    "/admin/publications/{request_id}",
    response_model=PublicationDetailOut,
)
def get_publication(
    request_id: uuid.UUID,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> PublicationDetailOut:
    return publishing_service.get_publication_detail(db, request_id)


class AdminApproveOverrideRequest(BaseModel):
    audiobook_enabled: bool | None = None
    audiobook_voice_id: str | None = Field(default=None, max_length=80)
    audiobook_language: str | None = Field(default=None, max_length=40)
    cover_url: str | None = Field(default=None, max_length=500)
    bg_music_volume: float | None = Field(default=None, ge=0.0, le=1.0)


@router.get("/admin/publications/{request_id}/bg-music")
def stream_admin_publication_bg_music(
    request_id: uuid.UUID,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> FileResponse:
    from app.core.errors import NotFound
    from app.services import music_service

    req = db.get(PublicationRequest, request_id)
    if req is None or not req.bg_music_track_id:
        raise NotFound("No background music configured for this publication request.")
    from app.models.book import Book

    book = db.get(Book, req.book_id)
    owner_id = book.owner_id if book else req.submitted_by
    source = "admin" if req.bg_music_source == "admin" else "user"
    path, media_type = music_service.resolve_signed_media(
        db,
        source=source,
        track_id=req.bg_music_track_id,
        token_user_id=owner_id,
        kind="audio",
    )
    return FileResponse(path=str(path), media_type=media_type)


@router.post(
    "/admin/publications/{request_id}/approve",
    response_model=PublishedEditionOut,
)
async def approve_publication(
    request_id: uuid.UUID,
    payload: AdminApproveOverrideRequest | None = Body(default=None),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> PublishedEditionOut:
    edition = publishing_service.approve_publication(
        db,
        request_id,
        admin.id,
        cover_url_override=payload.cover_url if payload else None,
    )
    req = db.get(PublicationRequest, request_id)
    if req is not None:
        enabled = (
            payload.audiobook_enabled
            if payload and payload.audiobook_enabled is not None
            else req.audiobook_enabled
        )
        admin_overrode = bool(
            payload
            and (
                (payload.audiobook_enabled is not None and payload.audiobook_enabled != req.audiobook_enabled)
                or (payload.audiobook_voice_id is not None and payload.audiobook_voice_id != req.audiobook_voice_id)
            )
        )
        voice_id = (
            (payload.audiobook_voice_id if payload and payload.audiobook_voice_id else req.audiobook_voice_id)
            or "female_narrator"
        )
        language = (
            (payload.audiobook_language if payload and payload.audiobook_language else req.audiobook_language)
            or getattr(edition, "language", "en")
            or "en"
        )
        if language == "hi" and voice_id not in ("mihika", "kathan"):
            voice_id = "mihika"
        if enabled:
            try:
                await audiobook_service.generate_audiobook_for_edition(
                    db,
                    edition=edition,
                    voice_id=voice_id,
                    language=language,
                    voice_choice_by="admin" if admin_overrode else "author",
                    bg_music_track_id=req.bg_music_track_id,
                    bg_music_source=req.bg_music_source,
                    bg_music_title=req.bg_music_title,
                    bg_music_volume=(
                        payload.bg_music_volume
                        if payload and payload.bg_music_volume is not None
                        else req.bg_music_volume
                    ),
                )
            except Exception:
                # Never fail publication approval if TTS engine/weights are unavailable
                pass
    return PublishedEditionOut.model_validate(edition)


@router.post(
    "/admin/publications/{request_id}/reject",
    response_model=PublicationRequestOut,
)
def reject_publication(
    request_id: uuid.UUID,
    payload: PublicationRejectRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> PublicationRequestOut:
    req = publishing_service.reject_publication(db, request_id, admin.id, payload)
    return PublicationRequestOut.model_validate(req)


@router.post(
    "/books/{book_id}/theme-change-request",
    response_model=ThemeChangeRequestOut,
    status_code=status.HTTP_201_CREATED,
)
def submit_theme_change(
    book_id: uuid.UUID,
    payload: ThemeChangeSubmitRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ThemeChangeRequestOut:
    req = publishing_service.submit_theme_change_request(
        db, book_id, current_user.id, payload.page_themes
    )
    return ThemeChangeRequestOut.model_validate(req)


@router.get(
    "/admin/theme-changes/pending",
    response_model=list[PendingThemeChangeItemOut],
)
def list_pending_theme_changes(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[PendingThemeChangeItemOut]:
    return publishing_service.list_pending_theme_changes(db)


@router.post(
    "/admin/theme-changes/{request_id}/approve",
    response_model=ThemeChangeRequestOut,
)
def approve_theme_change(
    request_id: uuid.UUID,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ThemeChangeRequestOut:
    req = publishing_service.approve_theme_change(db, request_id, admin.id)
    return ThemeChangeRequestOut.model_validate(req)


@router.post(
    "/admin/theme-changes/{request_id}/reject",
    response_model=ThemeChangeRequestOut,
)
def reject_theme_change(
    request_id: uuid.UUID,
    payload: ThemeChangeRejectRequest | None = Body(default=None),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ThemeChangeRequestOut:
    req = publishing_service.reject_theme_change(
        db, request_id, admin.id, reason=payload.reason if payload else ""
    )
    return ThemeChangeRequestOut.model_validate(req)


@router.get(
    "/admin/attention-count",
    response_model=AdminAttentionCountOut,
)
def get_admin_attention_count(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminAttentionCountOut:
    return publishing_service.get_admin_attention_counts(db)


@router.post(
    "/books/{book_id}/cover-change-request",
    response_model=CoverChangeRequestOut,
    status_code=status.HTTP_201_CREATED,
)
def submit_cover_change(
    book_id: uuid.UUID,
    payload: CoverChangeSubmitRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CoverChangeRequestOut:
    req = publishing_service.submit_cover_change_request(
        db, book_id, current_user.id, payload.proposed_cover_url
    )
    return CoverChangeRequestOut.model_validate(req)


@router.get(
    "/admin/cover-changes/pending",
    response_model=list[PendingCoverChangeItemOut],
)
def list_pending_cover_changes(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[PendingCoverChangeItemOut]:
    return publishing_service.list_pending_cover_changes(db)


@router.post(
    "/admin/cover-changes/{request_id}/approve",
    response_model=CoverChangeRequestOut,
)
def approve_cover_change(
    request_id: uuid.UUID,
    payload: CoverChangeApproveRequest | None = Body(default=None),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> CoverChangeRequestOut:
    req = publishing_service.approve_cover_change(
        db,
        request_id,
        admin.id,
        cover_url_override=payload.cover_url if payload else None,
    )
    return CoverChangeRequestOut.model_validate(req)


@router.post(
    "/admin/cover-changes/{request_id}/reject",
    response_model=CoverChangeRequestOut,
)
def reject_cover_change(
    request_id: uuid.UUID,
    payload: CoverChangeRejectRequest | None = Body(default=None),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> CoverChangeRequestOut:
    req = publishing_service.reject_cover_change(
        db, request_id, admin.id, reason=payload.reason if payload else ""
    )
    return CoverChangeRequestOut.model_validate(req)
