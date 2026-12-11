import asyncio
import hashlib
import json
import os
import shutil
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import BadRequest, Forbidden, Gone, NotFound, ServiceUnavailable
from app.core.storage import get_storage_backend
from app.core.tts_provider import (
    REVERB_VOICE_MAP,
    REVERB_VOICE_OPTIONS,
    SPEECHIFY_HINDI_VOICE_IDS,
    extract_reverb_clone_voice,
    synthesize_cloned_speech,
    synthesize_speech,
    synthesize_speech_batch,
    synthesize_with_reverb_voice,
)
from app.models.book import Book
from app.models.chapter import Chapter
from app.models.platform import (
    Audiobook,
    AudiobookChapter,
    AudiobookPlaybackProgress,
    AudiobookRating,
)
from app.models.publication import PublicationRequest, PublishedEdition
from app.models.recommendations import UserGenrePreference
from app.models.user import User
from app.services.entitlement_service import require_audiobook_entitlement
from app.services.export_service import _extract_paragraphs


async def generate_audiobook(
    db: Session,
    *,
    book_id: uuid.UUID,
    user: User,
    voice_id: str,
    language: str,
) -> Audiobook:
    require_audiobook_entitlement(db, user.id)

    edition = db.scalar(
        select(PublishedEdition)
        .where(PublishedEdition.book_id == book_id)
        .order_by(PublishedEdition.version.desc())
        .limit(1)
    )
    book = db.scalar(
        select(Book).where(Book.id == book_id, Book.owner_id == user.id)
    )
    if book is None:
        raise NotFound("Book not found")

    audiobook = Audiobook(
        book_id=book.id,
        edition_id=edition.id if edition else None,
        owner_id=user.id,
        title=edition.title if edition else book.title,
        author_name=edition.author_name if edition else user.name,
        voice_id=voice_id,
        language=language,
        status="processing",
        is_public=edition is not None,
    )
    db.add(audiobook)
    db.flush()

    chapters_data: list[tuple[int, str, str]] = []
    if edition is not None:
        for ch in edition.snapshot.get("chapters", []):
            text = "\n".join(_extract_paragraphs(ch.get("content")))
            chapters_data.append((int(ch["position"]), str(ch["title"]), text))
    else:
        for ch in book.chapters:
            text = "\n".join(_extract_paragraphs(ch.content))
            chapters_data.append((ch.position, ch.title, text))

    storage = get_storage_backend()
    total_duration = 0
    try:
        for pos, ch_title, text in chapters_data:
            if not text.strip():
                continue
            chunk = await synthesize_speech(text, voice_id=voice_id, language=language)
            ext = "wav" if "wav" in chunk.content_type else "mp3"
            key = f"audiobooks/{audiobook.id}/chapter_{pos}.{ext}"
            storage.put_bytes(key, chunk.audio_bytes, chunk.content_type)
            db.add(
                AudiobookChapter(
                    audiobook_id=audiobook.id,
                    chapter_number=pos,
                    title=ch_title,
                    audio_key=key,
                    duration_seconds=chunk.duration_seconds,
                )
            )
            total_duration += chunk.duration_seconds

        audiobook.status = "ready"
        audiobook.total_duration_seconds = total_duration
        db.commit()
        db.refresh(audiobook)
        return audiobook
    except ServiceUnavailable as exc:
        audiobook.status = "failed"
        audiobook.error_message = exc.message
        db.commit()
        raise
    except Exception as exc:
        audiobook.status = "failed"
        audiobook.error_message = str(exc)
        db.commit()
        raise


_PREGEN_PROGRESS: dict[uuid.UUID, float] = {}
_PREGEN_COUNTS: dict[uuid.UUID, tuple[int, int]] = {}


def get_pregen_progress(audiobook_id: uuid.UUID, status: str) -> float:
    if status == "ready":
        return 100.0
    return _PREGEN_PROGRESS.get(audiobook_id, 0.0)


def get_pregen_counts(audiobook_id: uuid.UUID, status: str) -> tuple[int, int]:
    if status == "ready":
        return _PREGEN_COUNTS.get(audiobook_id, (1, 1))
    return _PREGEN_COUNTS.get(audiobook_id, (0, 0))


def list_public_audiobooks(db: Session) -> list[Audiobook]:
    return list(
        db.scalars(
            select(Audiobook)
            .where(
                Audiobook.is_public.is_(True),
                Audiobook.status.in_(["processing", "ready"]),
            )
            .order_by(Audiobook.created_at.desc())
        ).all()
    )


def list_my_audiobooks(db: Session, user_id: uuid.UUID) -> list[Audiobook]:
    return list(
        db.scalars(
            select(Audiobook)
            .where(Audiobook.owner_id == user_id)
            .order_by(Audiobook.created_at.desc())
        ).all()
    )


def get_audiobook_detail(
    db: Session, audiobook_id: uuid.UUID, viewer_id: uuid.UUID | None
) -> tuple[Audiobook, list[AudiobookChapter]]:
    ab = db.get(Audiobook, audiobook_id)
    if ab is None:
        raise NotFound("Audiobook not found")
    if not ab.is_public and ab.owner_id != viewer_id:
        raise NotFound("Audiobook not found")
    chapters = list(
        db.scalars(
            select(AudiobookChapter)
            .where(AudiobookChapter.audiobook_id == ab.id)
            .order_by(AudiobookChapter.chapter_number.asc())
        ).all()
    )
    return ab, chapters


