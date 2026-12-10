import uuid
from datetime import datetime
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, Response, UploadFile, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.core.errors import BadRequest, NotFound
from app.core.tts_provider import (
    REVERB_VOICE_OPTIONS,
    synthesize_cloned_speech,
    synthesize_speech,
)
from app.db.session import get_db
from app.models.book import Book
from app.models.user import User
from app.routers.exports import _optional_user_id
from app.services import audiobook_service

router = APIRouter(prefix="/audiobooks", tags=["audiobooks"])


class AudiobookGenerateRequest(BaseModel):
    book_id: uuid.UUID
    voice_id: str = Field(default="alloy", max_length=80)
    language: str = Field(default="en", max_length=40)


class AudiobookChapterOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    chapter_number: int
    title: str
    duration_seconds: int
    content: dict | None = None


class AudiobookOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    book_id: uuid.UUID
    owner_id: uuid.UUID | None = None
    title: str
    author_name: str
    voice_id: str
    voice_choice_by: str = "author"
    language: str
    status: str
    error_message: str | None
    total_duration_seconds: int
    is_public: bool
    average_rating: float | None = None
    rating_count: int = 0
    my_rating: int | None = None
    my_sentiment: str | None = None
    cover_url: str = ""
    genre: str = ""
    description: str = ""
    tags: list[str] = []
    pregen_progress: float = 100.0
    pregen_done: int = 0
    pregen_total: int = 0
    bg_music_track_id: uuid.UUID | None = None
    bg_music_source: str = ""
    bg_music_title: str = ""
    bg_music_volume: float = 0.25
    created_at: datetime


class AudiobookDetailOut(AudiobookOut):
    chapters: list[AudiobookChapterOut] = []


class AudiobookRateRequest(BaseModel):
    rating: int = Field(ge=1, le=5)
    feedback_text: str = Field(default="", max_length=1000)


class AudiobookRatingOut(BaseModel):
    audiobook_id: uuid.UUID
    average_rating: float | None
    rating_count: int
    my_rating: int
    sentiment: str


class AudiobookRecommendationOut(BaseModel):
    audiobook: AudiobookOut
    genre: str = ""
    reason: str = ""


class BookListeningCloneOut(BaseModel):
    audiobook: AudiobookOut
    clone_session_id: str
    expires_at: datetime


class PlaybackProgressRequest(BaseModel):
    chapter_number: int = Field(ge=1)
    position_seconds: float = Field(ge=0.0)


class VoiceOptionOut(BaseModel):
    id: str
    label: str
    preset: str


class CloneSessionOut(BaseModel):
    clone_session_id: str
    expires_at: datetime
    chapter_number: int


class BookListeningConfigRequest(BaseModel):
    voice_id: str = Field(default="female_narrator", max_length=80)
    language: str = Field(default="en", max_length=40)
    bg_music_track_id: uuid.UUID | None = None
    bg_music_source: str = Field(default="", max_length=16)
    bg_music_title: str = Field(default="", max_length=160)
    bg_music_volume: float = Field(default=0.25, ge=0.0, le=1.0)


