import asyncio
import copy
import json
import os
import re
import time
import uuid
from collections.abc import Callable
from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.config import get_settings
from app.core.errors import BadRequest, Conflict, NotFound, ServiceUnavailable
from app.db.session import SessionLocal
from app.models.book import Book
from app.models.chapter import Chapter
from app.models.publication import BookTranslationJob, PublicationRequest
from app.models.user import User
from app.services import entitlement_service
from app.services.book_service import EDITABLE_STATUSES

_ACTIVE_TRANSLATION_TASKS: dict[uuid.UUID, asyncio.Task[None]] = {}
_ACTIVE_RETRY_TASKS: dict[uuid.UUID, asyncio.Task[None]] = {}


def _get_translate_key() -> str:
    tok = (get_settings().translate_key or "").strip()
    if tok and tok != "Your-google translate key":
        return tok
    return (
        os.getenv("TRANSLATE_KEY", "").strip()
        or get_settings().google_api_key.strip()
    )


def _translate_batch_sync(texts: list[str]) -> list[str]:
    """Translate a batch of strings into natural literary Hindi using Google Gemini."""
    non_empty = [(i, t) for i, t in enumerate(texts) if t and t.strip()]
    if not non_empty:
        return list(texts)

    api_key = _get_translate_key()
    if not api_key:
        raise ServiceUnavailable(
            "Google Translate / Gemini API key (TRANSLATE_KEY) is not configured in .env."
        )

    import httpx

    payload = [{"index": i, "text": t} for i, t in non_empty]
    prompt = (
        "You are an expert Hindi translator. Translate EVERY JSON item's 'text' into natural, "
        "everyday, smooth Hindi written in Devanagari script (हिन्दी) that is easy and pleasant "
        "for modern readers — avoid overly heavy or archaic Sanskritized words, while keeping the "
        "storytelling tone expressive and respectful. NEVER leave English sentences, headings, or "
        "paragraphs untranslated; transliterate character and place names into Devanagari too. "
        "Preserve punctuation. Return ONLY a valid JSON array of objects with keys 'index' "
        "(integer) and 'text' (string), with one object for EVERY input index.\n\n"
        f"{json.dumps(payload, ensure_ascii=False)}"
    )
    candidate_models = [
        "gemini-3.5-flash-lite",
        "gemini-flash-lite-latest",
        "gemini-3.1-flash-lite",
        "gemini-3.8-flash",
    ]
    google_keys: list[str] = [api_key]
    fallback_google_key = get_settings().google_api_key.strip()
    if fallback_google_key and fallback_google_key not in google_keys:
        google_keys.append(fallback_google_key)

    expected_indices = {i for i, _ in non_empty}
    translated_map: dict[int, str] | None = None
    last_exc: Exception | None = None
    for gkey in google_keys:
        for model_name in candidate_models:
            try:
                url = (
                    f"https://generativelanguage.googleapis.com/v1beta/models/"
                    f"{model_name}:generateContent?key={gkey}"
                )
                body: dict[str, Any] = {
                    "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                    "generationConfig": {"responseMimeType": "application/json"},
                }
                r = httpx.post(url, json=body, timeout=45.0)
                if r.status_code >= 400:
                    last_exc = RuntimeError(f"{r.status_code} from {model_name}")
                    continue
                parts = r.json()["candidates"][0]["content"]["parts"]
                raw = "".join(
                    p.get("text", "")
                    for p in parts
                    if isinstance(p, dict) and not p.get("thought")
                ).strip()
                if not raw:
                    continue
                if raw.startswith("```"):
                    raw = re.sub(r"^```(?:json)?\s*", "", raw)
                    raw = re.sub(r"\s*```$", "", raw)
                parsed = json.loads(raw)
                if not isinstance(parsed, list):
                    continue

                candidate_map: dict[int, str] = {}
                for item in parsed:
                    if not isinstance(item, dict):
                        continue
                    raw_idx = item.get("index")
                    if isinstance(raw_idx, bool):
                        continue
                    if isinstance(raw_idx, int):
                        idx = raw_idx
                    elif isinstance(raw_idx, str) and raw_idx.strip().isdigit():
                        idx = int(raw_idx.strip())
                    else:
                        continue
                    val = item.get("text")
                    if idx in expected_indices and isinstance(val, str) and val.strip():
                        candidate_map[idx] = val

                # Reject partial responses so English source text is never left behind
                if set(candidate_map.keys()) != expected_indices:
                    last_exc = RuntimeError(
                        f"Incomplete translation from {model_name}: "
                        f"got {len(candidate_map)}/{len(expected_indices)} items"
                    )
                    continue

                # Reject responses that returned English sentences instead of Devanagari Hindi
                untranslated_english = False
                for idx in expected_indices:
                    src_val = texts[idx]
                    hi_val = candidate_map[idx]
                    has_english_words = bool(re.search(r"[A-Za-z]{3,}", src_val))
                    has_devanagari = bool(re.search(r"[\u0900-\u097F]", hi_val))
                    if has_english_words and not has_devanagari:
                        untranslated_english = True
                        break
                if untranslated_english:
                    last_exc = RuntimeError(
                        f"Model {model_name} returned untranslated English text"
                    )
                    continue

                translated_map = candidate_map
                break
            except Exception as exc:
                last_exc = exc
                continue
        if translated_map is not None:
            break

    if translated_map is None:
        if len(non_empty) > 1:
            # Split batch in half and translate each half reliably
            mid = len(texts) // 2
            if 0 < mid < len(texts):
                return _translate_batch_sync(texts[:mid]) + _translate_batch_sync(texts[mid:])
        if last_exc is not None:
            raise last_exc
        raise ServiceUnavailable("There is something wrong right now. Please try again 15 minutes later.")

    out = list(texts)
    for idx, hi_val in translated_map.items():
        out[idx] = hi_val
    return out