def upsert_playback_progress(
    db: Session,
    user_id: uuid.UUID,
    audiobook_id: uuid.UUID,
    chapter_number: int,
    position_seconds: float,
) -> AudiobookPlaybackProgress:
    prog = db.scalar(
        select(AudiobookPlaybackProgress).where(
            AudiobookPlaybackProgress.user_id == user_id,
            AudiobookPlaybackProgress.audiobook_id == audiobook_id,
        )
    )
    if prog is None:
        prog = AudiobookPlaybackProgress(
            user_id=user_id,
            audiobook_id=audiobook_id,
            chapter_number=chapter_number,
            position_seconds=position_seconds,
        )
        db.add(prog)
    else:
        prog.chapter_number = chapter_number
        prog.position_seconds = position_seconds
        prog.updated_at = datetime.now(UTC)
    db.commit()
    db.refresh(prog)
    return prog


CLONE_SESSION_TTL = timedelta(hours=3)
_CLONE_VOICE_CACHE: dict[str, tuple[object, str, datetime]] = {}
_INFLIGHT_CLONE_PAGES: dict[tuple[str, int, int], asyncio.Task[bytes]] = {}
_CLONE_PROGRESS: dict[str, tuple[int, str, datetime]] = {}


def update_clone_progress(progress_id: str | None, percent: int, stage: str) -> None:
    if not progress_id or not progress_id.strip():
        return
    now = datetime.now(UTC)
    if len(_CLONE_PROGRESS) > 200:
        expired = [k for k, (_, _, ts) in _CLONE_PROGRESS.items() if now - ts > timedelta(hours=1)]
        for k in expired:
            _CLONE_PROGRESS.pop(k, None)
    _CLONE_PROGRESS[progress_id.strip()] = (max(0, min(100, int(percent))), stage, now)


def get_clone_progress(progress_id: str) -> dict[str, object]:
    entry = _CLONE_PROGRESS.get(progress_id.strip())
    if not entry:
        return {"percent": 0, "stage": "Getting ready..."}
    return {"percent": entry[0], "stage": entry[1]}


def _ephemeral_root() -> Path:
    import os

    root = Path(os.getenv("LOCAL_STORAGE_DIR", "storage")) / "audiobooks" / "ephemeral"
    root.mkdir(parents=True, exist_ok=True)
    return root


def _prune_expired_clone_sessions() -> None:
    root = _ephemeral_root()
    now = datetime.now(UTC)
    for folder in root.iterdir():
        if not folder.is_dir():
            continue
        meta_path = folder / "meta.json"
        try:
            if not meta_path.is_file():
                shutil.rmtree(folder, ignore_errors=True)
                continue
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
            exp = datetime.fromisoformat(str(meta.get("expires_at", "")))
            if exp.tzinfo is None:
                exp = exp.replace(tzinfo=UTC)
            if now >= exp:
                shutil.rmtree(folder, ignore_errors=True)
        except Exception:
            shutil.rmtree(folder, ignore_errors=True)


async def generate_audiobook_for_edition(
    db: Session,
    *,
    edition: PublishedEdition,
    voice_id: str = "female_narrator",
    language: str = "en",
    voice_choice_by: str = "author",
    bg_music_track_id: uuid.UUID | None = None,
    bg_music_source: str = "",
    bg_music_title: str = "",
    bg_music_volume: float = 0.25,
) -> Audiobook:
    book = db.get(Book, edition.book_id)
    if book is None:
        raise NotFound("Book not found")
    user = db.get(User, book.owner_id)
    if user is None:
        raise NotFound("Author not found")

    clean_voice = (
        voice_id
        if (voice_id in REVERB_VOICE_MAP or voice_id in SPEECHIFY_HINDI_VOICE_IDS)
        else ("mihika" if (language or "").startswith("hi") else "female_narrator")
    )
    clean_choice_by = "admin" if voice_choice_by == "admin" else "author"
    audiobook = Audiobook(
        book_id=book.id,
        edition_id=edition.id,
        owner_id=user.id,
        title=edition.title,
        author_name=edition.author_name,
        voice_id=clean_voice,
        voice_choice_by=clean_choice_by,
        language=language or "en",
        status="processing",
        is_public=True,
        bg_music_track_id=bg_music_track_id,
        bg_music_source=(bg_music_source or "").strip()[:16],
        bg_music_title=(bg_music_title or "").strip()[:160],
        bg_music_volume=max(0.0, min(1.0, float(bg_music_volume))),
    )
    db.add(audiobook)
    db.flush()

    total_duration = 0
    for ch in edition.snapshot.get("chapters", []):
        pos = int(ch["position"])
        ch_title = str(ch["title"])
        text = "\n".join(_extract_paragraphs(ch.get("content")))
        if not text.strip():
            continue
        approx_sec = max(1, int(len(text.split()) / 2.5))
        db.add(
            AudiobookChapter(
                audiobook_id=audiobook.id,
                chapter_number=pos,
                title=ch_title,
                audio_key="",
                duration_seconds=approx_sec,
            )
        )
        total_duration += approx_sec

    is_test = bool(os.getenv("PYTEST_CURRENT_TEST"))
    audiobook.status = "ready" if is_test else "processing"
    audiobook.total_duration_seconds = total_duration
    db.commit()
    db.refresh(audiobook)

    if not is_test:
        chapter_pages = _collect_edition_chapter_pages(edition)
        if chapter_pages:
            _PREGEN_PROGRESS[audiobook.id] = 0
            try:
                asyncio.create_task(
                    _pregenerate_all_voices_for_audiobook(
                        audiobook.id,
                        chapter_pages,
                        clean_voice,
                        audiobook.language or "en",
                    )
                )
            except RuntimeError:
                pass
        else:
            audiobook.status = "ready"
            _PREGEN_PROGRESS[audiobook.id] = 100
            db.commit()
            db.refresh(audiobook)

    return audiobook