@router.post("/books/{book_id}/listening", response_model=AudiobookOut)
async def enable_or_update_book_listening(
    book_id: uuid.UUID,
    payload: BookListeningConfigRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AudiobookOut:
    ab = await audiobook_service.set_book_listening(
        db,
        book_id=book_id,
        actor=current_user,
        voice_id=payload.voice_id,
        language=payload.language,
        bg_music_track_id=payload.bg_music_track_id,
        bg_music_source=payload.bg_music_source,
        bg_music_title=payload.bg_music_title,
        bg_music_volume=payload.bg_music_volume,
    )
    return AudiobookOut.model_validate(ab)


@router.post("/books/{book_id}/listening-clone", response_model=BookListeningCloneOut)
async def enable_book_listening_with_clone(
    book_id: uuid.UUID,
    ref_text: str = Form(..., min_length=1, max_length=1000),
    language: str = Form("en"),
    ref_audio: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BookListeningCloneOut:
    raw = await ref_audio.read()
    if len(raw) > 15 * 1024 * 1024:
        raise BadRequest("Voice sample must be 15 MB or smaller.")
    ext = Path(ref_audio.filename or "sample.wav").suffix or ".wav"
    ab = await audiobook_service.set_book_listening(
        db,
        book_id=book_id,
        actor=current_user,
        voice_id="female_narrator",
        language=language,
    )
    session_id, expires_at = await audiobook_service.create_ephemeral_clone_session(
        db,
        audiobook_id=ab.id,
        chapter_number=1,
        ref_audio_bytes=raw,
        ref_ext=ext,
        ref_text=ref_text,
        language=language,
        viewer_id=current_user.id,
    )
    return BookListeningCloneOut(
        audiobook=AudiobookOut.model_validate(ab),
        clone_session_id=session_id,
        expires_at=expires_at,
    )


@router.delete(
    "/books/{book_id}/listening", status_code=status.HTTP_204_NO_CONTENT
)
def disable_book_listening(
    book_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    audiobook_service.disable_book_listening(db, book_id=book_id, actor=current_user)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/voices", response_model=list[VoiceOptionOut])
def list_voice_options() -> list[VoiceOptionOut]:
    return [VoiceOptionOut(**v) for v in REVERB_VOICE_OPTIONS]


def _attach_rating_stats(
    db: Session,
    items: list[AudiobookOut],
    viewer_id: uuid.UUID | None = None,
) -> list[AudiobookOut]:
    stats = audiobook_service.get_audiobook_rating_stats(
        db, [it.id for it in items], viewer_id
    )
    book_ids = list({it.book_id for it in items})
    books_by_id: dict[uuid.UUID, Book] = {}
    if book_ids:
        for b in db.query(Book).filter(Book.id.in_(book_ids)).all():
            books_by_id[b.id] = b
    for it in items:
        avg_r, cnt_r, my_r, my_s = stats.get(it.id, (None, 0, None, None))
        it.average_rating = avg_r
        it.rating_count = cnt_r
        it.my_rating = my_r
        it.my_sentiment = my_s
        it.pregen_progress = audiobook_service.get_pregen_progress(it.id, it.status)
        done_c, total_c = audiobook_service.get_pregen_counts(it.id, it.status)
        it.pregen_done = done_c
        it.pregen_total = total_c
        b = books_by_id.get(it.book_id)
        if b is not None:
            it.cover_url = b.cover_url or ""
            it.genre = b.genre or ""
            it.description = b.description or ""
            it.tags = list(b.tags or [])
    return items


def _build_chapter_outs(db: Session, ab, chapters) -> list[AudiobookChapterOut]:
    content_map = audiobook_service.get_chapter_contents_map(db, ab)
    outs: list[AudiobookChapterOut] = []
    for c in chapters:
        co = AudiobookChapterOut.model_validate(c)
        co.content = content_map.get(c.chapter_number)
        outs.append(co)
    return outs


@router.get("/by-book/{book_id}", response_model=AudiobookDetailOut | None)
def get_by_book(
    book_id: uuid.UUID,
    viewer_id: uuid.UUID | None = Depends(_optional_user_id),
    db: Session = Depends(get_db),
) -> AudiobookDetailOut | None:
    found = audiobook_service.get_public_audiobook_by_book(db, book_id)
    if found is None:
        return None
    ab, chapters = found
    out = AudiobookDetailOut.model_validate(ab)
    out.chapters = _build_chapter_outs(db, ab, chapters)
    _attach_rating_stats(db, [out], viewer_id)
    return out


@router.post("/preview")
async def preview_narration(
    text: str = Form(..., min_length=1, max_length=1500),
    voice_id: str = Form("female_narrator"),
    language: str = Form("en"),
    ref_text: str = Form(""),
    ref_audio: UploadFile | None = File(None),
    _current_user: User = Depends(get_current_user),
) -> Response:
    if ref_audio is not None:
        raw = await ref_audio.read()
        if len(raw) > 15 * 1024 * 1024:
            raise BadRequest("Voice sample must be 15 MB or smaller.")
        ext = Path(ref_audio.filename or "sample.wav").suffix or ".wav"
        chunk = await synthesize_cloned_speech(
            text.strip(),
            ref_audio_bytes=raw,
            ref_ext=ext,
            ref_text=ref_text,
            language=language,
        )
        return Response(content=chunk.audio_bytes, media_type=chunk.content_type)

    chunk = await synthesize_speech(
        text.strip(), voice_id=voice_id, language=language
    )
    return Response(content=chunk.audio_bytes, media_type=chunk.content_type)


@router.get("/clone-progress/{progress_id}")
def get_clone_progress(progress_id: str) -> dict[str, object]:
    return audiobook_service.get_clone_progress(progress_id)


@router.post("/{audiobook_id}/clone-session", response_model=CloneSessionOut)
async def create_clone_session(
    audiobook_id: uuid.UUID,
    chapter_number: int = Form(1, ge=1),
    page_index: int | None = Form(None),
    text: str = Form(""),
    ref_text: str = Form(..., min_length=1, max_length=1000),
    language: str = Form("en"),
    progress_id: str = Form(""),
    ref_audio: UploadFile = File(...),
    viewer_id: uuid.UUID | None = Depends(_optional_user_id),
    db: Session = Depends(get_db),
) -> CloneSessionOut:
    raw = await ref_audio.read()
    if len(raw) > 15 * 1024 * 1024:
        raise BadRequest("Voice sample must be 15 MB or smaller.")
    ext = Path(ref_audio.filename or "sample.wav").suffix or ".wav"
    session_id, expires_at = await audiobook_service.create_ephemeral_clone_session(
        db,
        audiobook_id=audiobook_id,
        chapter_number=chapter_number,
        ref_audio_bytes=raw,
        ref_ext=ext,
        ref_text=ref_text,
        language=language,
        viewer_id=viewer_id,
        page_index=page_index,
        custom_text=text,
        progress_id=progress_id or None,
    )
    return CloneSessionOut(
        clone_session_id=session_id,
        expires_at=expires_at,
        chapter_number=chapter_number,
    )


class PageAudioRequest(BaseModel):
    chapter_number: int = Field(ge=1)
    page_index: int = Field(ge=0)
    text: str = Field(default="", max_length=8000)
    voice_id: str | None = None
    clone_session_id: str | None = None
    progress_id: str | None = None


@router.post("/{audiobook_id}/page-audio")
async def synthesize_page_audio(
    audiobook_id: uuid.UUID,
    payload: PageAudioRequest,
    viewer_id: uuid.UUID | None = Depends(_optional_user_id),
    db: Session = Depends(get_db),
) -> Response:
    audio_bytes, media_type = await audiobook_service.get_or_synthesize_page_audio(
        db,
        audiobook_id=audiobook_id,
        chapter_number=payload.chapter_number,
        page_index=payload.page_index,
        text=payload.text,
        viewer_id=viewer_id,
        voice_id=payload.voice_id,
        clone_session_id=payload.clone_session_id,
        progress_id=payload.progress_id,
    )
    return Response(content=audio_bytes, media_type=media_type)


@router.get("", response_model=list[AudiobookOut])
def list_public(
    viewer_id: uuid.UUID | None = Depends(_optional_user_id),
    db: Session = Depends(get_db),
) -> list[AudiobookOut]:
    items = [
        AudiobookOut.model_validate(a)
        for a in audiobook_service.list_public_audiobooks(db)
    ]
    return _attach_rating_stats(db, items, viewer_id)


@router.post("/{audiobook_id}/rate", response_model=AudiobookRatingOut)
def rate_audiobook(
    audiobook_id: uuid.UUID,
    payload: AudiobookRateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AudiobookRatingOut:
    row = audiobook_service.rate_audiobook(
        db,
        user_id=current_user.id,
        audiobook_id=audiobook_id,
        rating=payload.rating,
        feedback_text=payload.feedback_text,
    )
    stats = audiobook_service.get_audiobook_rating_stats(
        db, [audiobook_id], current_user.id
    )
    avg_r, cnt_r, _, _ = stats.get(audiobook_id, (float(row.rating), 1, row.rating, row.sentiment))
    return AudiobookRatingOut(
        audiobook_id=audiobook_id,
        average_rating=avg_r,
        rating_count=cnt_r,
        my_rating=row.rating,
        sentiment=row.sentiment,
    )


@router.get(
    "/{audiobook_id}/recommendations",
    response_model=list[AudiobookRecommendationOut],
)
def get_audiobook_recommendations(
    audiobook_id: uuid.UUID,
    sentiment: str | None = None,
    viewer_id: uuid.UUID | None = Depends(_optional_user_id),
    db: Session = Depends(get_db),
) -> list[AudiobookRecommendationOut]:
    recs = audiobook_service.recommend_next_audiobooks(
        db,
        audiobook_id=audiobook_id,
        user_id=viewer_id,
        sentiment=sentiment,
    )
    out: list[AudiobookRecommendationOut] = []
    for r in recs:
        ab_out = AudiobookOut.model_validate(r["audiobook"])
        ab_out.average_rating = r["average_rating"]  # type: ignore[assignment]
        ab_out.rating_count = r["rating_count"]  # type: ignore[assignment]
        ab_out.my_rating = r["my_rating"]  # type: ignore[assignment]
        ab_out.my_sentiment = r["my_sentiment"]  # type: ignore[assignment]
        out.append(
            AudiobookRecommendationOut(
                audiobook=ab_out,
                genre=str(r["genre"]),
                reason=str(r["reason"]),
            )
        )
    return out


@router.get("/my", response_model=list[AudiobookOut])
def list_mine(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[AudiobookOut]:
    return [
        AudiobookOut.model_validate(a)
        for a in audiobook_service.list_my_audiobooks(db, current_user.id)
    ]


@router.post(
    "/generate",
    response_model=AudiobookOut,
    status_code=status.HTTP_201_CREATED,
)
async def generate(
    payload: AudiobookGenerateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AudiobookOut:
    ab = await audiobook_service.generate_audiobook(
        db,
        book_id=payload.book_id,
        user=current_user,
        voice_id=payload.voice_id,
        language=payload.language,
    )
    return AudiobookOut.model_validate(ab)


@router.get("/{audiobook_id}", response_model=AudiobookDetailOut)
def get_detail(
    audiobook_id: uuid.UUID,
    viewer_id: uuid.UUID | None = Depends(_optional_user_id),
    db: Session = Depends(get_db),
) -> AudiobookDetailOut:
    ab, chapters = audiobook_service.get_audiobook_detail(
        db, audiobook_id, viewer_id
    )
    out = AudiobookDetailOut.model_validate(ab)
    out.chapters = _build_chapter_outs(db, ab, chapters)
    _attach_rating_stats(db, [out], viewer_id)
    return out


@router.get("/{audiobook_id}/bg-music")
def stream_audiobook_bg_music(
    audiobook_id: uuid.UUID,
    viewer_id: uuid.UUID | None = Depends(_optional_user_id),
    db: Session = Depends(get_db),
) -> FileResponse:
    path, media_type = audiobook_service.resolve_bg_music_file(
        db, audiobook_id=audiobook_id, viewer_id=viewer_id
    )
    return FileResponse(path=str(path), media_type=media_type)


@router.get("/{audiobook_id}/chapters/{chapter_number}/audio")
async def stream_chapter_audio(
    audiobook_id: uuid.UUID,
    chapter_number: int,
    voice_id: str | None = None,
    clone_session_id: str | None = None,
    viewer_id: uuid.UUID | None = Depends(_optional_user_id),
    db: Session = Depends(get_db),
) -> Response:
    audio_bytes, media_type = await audiobook_service.get_chapter_audio_bytes(
        db,
        audiobook_id=audiobook_id,
        chapter_number=chapter_number,
        viewer_id=viewer_id,
        voice_id=voice_id,
        clone_session_id=clone_session_id,
    )
    return Response(content=audio_bytes, media_type=media_type)


@router.put("/{audiobook_id}/progress")
def save_playback_progress(
    audiobook_id: uuid.UUID,
    payload: PlaybackProgressRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    prog = audiobook_service.upsert_playback_progress(
        db,
        current_user.id,
        audiobook_id,
        payload.chapter_number,
        payload.position_seconds,
    )
    return {
        "audiobook_id": str(prog.audiobook_id),
        "chapter_number": prog.chapter_number,
        "position_seconds": prog.position_seconds,
    }