def _collect_text_nodes(node: Any, refs: list[dict[str, Any]]) -> None:
    if isinstance(node, dict):
        if node.get("type") == "text" and isinstance(node.get("text"), str):
            refs.append(node)
        children = node.get("content")
        if isinstance(children, list):
            for child in children:
                _collect_text_nodes(child, refs)
    elif isinstance(node, list):
        for child in node:
            _collect_text_nodes(child, refs)


def _count_words_tiptap(node: Any) -> int:
    refs: list[dict[str, Any]] = []
    _collect_text_nodes(node, refs)
    total_text = " ".join(str(r.get("text", "")) for r in refs).strip()
    return len(total_text.split()) if total_text else 0


def _all_refs_translated(node: Any, translated_ids: set[int]) -> bool:
    refs: list[dict[str, Any]] = []
    _collect_text_nodes(node, refs)
    if not refs:
        return True
    return all(id(r) in translated_ids for r in refs)


def _build_partial_tiptap(
    cloned: dict[str, Any], translated_ids: set[int]
) -> dict[str, Any]:
    blocks = cloned.get("content")
    if not isinstance(blocks, list):
        return {"type": "doc", "content": []}
    ready_blocks: list[Any] = []
    for block in blocks:
        if not _all_refs_translated(block, translated_ids):
            break
        ready_blocks.append(block)
    return {"type": "doc", "content": copy.deepcopy(ready_blocks)}