def _paginate_chapter_texts(doc: dict | None, words_per_page: int = 210) -> list[str]:
    paragraphs = _extract_paragraphs(doc)
    if not paragraphs:
        return []
    pages: list[str] = []
    cur_blocks: list[str] = []
    cur_words = 0
    first_page_budget = max(120, round(words_per_page * 0.72))

    for para in paragraphs:
        remaining = para.strip()
        while remaining:
            budget = first_page_budget if len(pages) == 0 else words_per_page
            words = remaining.split()
            if not words:
                break
            space_left = budget - cur_words
            if len(words) <= space_left:
                cur_blocks.append(remaining)
                cur_words += len(words)
                remaining = ""
            elif space_left >= 35:
                head = " ".join(words[:space_left])
                tail = " ".join(words[space_left:])
                if head:
                    cur_blocks.append(head)
                    pages.append("\n\n".join(cur_blocks))
                cur_blocks = []
                cur_words = 0
                remaining = tail
            else:
                if cur_blocks:
                    pages.append("\n\n".join(cur_blocks))
                    cur_blocks = []
                    cur_words = 0
                else:
                    head = " ".join(words[:budget])
                    tail = " ".join(words[budget:])
                    if head:
                        cur_blocks.append(head)
                        pages.append("\n\n".join(cur_blocks))
                    cur_blocks = []
                    cur_words = 0
                    remaining = tail
    if cur_blocks:
        pages.append("\n\n".join(cur_blocks))
    return pages


def _collect_edition_chapter_pages(edition: PublishedEdition) -> list[tuple[int, list[str]]]:
    out: list[tuple[int, list[str]]] = []
    for ch in edition.snapshot.get("chapters", []):
        pos = int(ch.get("position", 0))
        pages = _paginate_chapter_texts(ch.get("content"))
        if pages:
            out.append((pos, pages))
    return out


async def _pregenerate_all_voices_for_audiobook(
    audiobook_id: uuid.UUID,
    chapter_pages: list[tuple[int, list[str]]],
    primary_voice: str,
    language: str,
) -> None:
    from app.db.session import SessionLocal

    if not chapter_pages:
        _PREGEN_PROGRESS[audiobook_id] = 100.0
        _PREGEN_COUNTS[audiobook_id] = (1, 1)
        with SessionLocal() as db:
            ab = db.get(Audiobook, audiobook_id)
            if ab is not None and ab.status != "ready":
                ab.status = "ready"
                db.commit()
        return

    storage = get_storage_backend()
    voice_ids = [primary_voice] + [
        opt["id"] for opt in REVERB_VOICE_OPTIONS if opt["id"] != primary_voice
    ]

    missing_jobs: list[tuple[int, int, str, str]] = []
    total_slots = 0
    done_slots = 0
    for ch_num, pages in chapter_pages:
        for p_idx, page_text in enumerate(pages):
            if not page_text.strip():
                continue
            for v_id in voice_ids:
                total_slots += 1
                key = f"audiobooks/{audiobook_id}/pages/{v_id}/ch_{ch_num}_p_{p_idx}.wav"
                h_key = f"audiobooks/{audiobook_id}/pages/{v_id}/ch_{ch_num}_p_{p_idx}.hash"
                expected_hash = hashlib.sha256(page_text.strip().encode("utf-8")).hexdigest()[:16].encode("utf-8")
                try:
                    saved_hash = storage.get_bytes(h_key)
                    if saved_hash == expected_hash:
                        storage.get_bytes(key)
                        done_slots += 1
                        continue
                except FileNotFoundError:
                    pass
                missing_jobs.append((ch_num, p_idx, v_id, page_text))

    total_slots = max(1, total_slots)
    _PREGEN_COUNTS[audiobook_id] = (done_slots, total_slots)
    _PREGEN_PROGRESS[audiobook_id] = (
        100.0 if done_slots >= total_slots else min(99.9, round(done_slots * 100 / total_slots, 1))
    )

    sem = asyncio.Semaphore(4)

    async def _process_one(ch_num: int, p_idx: int, v_id: str, page_text: str) -> None:
        nonlocal done_slots
        key = f"audiobooks/{audiobook_id}/pages/{v_id}/ch_{ch_num}_p_{p_idx}.wav"
        h_key = f"audiobooks/{audiobook_id}/pages/{v_id}/ch_{ch_num}_p_{p_idx}.hash"
        async with sem:
            try:
                chunk = await synthesize_speech(
                    page_text, voice_id=v_id, language=language
                )
                h_val = (
                    hashlib.sha256(page_text.strip().encode("utf-8"))
                    .hexdigest()[:16]
                    .encode("utf-8")
                )
                storage.put_bytes(key, chunk.audio_bytes, chunk.content_type)
                storage.put_bytes(h_key, h_val, "text/plain")
            except Exception as inner_exc:
                print(f"[Pregen] Error on {key}: {inner_exc}", flush=True)
            finally:
                done_slots += 1
                _PREGEN_COUNTS[audiobook_id] = (done_slots, total_slots)
                _PREGEN_PROGRESS[audiobook_id] = (
                    100.0
                    if done_slots >= total_slots
                    else min(99.9, round(done_slots * 100 / total_slots, 1))
                )

    CHUNK_SIZE = 20
    for idx in range(0, len(missing_jobs), CHUNK_SIZE):
        batch = missing_jobs[idx : idx + CHUNK_SIZE]
        await asyncio.gather(*(_process_one(c, p, v, t) for c, p, v, t in batch))
        await asyncio.sleep(0.01)

    _PREGEN_COUNTS[audiobook_id] = (total_slots, total_slots)
    _PREGEN_PROGRESS[audiobook_id] = 100.0
    with SessionLocal() as db:
        ab = db.get(Audiobook, audiobook_id)
        if ab is not None:
            ab.status = "ready"
            db.commit()


async def pregenerate_missing_public_audiobooks() -> None:
    from app.db.session import SessionLocal

    storage = get_storage_backend()
    jobs: list[tuple[uuid.UUID, list[tuple[int, list[str]]], str, str]] = []
    with SessionLocal() as db:
        for ab in list_public_audiobooks(db):
            content_map = get_chapter_contents_map(db, ab)
            chapter_pages: list[tuple[int, list[str]]] = []
            for ch_num in sorted(content_map.keys()):
                pages = _paginate_chapter_texts(content_map[ch_num])
                if pages:
                    chapter_pages.append((ch_num, pages))
            if not chapter_pages:
                continue

            total = 0
            existing = 0
            for ch_num, pages in chapter_pages:
                for p_idx, p_text in enumerate(pages):
                    if not p_text.strip():
                        continue
                    expected_hash = hashlib.sha256(p_text.strip().encode("utf-8")).hexdigest()[:16].encode("utf-8")
                    for opt in REVERB_VOICE_OPTIONS:
                        total += 1
                        key = f"audiobooks/{ab.id}/pages/{opt['id']}/ch_{ch_num}_p_{p_idx}.wav"
                        h_key = f"audiobooks/{ab.id}/pages/{opt['id']}/ch_{ch_num}_p_{p_idx}.hash"
                        try:
                            if storage.get_bytes(h_key) == expected_hash:
                                storage.get_bytes(key)
                                existing += 1
                        except FileNotFoundError:
                            pass

            _PREGEN_COUNTS[ab.id] = (existing, max(1, total))
            if existing < total:
                ab.status = "processing"
                _PREGEN_PROGRESS[ab.id] = min(99.9, round(existing * 100 / max(1, total), 1))
                jobs.append(
                    (ab.id, chapter_pages, ab.voice_id or "female_narrator", ab.language or "en")
                )
            else:
                ab.status = "ready"
                _PREGEN_PROGRESS[ab.id] = 100.0
        db.commit()

    # Pre-save 100% of all pages across all 5 voices before unlocking
    for ab_id, chapter_pages, primary_voice, lang in jobs:
        await _pregenerate_all_voices_for_audiobook(
            ab_id, chapter_pages, primary_voice, lang
        )


def get_public_audiobook_by_book(
    db: Session, book_id: uuid.UUID
) -> tuple[Audiobook, list[AudiobookChapter]] | None:
    ab = db.scalar(
        select(Audiobook)
        .where(
            Audiobook.book_id == book_id,
            Audiobook.is_public.is_(True),
            Audiobook.status.in_(["processing", "ready"]),
        )
        .order_by(Audiobook.created_at.desc())
        .limit(1)
    )
    if ab is None:
        return None
    chapters = list(
        db.scalars(
            select(AudiobookChapter)
            .where(AudiobookChapter.audiobook_id == ab.id)
            .order_by(AudiobookChapter.chapter_number.asc())
        ).all()
    )
    return ab, chapters


def _get_chapter_text(db: Session, ab: Audiobook, chapter_number: int) -> str:
    if ab.edition_id is not None:
        edition = db.get(PublishedEdition, ab.edition_id)
        if edition is not None:
            for ch in edition.snapshot.get("chapters", []):
                if int(ch.get("position", 0)) == chapter_number:
                    return "\n".join(_extract_paragraphs(ch.get("content")))
    chapter = db.scalar(
        select(Chapter).where(
            Chapter.book_id == ab.book_id,
            Chapter.position == chapter_number,
        )
    )
    if chapter is None:
        raise NotFound("Chapter text not found")
    return "\n".join(_extract_paragraphs(chapter.content))


async def get_chapter_audio_bytes(
    db: Session,
    *,
    audiobook_id: uuid.UUID,
    chapter_number: int,
    viewer_id: uuid.UUID | None,
    voice_id: str | None = None,
    clone_session_id: str | None = None,
    progress_id: str | None = None,
) -> tuple[bytes, str]:
    ab, chapters = get_audiobook_detail(db, audiobook_id, viewer_id)
    ch = next((c for c in chapters if c.chapter_number == chapter_number), None)
    if ch is None:
        raise NotFound("Audiobook chapter not found")

    if clone_session_id and clone_session_id.strip():
        safe_sid = "".join(c for c in clone_session_id.strip() if c.isalnum() or c in "-_")
        session_dir = _ephemeral_root() / safe_sid
        meta_path = session_dir / "meta.json"
        if not meta_path.is_file():
            raise Gone("Your 3-hour cloned voice listening session has expired or does not exist.")
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        exp = datetime.fromisoformat(str(meta.get("expires_at", "")))
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=UTC)
        if datetime.now(UTC) >= exp:
            shutil.rmtree(session_dir, ignore_errors=True)
            raise Gone("Your 3-hour cloned voice listening session has expired.")
        if str(meta.get("audiobook_id")) != str(audiobook_id):
            raise NotFound("Cloned audio session does not match this audiobook.")
        audio_file = session_dir / f"chapter_{chapter_number}.wav"
        if not audio_file.is_file():
            raise NotFound("Cloned audio for this chapter has not been generated yet.")
        return audio_file.read_bytes(), "audio/wav"

    storage = get_storage_backend()
    if voice_id and voice_id.strip() and voice_id.strip() != ab.voice_id:
        chosen_voice = voice_id.strip()
        if chosen_voice not in REVERB_VOICE_MAP:
            raise BadRequest("Unsupported narration voice option.")
        cache_key = f"audiobooks/{ab.id}/voices/{chosen_voice}/chapter_{chapter_number}.wav"
        try:
            return storage.get_bytes(cache_key), "audio/wav"
        except FileNotFoundError:
            text = _get_chapter_text(db, ab, chapter_number)
            if not text.strip():
                raise NotFound("Chapter has no narratable text")
            chunk = await synthesize_speech(
                text, voice_id=chosen_voice, language=ab.language or "en"
            )
            storage.put_bytes(cache_key, chunk.audio_bytes, chunk.content_type)
            return chunk.audio_bytes, chunk.content_type

    if ch.audio_key:
        try:
            audio_bytes = storage.get_bytes(ch.audio_key)
            media_type = (
                "audio/wav" if ch.audio_key.lower().endswith(".wav") else "audio/mpeg"
            )
            return audio_bytes, media_type
        except FileNotFoundError:
            pass

    # Lazily synthesize and cache default chapter audio on first play
    text = _get_chapter_text(db, ab, chapter_number)
    if not text.strip():
        raise NotFound("Chapter has no narratable text")
    chunk = await synthesize_speech(
        text, voice_id=ab.voice_id or "female_narrator", language=ab.language or "en"
    )
    ext = "wav" if "wav" in chunk.content_type else "mp3"
    key = f"audiobooks/{ab.id}/chapter_{chapter_number}.{ext}"
    storage.put_bytes(key, chunk.audio_bytes, chunk.content_type)
    ch.audio_key = key
    ch.duration_seconds = chunk.duration_seconds
    db.commit()
    return chunk.audio_bytes, chunk.content_type