async def _translate_chapter_content(
    content: dict[str, Any],
    on_batch_done: Callable[[int, int, dict[str, Any]], None] | None = None,
) -> dict[str, Any]:
    cloned = copy.deepcopy(content)
    refs: list[dict[str, Any]] = []
    _collect_text_nodes(cloned, refs)
    if not refs:
        return cloned

    # Split into moderate batches (<= 15 nodes / <= 4,500 chars) so output never truncates
    batches: list[list[dict[str, Any]]] = []
    current_batch: list[dict[str, Any]] = []
    current_chars = 0
    for r in refs:
        t = str(r.get("text", ""))
        if current_batch and (len(current_batch) >= 15 or current_chars + len(t) > 4500):
            batches.append(current_batch)
            current_batch = []
            current_chars = 0
        current_batch.append(r)
        current_chars += len(t)
    if current_batch:
        batches.append(current_batch)

    sem = asyncio.Semaphore(4)
    completed_batches = 0
    total_batches = len(batches)
    translated_ids: set[int] = set()

    async def _run_batch(slice_refs: list[dict[str, Any]]) -> None:
        nonlocal completed_batches
        async with sem:
            src_texts = [str(r.get("text", "")) for r in slice_refs]
            translated = await asyncio.to_thread(_translate_batch_sync, src_texts)
            for ref, hi_text in zip(slice_refs, translated):
                ref["text"] = hi_text
                translated_ids.add(id(ref))
            completed_batches += 1
            if on_batch_done is not None:
                partial_doc = _build_partial_tiptap(cloned, translated_ids)
                on_batch_done(completed_batches, total_batches, partial_doc)

    await asyncio.gather(*(_run_batch(b) for b in batches))
    return cloned