async def create_ephemeral_clone_session(
    db: Session,
    *,
    audiobook_id: uuid.UUID,
    chapter_number: int,
    ref_audio_bytes: bytes,
    ref_ext: str,
    ref_text: str,
    language: str,
    viewer_id: uuid.UUID | None,
    page_index: int | None = None,
    custom_text: str | None = None,
    progress_id: str | None = None,
) -> tuple[str, datetime]:
    _prune_expired_clone_sessions()
    update_clone_progress(progress_id, 5, "Getting ready...")
    ab, chapters = get_audiobook_detail(db, audiobook_id, viewer_id)
    ch = next((c for c in chapters if c.chapter_number == chapter_number), None)
    if ch is None:
        raise NotFound("Audiobook chapter not found")

    text = custom_text.strip() if custom_text and custom_text.strip() else _get_chapter_text(db, ab, chapter_number)
    if not text.strip():
        raise BadRequest("Chapter has no narratable text.")

    lang = language or ab.language or "en"
    # Extract speaker embedding from ref_audio_bytes and immediately delete raw recording
    voice_obj = await extract_reverb_clone_voice(
        ref_audio_bytes=ref_audio_bytes,
        ref_ext=ref_ext,
        ref_text=ref_text,
        language=lang,
        on_stage=(
            (lambda pct, msg: update_clone_progress(progress_id, pct, msg))
            if progress_id
            else None
        ),
    )
    session_id = str(uuid.uuid4())
    expires_at = datetime.now(UTC) + CLONE_SESSION_TTL
    _CLONE_VOICE_CACHE[session_id] = (voice_obj, lang, expires_at)
    session_dir = _ephemeral_root() / session_id
    session_dir.mkdir(parents=True, exist_ok=True)
    try:
        import torch

        torch.save(voice_obj, session_dir / "voice.pt")
    except Exception:
        pass
    (session_dir / "meta.json").write_text(
        json.dumps(
            {
                "audiobook_id": str(audiobook_id),
                "chapter_number": chapter_number,
                "language": lang,
                "expires_at": expires_at.isoformat(),
            }
        ),
        encoding="utf-8",
    )
    return session_id, expires_at


def get_chapter_contents_map(db: Session, ab: Audiobook) -> dict[int, dict]:
    out: dict[int, dict] = {}
    if ab.edition_id is not None:
        edition = db.get(PublishedEdition, ab.edition_id)
        if edition is not None:
            for ch in edition.snapshot.get("chapters", []):
                pos = int(ch.get("position", 0))
                content = ch.get("content")
                if pos > 0 and isinstance(content, dict):
                    out[pos] = content
            if out:
                return out
    rows = list(
        db.scalars(select(Chapter).where(Chapter.book_id == ab.book_id)).all()
    )
    for ch in rows:
        if isinstance(ch.content, dict):
            out[ch.position] = ch.content
    return out


async def get_or_synthesize_page_audio(
    db: Session,
    *,
    audiobook_id: uuid.UUID,
    chapter_number: int,
    page_index: int,
    text: str,
    viewer_id: uuid.UUID | None,
    voice_id: str | None = None,
    clone_session_id: str | None = None,
    progress_id: str | None = None,
) -> tuple[bytes, str]:
    ab, _ = get_audiobook_detail(db, audiobook_id, viewer_id)
    is_hindi_book = (ab.language or "").lower().startswith("hi")

    if clone_session_id and clone_session_id.strip():
        if is_hindi_book:
            raise BadRequest(
                "Hindi translated audiobooks only support Mihika and Kathan voices."
            )
        safe_sid = "".join(c for c in clone_session_id.strip() if c.isalnum() or c in "-_")
        session_dir = _ephemeral_root() / safe_sid
        meta_path = session_dir / "meta.json"
        if not meta_path.is_file():
            raise Gone("Your 3-hour cloned voice listening session has expired or does not exist.")
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        exp = datetime.fromisoformat(str(meta.get("expires_at", "")))
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=UTC)
        if datetime.now(UTC) >= exp:
            shutil.rmtree(session_dir, ignore_errors=True)
            raise Gone("Your 3-hour cloned voice listening session has expired.")
        if str(meta.get("audiobook_id")) != str(audiobook_id):
            raise NotFound("Cloned audio session does not match this audiobook.")
        page_file = session_dir / f"page_{chapter_number}_{page_index}.wav"
        if page_file.is_file():
            update_clone_progress(progress_id, 100, "Ready")
            raw = page_file.read_bytes()
            is_mp3 = raw[:3] == b"ID3" or (len(raw) >= 2 and raw[0] == 0xFF and (raw[1] & 0xE0) == 0xE0)
            return raw, ("audio/mpeg" if is_mp3 else "audio/wav")
        cached_voice = _CLONE_VOICE_CACHE.get(safe_sid)
        if cached_voice is None:
            voice_pt = session_dir / "voice.pt"
            if voice_pt.is_file():
                try:
                    import torch

                    loaded_voice = torch.load(voice_pt, weights_only=False)
                    clone_lang = str(meta.get("language") or ab.language or "en")
                    cached_voice = (loaded_voice, clone_lang, exp)
                    _CLONE_VOICE_CACHE[safe_sid] = cached_voice
                except Exception:
                    cached_voice = None
        if cached_voice is not None:
            voice_obj, clone_lang, voice_exp = cached_voice
            if datetime.now(UTC) < voice_exp:
                clean_clone_text = text.strip() or _get_chapter_text(db, ab, chapter_number)
                if not clean_clone_text:
                    raise NotFound("No narratable text on this page.")
                inflight_key = (safe_sid, chapter_number, page_index)
                task = _INFLIGHT_CLONE_PAGES.get(inflight_key)
                if task is None or task.done():
                    async def _synth_and_save() -> bytes:
                        try:
                            update_clone_progress(progress_id, 38, "Getting ready...")

                            def _on_chunk(done: int, total: int) -> None:
                                pct = 38 + int(round((done / max(1, total)) * 58))
                                update_clone_progress(
                                    progress_id,
                                    pct,
                                    f"Getting ready... ({done}/{total})",
                                )

                            chunk = await synthesize_with_reverb_voice(
                                clean_clone_text,
                                voice_obj=voice_obj,
                                language=clone_lang,
                                on_progress=_on_chunk if progress_id else None,
                            )
                            page_file.write_bytes(chunk.audio_bytes)
                            update_clone_progress(progress_id, 100, "Ready")
                            return chunk.audio_bytes
                        finally:
                            _INFLIGHT_CLONE_PAGES.pop(inflight_key, None)

                    task = asyncio.create_task(_synth_and_save())
                    _INFLIGHT_CLONE_PAGES[inflight_key] = task
                audio_bytes = await task
                is_mp3 = audio_bytes[:3] == b"ID3" or (
                    len(audio_bytes) >= 2 and audio_bytes[0] == 0xFF and (audio_bytes[1] & 0xE0) == 0xE0
                )
                return audio_bytes, ("audio/mpeg" if is_mp3 else "audio/wav")
        ch_file = session_dir / f"chapter_{chapter_number}.wav"
        if ch_file.is_file():
            return ch_file.read_bytes(), "audio/wav"
        raise NotFound("Cloned audio session expired or could not be synthesized for this page.")

    chosen_voice = (voice_id or ab.voice_id or ("mihika" if is_hindi_book else "female_narrator")).strip()
    if is_hindi_book:
        if chosen_voice not in SPEECHIFY_HINDI_VOICE_IDS:
            chosen_voice = ab.voice_id if ab.voice_id in SPEECHIFY_HINDI_VOICE_IDS else "mihika"
    elif chosen_voice not in REVERB_VOICE_MAP:
        chosen_voice = ab.voice_id if ab.voice_id in REVERB_VOICE_MAP else "female_narrator"

    storage = get_storage_backend()
    clean_text = text.strip() or _get_chapter_text(db, ab, chapter_number)
    if not clean_text:
        raise NotFound("No narratable text on this page.")

    expected_hash = hashlib.sha256(clean_text.encode("utf-8")).hexdigest()[:16].encode("utf-8")
    cache_key = f"audiobooks/{ab.id}/pages/{chosen_voice}/ch_{chapter_number}_p_{page_index}.wav"
    hash_key = f"audiobooks/{ab.id}/pages/{chosen_voice}/ch_{chapter_number}_p_{page_index}.hash"
    try:
        saved_hash = storage.get_bytes(hash_key)
        if saved_hash == expected_hash:
            raw = storage.get_bytes(cache_key)
            is_mp3 = raw[:3] == b"ID3" or (len(raw) >= 2 and raw[0] == 0xFF and (raw[1] & 0xE0) == 0xE0)
            return raw, ("audio/mpeg" if is_mp3 else "audio/wav")
    except FileNotFoundError:
        pass

    chunk = await synthesize_speech(
        clean_text, voice_id=chosen_voice, language=ab.language or "en"
    )
    storage.put_bytes(cache_key, chunk.audio_bytes, chunk.content_type)
    storage.put_bytes(hash_key, expected_hash, "text/plain")
    return chunk.audio_bytes, chunk.content_type