async def _run_translation_job(job_id: uuid.UUID) -> None:
    try:
        with SessionLocal() as db:
            job = db.get(BookTranslationJob, job_id)
            if job is None or job.status in ("cancelled", "completed"):
                return
            src_book = db.scalar(
                select(Book)
                .where(Book.id == job.book_id)
                .options(selectinload(Book.chapters))
            )
            if src_book is None:
                job.status = "failed"
                job.error_message = "Source book not found."
                job.stage = "Failed"
                db.commit()
                return

            chapters = sorted(src_book.chapters, key=lambda c: c.position)
            chapter_snapshots = [
                (c.position, c.title, copy.deepcopy(c.content or {}))
                for c in chapters
            ]
            total_items = 1 + len(chapter_snapshots)
            job.total_items = total_items
            db.commit()

            # Step 1: Ensure translated Book draft exists & translate title/description
            hi_book = (
                db.get(Book, job.translated_book_id)
                if job.translated_book_id
                else None
            )
            if hi_book is None:
                job.stage = "Translating book title and description to Hindi..."
                db.commit()
                meta_hi = await asyncio.to_thread(
                    _translate_batch_sync,
                    [src_book.title, src_book.description or ""],
                )
                hi_book = Book(
                    owner_id=src_book.owner_id,
                    title=(meta_hi[0] or src_book.title).strip()[:200],
                    description=(meta_hi[1] or src_book.description or "").strip(),
                    genre=src_book.genre,
                    cover_url=src_book.cover_url,
                    tags=list(src_book.tags or []),
                    font_family=src_book.font_family,
                    book_size=src_book.book_size,
                    page_themes=list(src_book.page_themes or []),
                    language="hi",
                    source_book_id=src_book.id,
                    status="draft",
                )
                db.add(hi_book)
                db.flush()
                job.translated_book_id = hi_book.id
                job.completed_items = max(job.completed_items, 1)
                job.progress_percent = min(
                    95, int(round((job.completed_items / max(1, total_items)) * 90))
                )
                db.commit()

            hi_book_id = hi_book.id

        # Step 2: Translate chapters incrementally (checking pause/cancel between chapters)
        for idx, (src_ch_pos, src_ch_title, src_ch_content) in enumerate(chapter_snapshots):
            with SessionLocal() as db:
                job = db.get(BookTranslationJob, job_id)
                if job is None or job.status == "cancelled":
                    if job and job.translated_book_id:
                        orphan = db.get(Book, job.translated_book_id)
                        if orphan is not None and orphan.status == "draft":
                            db.delete(orphan)
                    if job:
                        db.delete(job)
                    db.commit()
                    return
                if job.status == "paused":
                    owner = db.get(User, job.user_id)
                    if owner is not None and entitlement_service.is_pro_or_admin(db, owner):
                        job.stage = (
                            f"Paused at chapter {idx + 1} of {len(chapter_snapshots)} "
                            "— retrying automatically in 5s..."
                        )
                        db.commit()
                        _schedule_auto_retry(job_id, 5.0)
                    else:
                        job.stage = f"Paused at chapter {idx + 1} of {len(chapter_snapshots)}"
                        db.commit()
                    return

                existing_hi_ch = db.scalar(
                    select(Chapter).where(
                        Chapter.book_id == hi_book_id,
                        Chapter.position == src_ch_pos,
                    )
                )
                if (
                    existing_hi_ch is not None
                    and job.completed_items >= (1 + idx + 1)
                    and (existing_hi_ch.word_count or 0) > 0
                ):
                    continue

                job.stage = f"Translating chapter {idx + 1} of {len(chapter_snapshots)} into Hindi..."
                db.commit()

            hi_title_list = await asyncio.to_thread(_translate_batch_sync, [src_ch_title])
            hi_title = (hi_title_list[0] or src_ch_title).strip()[:200]

            # Create (or reset) the Hindi chapter immediately so the author can open it live
            with SessionLocal() as db:
                hi_ch_row = db.scalar(
                    select(Chapter).where(
                        Chapter.book_id == hi_book_id,
                        Chapter.position == src_ch_pos,
                    )
                )
                if hi_ch_row is None:
                    hi_ch_row = Chapter(
                        book_id=hi_book_id,
                        title=hi_title,
                        content={"type": "doc", "content": []},
                        position=src_ch_pos,
                        word_count=0,
                    )
                    db.add(hi_ch_row)
                    db.flush()
                else:
                    hi_ch_row.title = hi_title
                    hi_ch_row.content = {"type": "doc", "content": []}
                    hi_ch_row.word_count = 0
                hi_ch_id = hi_ch_row.id
                db.commit()

            def _on_ch_batch(
                done_b: int, total_b: int, partial_doc: dict[str, Any]
            ) -> None:
                try:
                    with SessionLocal() as sub_db:
                        sub_job = sub_db.get(BookTranslationJob, job_id)
                        if sub_job is not None and sub_job.status == "running":
                            frac = (1 + idx + (done_b / max(1, total_b))) / max(1, total_items)
                            sub_job.progress_percent = min(95, max(sub_job.progress_percent, int(round(frac * 90))))
                            sub_job.stage = (
                                f"Translating chapter {idx + 1} of {len(chapter_snapshots)} "
                                f"(part {done_b}/{total_b})..."
                            )
                        sub_ch = sub_db.get(Chapter, hi_ch_id)
                        if sub_ch is not None:
                            sub_ch.content = partial_doc
                            sub_ch.word_count = _count_words_tiptap(partial_doc)
                        sub_db.commit()
                except Exception:
                    pass

            hi_content = await _translate_chapter_content(
                src_ch_content, on_batch_done=_on_ch_batch
            )
            word_count = _count_words_tiptap(hi_content)

            with SessionLocal() as db:
                job = db.get(BookTranslationJob, job_id)
                if job is None or job.status == "cancelled":
                    if job and job.translated_book_id:
                        orphan = db.get(Book, job.translated_book_id)
                        if orphan is not None and orphan.status == "draft":
                            db.delete(orphan)
                    if job:
                        db.delete(job)
                    db.commit()
                    return

                hi_ch = db.get(Chapter, hi_ch_id)
                if hi_ch is not None:
                    hi_ch.title = hi_title
                    hi_ch.content = hi_content
                    hi_ch.word_count = word_count
                job.completed_items = 1 + idx + 1
                job.progress_percent = min(
                    95, int(round((job.completed_items / max(1, total_items)) * 90))
                )
                db.commit()
                if job.status == "paused":
                    owner = db.get(User, job.user_id)
                    if owner is not None and entitlement_service.is_pro_or_admin(db, owner):
                        job.stage = (
                            f"Paused after chapter {idx + 1} of {len(chapter_snapshots)} "
                            "— retrying automatically in 5s..."
                        )
                        db.commit()
                        _schedule_auto_retry(job_id, 5.0)
                    else:
                        job.stage = f"Paused after chapter {idx + 1} of {len(chapter_snapshots)}"
                        db.commit()
                    return

        # Step 3: Submit requested publication request(s) for admin review
        with SessionLocal() as db:
            job = db.get(BookTranslationJob, job_id)
            if job is None or job.status in ("cancelled", "paused"):
                return

            job.stage = "Submitting for admin review..."
            job.progress_percent = 97
            db.commit()

            src_book = db.get(Book, job.book_id)
            hi_book = db.get(Book, hi_book_id)
            audiobook_only = not job.include_book

            if job.publish_mode in ("original_only", "both") and src_book is not None:
                orig_audio = job.audiobook_scope in ("original", "both")
                if src_book.status in EDITABLE_STATUSES:
                    src_book.status = "pending_review"
                    src_book.rejection_reason = None
                    db.add(
                        PublicationRequest(
                            book_id=src_book.id,
                            submitted_by=job.user_id,
                            status="pending",
                            author_note=job.author_note,
                            audiobook_enabled=orig_audio,
                            audiobook_voice_id=job.original_voice_id or "female_narrator",
                            audiobook_language=src_book.language or "en",
                            publish_as_audiobook_only=audiobook_only,
                            bg_music_track_id=job.bg_music_track_id if orig_audio else None,
                            bg_music_source=job.bg_music_source if orig_audio else "",
                            bg_music_title=job.bg_music_title if orig_audio else "",
                            bg_music_volume=job.bg_music_volume,
                        )
                    )

            if job.publish_mode in ("translated_only", "both") and hi_book is not None:
                hi_audio = job.hindi_audio_enabled and job.audiobook_scope in (
                    "translated",
                    "both",
                )
                safe_hi_voice = (
                    job.hindi_voice_id
                    if job.hindi_voice_id in ("mihika", "kathan")
                    else "mihika"
                )
                if hi_book.status in EDITABLE_STATUSES:
                    hi_book.status = "pending_review"
                    hi_book.rejection_reason = None
                    db.add(
                        PublicationRequest(
                            book_id=hi_book.id,
                            submitted_by=job.user_id,
                            status="pending",
                            author_note=job.author_note,
                            audiobook_enabled=hi_audio,
                            audiobook_voice_id=safe_hi_voice,
                            audiobook_language="hi",
                            publish_as_audiobook_only=audiobook_only,
                            bg_music_track_id=job.bg_music_track_id if hi_audio else None,
                            bg_music_source=job.bg_music_source if hi_audio else "",
                            bg_music_title=job.bg_music_title if hi_audio else "",
                            bg_music_volume=job.bg_music_volume,
                        )
                    )

            job.status = "completed"
            job.progress_percent = 100
            job.stage = "Hindi translation & submission ready!"
            db.commit()
    except Exception as exc:
        import traceback

        traceback.print_exc()
        with SessionLocal() as db:
            job = db.get(BookTranslationJob, job_id)
            if job is not None and job.status != "cancelled":
                owner = db.get(User, job.user_id)
                can_auto_retry = owner is not None and entitlement_service.is_pro_or_admin(
                    db, owner
                )
                job.status = "failed"
                if can_auto_retry:
                    job.error_message = None
                    job.stage = "Translation affected — retrying automatically in 5s..."
                    db.commit()
                    _schedule_auto_retry(job_id, 5.0)
                else:
                    err_l = str(exc).lower()
                    if any(
                        k in err_l
                        for k in ("503", "429", "unavailable", "high demand", "timeout", "timed out")
                    ):
                        job.error_message = (
                            "There is something wrong right now. Please try again 15 minutes later."
                        )
                        job.stage = "Temporarily unavailable — try again 15 minutes later"
                    else:
                        job.error_message = (
                            "There is something wrong right now. Please try again 15 minutes later."
                        )
                        job.stage = "Translation paused — try again 15 minutes later"
                    db.commit()
    finally:
        _ACTIVE_TRANSLATION_TASKS.pop(job_id, None)