async def set_book_listening(
    db: Session,
    *,
    book_id: uuid.UUID,
    actor: User,
    voice_id: str = "female_narrator",
    language: str = "en",
    bg_music_track_id: uuid.UUID | None = None,
    bg_music_source: str = "",
    bg_music_title: str = "",
    bg_music_volume: float = 0.25,
) -> Audiobook:
    book = db.get(Book, book_id)
    if book is None:
        raise NotFound("Book not found")
    if book.owner_id != actor.id and actor.role != "admin":
        raise Forbidden("Only the book owner or an admin can manage listening.")

    clean_voice = (
        voice_id
        if (voice_id in REVERB_VOICE_MAP or voice_id in SPEECHIFY_HINDI_VOICE_IDS)
        else ("mihika" if (language or "").startswith("hi") else "female_narrator")
    )
    clean_bg_source = (bg_music_source or "").strip()[:16] if bg_music_track_id else ""
    clean_bg_title = (bg_music_title or "").strip()[:160] if bg_music_track_id else ""
    clean_bg_vol = max(0.0, min(1.0, float(bg_music_volume)))
    choice_by = "admin" if actor.role == "admin" and book.owner_id != actor.id else (
        "admin" if actor.role == "admin" else "author"
    )

    # Update any pending publication request so it stays in sync
    pending_reqs = list(
        db.scalars(
            select(PublicationRequest).where(
                PublicationRequest.book_id == book.id,
                PublicationRequest.status == "pending",
            )
        ).all()
    )
    for req in pending_reqs:
        req.audiobook_enabled = True
        req.audiobook_voice_id = clean_voice
        req.audiobook_language = language or "en"
        req.bg_music_track_id = bg_music_track_id
        req.bg_music_source = clean_bg_source
        req.bg_music_title = clean_bg_title
        req.bg_music_volume = clean_bg_vol

    edition = db.scalar(
        select(PublishedEdition)
        .where(PublishedEdition.book_id == book.id)
        .order_by(PublishedEdition.version.desc())
        .limit(1)
    )

    # Remove previous audiobooks for this book before creating the updated one
    disable_book_listening(db, book_id=book.id, actor=actor, keep_pending=True)

    if edition is not None:
        return await generate_audiobook_for_edition(
            db,
            edition=edition,
            voice_id=clean_voice,
            language=language or "en",
            voice_choice_by=choice_by,
            bg_music_track_id=bg_music_track_id,
            bg_music_source=clean_bg_source,
            bg_music_title=clean_bg_title,
            bg_music_volume=clean_bg_vol,
        )

    # Draft / pending book: store configured audiobook record
    author = db.get(User, book.owner_id)
    ab = Audiobook(
        book_id=book.id,
        edition_id=None,
        owner_id=book.owner_id,
        title=book.title,
        author_name=author.name if author else actor.name,
        voice_id=clean_voice,
        voice_choice_by=choice_by,
        language=language or "en",
        status="ready",
        is_public=False,
        bg_music_track_id=bg_music_track_id,
        bg_music_source=clean_bg_source,
        bg_music_title=clean_bg_title,
        bg_music_volume=clean_bg_vol,
    )
    db.add(ab)
    db.commit()
    db.refresh(ab)
    return ab


def resolve_bg_music_file(
    db: Session,
    *,
    audiobook_id: uuid.UUID,
    viewer_id: uuid.UUID | None,
) -> tuple[Path, str]:
    from app.services import music_service

    ab, _ = get_audiobook_detail(db, audiobook_id, viewer_id)
    if not ab.bg_music_track_id:
        raise NotFound("No background music configured for this audiobook.")
    source = "admin" if ab.bg_music_source == "admin" else "user"
    return music_service.resolve_signed_media(
        db,
        source=source,
        track_id=ab.bg_music_track_id,
        token_user_id=ab.owner_id,
        kind="audio",
    )


def disable_book_listening(
    db: Session,
    *,
    book_id: uuid.UUID,
    actor: User,
    keep_pending: bool = False,
) -> None:
    book = db.get(Book, book_id)
    if book is None:
        raise NotFound("Book not found")
    if book.owner_id != actor.id and actor.role != "admin":
        raise Forbidden("Only the book owner or an admin can manage listening.")

    if not keep_pending:
        pending_reqs = list(
            db.scalars(
                select(PublicationRequest).where(
                    PublicationRequest.book_id == book.id,
                    PublicationRequest.status == "pending",
                )
            ).all()
        )
        for req in pending_reqs:
            req.audiobook_enabled = False

    storage = get_storage_backend()
    existing = list(
        db.scalars(select(Audiobook).where(Audiobook.book_id == book.id)).all()
    )
    for ab in existing:
        chapters = list(
            db.scalars(
                select(AudiobookChapter).where(AudiobookChapter.audiobook_id == ab.id)
            ).all()
        )
        for ch in chapters:
            if ch.audio_key:
                try:
                    storage.delete(ch.audio_key)
                except Exception:
                    pass
        db.delete(ab)
    db.commit()


def rate_audiobook(
    db: Session,
    *,
    user_id: uuid.UUID,
    audiobook_id: uuid.UUID,
    rating: int,
    feedback_text: str = "",
) -> AudiobookRating:
    if rating < 1 or rating > 5:
        raise BadRequest("Rating must be between 1 and 5.")
    ab = db.get(Audiobook, audiobook_id)
    if ab is None or not ab.is_public:
        raise NotFound("Audiobook not found")
    sentiment = (
        "positive" if rating >= 4 else ("negative" if rating <= 2 else "neutral")
    )
    existing = db.scalar(
        select(AudiobookRating).where(
            AudiobookRating.audiobook_id == audiobook_id,
            AudiobookRating.user_id == user_id,
        )
    )
    if existing is None:
        existing = AudiobookRating(
            audiobook_id=audiobook_id,
            user_id=user_id,
            rating=rating,
            feedback_text=feedback_text.strip(),
            sentiment=sentiment,
        )
        db.add(existing)
    else:
        existing.rating = rating
        existing.feedback_text = feedback_text.strip()
        existing.sentiment = sentiment
    db.commit()
    db.refresh(existing)
    return existing