async def _auto_retry_after_delay(job_id: uuid.UUID, delay_seconds: float) -> None:
    try:
        await asyncio.sleep(delay_seconds)
        with SessionLocal() as db:
            job = db.get(BookTranslationJob, job_id)
            if job is None or job.status not in ("paused", "failed"):
                return
            owner = db.get(User, job.user_id)
            if owner is None or not entitlement_service.is_pro_or_admin(db, owner):
                return
            job.status = "running"
            job.error_message = None
            job.stage = "Auto-retrying Hindi translation..."
            db.commit()
        _ensure_task_running(job_id)
    except asyncio.CancelledError:
        return
    finally:
        _ACTIVE_RETRY_TASKS.pop(job_id, None)


def _schedule_auto_retry(job_id: uuid.UUID, delay_seconds: float = 5.0) -> None:
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return
    existing = _ACTIVE_RETRY_TASKS.get(job_id)
    if existing is not None and not existing.done():
        return
    _ACTIVE_RETRY_TASKS[job_id] = loop.create_task(
        _auto_retry_after_delay(job_id, delay_seconds)
    )


def _ensure_task_running(job_id: uuid.UUID) -> None:
    existing = _ACTIVE_TRANSLATION_TASKS.get(job_id)
    if existing is None or existing.done():
        _ACTIVE_TRANSLATION_TASKS[job_id] = asyncio.create_task(
            _run_translation_job(job_id)
        )