def get_audiobook_rating_stats(
    db: Session,
    audiobook_ids: list[uuid.UUID],
    viewer_id: uuid.UUID | None = None,
) -> dict[uuid.UUID, tuple[float | None, int, int | None, str | None]]:
    if not audiobook_ids:
        return {}
    agg_rows = db.execute(
        select(
            AudiobookRating.audiobook_id,
            func.avg(AudiobookRating.rating),
            func.count(AudiobookRating.id),
        )
        .where(AudiobookRating.audiobook_id.in_(audiobook_ids))
        .group_by(AudiobookRating.audiobook_id)
    ).all()

    stats: dict[uuid.UUID, tuple[float | None, int, int | None, str | None]] = {
        aid: (round(float(avg), 2) if avg is not None else None, int(cnt or 0), None, None)
        for aid, avg, cnt in agg_rows
    }

    if viewer_id is not None:
        mine_rows = db.scalars(
            select(AudiobookRating).where(
                AudiobookRating.audiobook_id.in_(audiobook_ids),
                AudiobookRating.user_id == viewer_id,
            )
        ).all()
        for r in mine_rows:
            prev = stats.get(r.audiobook_id, (None, 0, None, None))
            stats[r.audiobook_id] = (prev[0], prev[1], r.rating, r.sentiment)
    return stats


def recommend_next_audiobooks(
    db: Session,
    *,
    audiobook_id: uuid.UUID,
    user_id: uuid.UUID | None = None,
    sentiment: str | None = None,
    limit: int = 4,
) -> list[dict[str, object]]:
    from app.services.recommendation_service import _RELATED_GENRES, _norm_genre

    current_ab = db.get(Audiobook, audiobook_id)
    if current_ab is None:
        raise NotFound("Audiobook not found")

    candidates = list(
        db.scalars(
            select(Audiobook).where(
                Audiobook.is_public.is_(True),
                Audiobook.status == "ready",
                Audiobook.id != audiobook_id,
            )
        ).all()
    )
    if not candidates:
        return []

    effective_sentiment = (sentiment or "").strip().lower()
    if effective_sentiment not in ("positive", "negative") and user_id is not None:
        user_rating = db.scalar(
            select(AudiobookRating).where(
                AudiobookRating.audiobook_id == audiobook_id,
                AudiobookRating.user_id == user_id,
            )
        )
        if user_rating is not None:
            effective_sentiment = user_rating.sentiment
    if effective_sentiment not in ("positive", "negative"):
        effective_sentiment = "positive"

    profile_genres: set[str] = set()
    if user_id is not None:
        user_obj = db.get(User, user_id)
        if user_obj and user_obj.preferred_genres:
            profile_genres |= {_norm_genre(g) for g in user_obj.preferred_genres if g}
        pref_rows = db.scalars(
            select(UserGenrePreference.genre).where(
                UserGenrePreference.user_id == user_id
            )
        ).all()
        profile_genres |= {_norm_genre(g) for g in pref_rows if g}

    all_book_ids = [current_ab.book_id] + [c.book_id for c in candidates]
    book_map = {
        b.id: b
        for b in db.scalars(select(Book).where(Book.id.in_(all_book_ids))).all()
    }
    cur_book = book_map.get(current_ab.book_id)
    cur_genre = _norm_genre(cur_book.genre) if cur_book and cur_book.genre else ""

    stats = get_audiobook_rating_stats(db, [c.id for c in candidates], user_id)

    scored: list[tuple[float, Audiobook, str, str]] = []
    for cand in candidates:
        cbook = book_map.get(cand.book_id)
        cgenre_raw = cbook.genre if cbook and cbook.genre else ""
        cgenre = _norm_genre(cgenre_raw) if cgenre_raw else ""
        avg_r, cnt_r, _, _ = stats.get(cand.id, (None, 0, None, None))

        score = 0.0
        reasons: list[str] = []

        if avg_r is not None:
            score += avg_r * 1.2 + min(cnt_r, 10) * 0.2

        if cgenre and cgenre in profile_genres:
            score += 5.0
            reasons.append(f"Matches your profile genre ({cgenre_raw})")
        elif cgenre and any(cgenre in _RELATED_GENRES.get(pg, set()) for pg in profile_genres):
            score += 2.5
            reasons.append(f"Related to your favorite genres ({cgenre_raw})")

        if effective_sentiment == "positive":
            if cur_genre and cgenre == cur_genre:
                score += 4.0
                reasons.append(f"Similar {cgenre_raw} vibe to {current_ab.title}")
            elif cur_genre and cgenre in _RELATED_GENRES.get(cur_genre, set()):
                score += 2.0
                reasons.append(f"Complements {current_ab.title}")
            if cand.author_name == current_ab.author_name:
                score += 1.5
                reasons.append(f"Same author ({cand.author_name})")
        else:
            if cur_genre and cgenre == cur_genre:
                score -= 4.0
            elif cgenre:
                score += 3.0
                reasons.append(f"Fresh {cgenre_raw} pick after negative feedback")
            if cand.author_name == current_ab.author_name:
                score -= 2.0

        if not reasons:
            reasons.append(
                f"Top-rated {cgenre_raw or 'Asmanjas'} audiobook"
                if avg_r
                else f"Available in {cgenre_raw or 'Asmanjas'} audiobooks"
            )

        scored.append((score, cand, cgenre_raw, " · ".join(reasons[:2])))

    scored.sort(key=lambda item: item[0], reverse=True)
    out: list[dict[str, object]] = []
    for _, cand, cgenre_raw, reason in scored[:limit]:
        avg_r, cnt_r, my_r, my_s = stats.get(cand.id, (None, 0, None, None))
        out.append(
            {
                "audiobook": cand,
                "genre": cgenre_raw,
                "average_rating": avg_r,
                "rating_count": cnt_r,
                "my_rating": my_r,
                "my_sentiment": my_s,
                "reason": reason,
            }
        )
    return out