def start_translation_publish_job(
    db: Session,
    *,
    book_id: uuid.UUID,
    user_id: uuid.UUID,
    target_language: str,
    publish_mode: str,
    include_book: bool,
    audiobook_scope: str,
    original_voice_id: str,
    hindi_audio_enabled: bool,
    hindi_voice_id: str,
    author_note: str,
    bg_music_track_id: uuid.UUID | None = None,
    bg_music_source: str = "",
    bg_music_title: str = "",
    bg_music_volume: float = 0.25,
) -> BookTranslationJob:
    if target_language != "hi":
        raise BadRequest("Only Hindi ('hi') translation is currently supported.")
    if publish_mode not in ("translated_only", "both"):
        raise BadRequest("publish_mode must be 'translated_only' or 'both'.")
    if hindi_audio_enabled and hindi_voice_id not in ("mihika", "kathan"):
        raise BadRequest("Hindi audiobooks only support 'mihika' or 'kathan' voices.")

    book = db.scalar(
        select(Book)
        .where(Book.id == book_id, Book.owner_id == user_id)
        .options(selectinload(Book.chapters))
    )
    if book is None:
        raise NotFound("Book not found")
    if book.status not in EDITABLE_STATUSES:
        raise Conflict(f"Book cannot be translated/submitted while status is '{book.status}'")
    if not book.chapters:
        raise BadRequest("Book must have at least one chapter before translating.")

    active_job = db.scalar(
        select(BookTranslationJob).where(
            BookTranslationJob.book_id == book_id,
            BookTranslationJob.status.in_(["running", "paused"]),
        )
    )
    if active_job is not None:
        raise Conflict("A translation request is already active for this book.")

    job = BookTranslationJob(
        book_id=book_id,
        user_id=user_id,
        target_language="hi",
        publish_mode=publish_mode,
        include_book=include_book,
        audiobook_scope=audiobook_scope,
        original_voice_id=original_voice_id or "female_narrator",
        hindi_audio_enabled=hindi_audio_enabled,
        hindi_voice_id=hindi_voice_id if hindi_voice_id in ("mihika", "kathan") else "mihika",
        author_note=(author_note or "").strip(),
        bg_music_track_id=bg_music_track_id,
        bg_music_source=(bg_music_source or "").strip()[:16] if bg_music_track_id else "",
        bg_music_title=(bg_music_title or "").strip()[:160] if bg_music_track_id else "",
        bg_music_volume=max(0.0, min(1.0, float(bg_music_volume))),
        status="running",
        stage="Starting Hindi translation...",
        total_items=1 + len(book.chapters),
        completed_items=0,
        progress_percent=2,
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    _ensure_task_running(job.id)
    return job


def resume_interrupted_translation_jobs() -> None:
    """Re-launch any translation jobs left in 'running' state after a server reload/restart."""
    with SessionLocal() as db:
        running_ids = list(
            db.scalars(
                select(BookTranslationJob.id).where(
                    BookTranslationJob.status == "running"
                )
            ).all()
        )
    for jid in running_ids:
        _ensure_task_running(jid)


def list_book_translation_jobs(
    db: Session, *, book_id: uuid.UUID, user_id: uuid.UUID
) -> list[BookTranslationJob]:
    jobs = list(
        db.scalars(
            select(BookTranslationJob)
            .where(
                or_(
                    BookTranslationJob.book_id == book_id,
                    BookTranslationJob.translated_book_id == book_id,
                ),
                BookTranslationJob.user_id == user_id,
            )
            .order_by(BookTranslationJob.created_at.desc())
            .limit(5)
        ).all()
    )
    for j in jobs:
        if j.status == "running":
            _ensure_task_running(j.id)
    return jobs


def pause_translation_job(
    db: Session, *, job_id: uuid.UUID, user_id: uuid.UUID
) -> BookTranslationJob:
    job = db.scalar(
        select(BookTranslationJob).where(
            BookTranslationJob.id == job_id,
            BookTranslationJob.user_id == user_id,
        )
    )
    if job is None:
        raise NotFound("Translation job not found")
    if job.status == "running":
        owner = db.get(User, user_id)
        can_auto_retry = owner is not None and entitlement_service.is_pro_or_admin(
            db, owner
        )
        job.status = "paused"
        job.stage = (
            "Paused — retrying automatically in 5s..."
            if can_auto_retry
            else "Pausing..."
        )
        db.commit()
        db.refresh(job)
        if can_auto_retry:
            _schedule_auto_retry(job.id, 5.0)
    return job


def resume_translation_job(
    db: Session, *, job_id: uuid.UUID, user_id: uuid.UUID
) -> BookTranslationJob:
    job = db.scalar(
        select(BookTranslationJob).where(
            BookTranslationJob.id == job_id,
            BookTranslationJob.user_id == user_id,
        )
    )
    if job is None:
        raise NotFound("Translation job not found")
    if job.status in ("paused", "failed"):
        job.status = "running"
        job.error_message = None
        job.stage = "Resuming Hindi translation..."
        db.commit()
        db.refresh(job)
        _ensure_task_running(job.id)
    return job


def delete_translation_job(
    db: Session, *, job_id: uuid.UUID, user_id: uuid.UUID
) -> None:
    job = db.scalar(
        select(BookTranslationJob).where(
            BookTranslationJob.id == job_id,
            BookTranslationJob.user_id == user_id,
        )
    )
    if job is None:
        raise NotFound("Translation job not found")

    retry_task = _ACTIVE_RETRY_TASKS.pop(job_id, None)
    if retry_task is not None and not retry_task.done():
        retry_task.cancel()

    if job.status == "running":
        job.status = "cancelled"
        job.stage = "Cancelling..."
        db.commit()
        return

    if job.translated_book_id is not None:
        orphan = db.get(Book, job.translated_book_id)
        if orphan is not None and orphan.status == "draft":
            db.delete(orphan)
    db.delete(job)
    db.commit()
