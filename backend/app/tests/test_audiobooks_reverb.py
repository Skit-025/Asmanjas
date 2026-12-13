import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password
from app.core.tts_provider import TtsAudioChunk
from app.models.user import User


def _register(client: TestClient, name: str, email: str) -> dict[str, str]:
    res = client.post(
        "/api/v1/auth/register",
        json={"name": name, "email": email, "password": "Password123!"},
    )
    assert res.status_code == 201
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def _admin_headers(db: Session) -> dict[str, str]:
    admin = User(
        name="Review Admin",
        email="ab_admin@example.com",
        password_hash=hash_password("AdminPass1!"),
        role="admin",
    )
    db.add(admin)
    db.commit()
    db.refresh(admin)
    return {
        "Authorization": f"Bearer {create_access_token(subject=str(admin.id), role='admin')}"
    }


def test_reverb_audiobook_publish_voice_switch_and_3h_clone_expiry(
    client: TestClient, db: Session, tmp_path: Path, monkeypatch
) -> None:
    from app.core import tts_provider
    from app.routers import audiobooks as ab_router
    from app.services import audiobook_service

    monkeypatch.setenv("LOCAL_STORAGE_DIR", str(tmp_path))

    async def fake_preset(text: str, *, voice_id: str = "female_narrator", language: str = "en"):
        return TtsAudioChunk(
            audio_bytes=f"PRESET:{voice_id}:{text[:20]}".encode("utf-8"),
            duration_seconds=5,
            content_type="audio/wav",
        )

    async def fake_clone(
        text: str,
        *,
        ref_audio_bytes: bytes,
        ref_ext: str = "wav",
        ref_text: str,
        language: str = "en",
    ):
        assert len(ref_audio_bytes) > 0
        assert ref_text.strip() != ""
        return TtsAudioChunk(
            audio_bytes=f"CLONED:{ref_text[:10]}".encode("utf-8"),
            duration_seconds=5,
            content_type="audio/wav",
        )

    monkeypatch.setattr(tts_provider, "synthesize_speech", fake_preset)
    monkeypatch.setattr(audiobook_service, "synthesize_speech", fake_preset)
    monkeypatch.setattr(ab_router, "synthesize_speech", fake_preset)
    monkeypatch.setattr(tts_provider, "synthesize_cloned_speech", fake_clone)
    monkeypatch.setattr(audiobook_service, "synthesize_cloned_speech", fake_clone)
    monkeypatch.setattr(ab_router, "synthesize_cloned_speech", fake_clone)

    # 1. Check 5 built-in voices endpoint
    voices_res = client.get("/api/v1/audiobooks/voices")
    assert voices_res.status_code == 200
    assert len(voices_res.json()) == 5

    author_h = _register(client, "Author Voice", "author_voice@example.com")
    admin_h = _admin_headers(db)

    # 2. Create book + chapter
    book_res = client.post(
        "/api/v1/books",
        json={"title": "Voice Chronicles", "description": "Story", "genre": "Fiction"},
        headers=author_h,
    )
    assert book_res.status_code == 201
    book_id = book_res.json()["id"]

    ch_res = client.post(
        f"/api/v1/books/{book_id}/chapters",
        json={
            "title": "Chapter One",
            "content": {
                "type": "doc",
                "content": [
                    {"type": "paragraph", "content": [{"type": "text", "text": "Hello world of stories."}]}
                ],
            },
        },
        headers=author_h,
    )
    assert ch_res.status_code == 201

    # 3. Preview narration with preset and with 10s clone
    prev_preset = client.post(
        "/api/v1/audiobooks/preview",
        data={"text": "Preview line", "voice_id": "male_narrator_1", "language": "en"},
        headers=author_h,
    )
    assert prev_preset.status_code == 200
    assert prev_preset.content.startswith(b"PRESET:male_narrator_1")

    prev_clone = client.post(
        "/api/v1/audiobooks/preview",
        data={"text": "Preview clone", "voice_id": "female_narrator", "ref_text": "My sample"},
        files={"ref_audio": ("sample.wav", b"RIFF0000WAVEfmt ", "audio/wav")},
        headers=author_h,
    )
    assert prev_clone.status_code == 200
    assert prev_clone.content.startswith(b"CLONED:My sample")

    # 4. Submit book with audiobook enabled in author's choice
    sub_res = client.post(
        f"/api/v1/books/{book_id}/submit",
        json={
            "author_note": "Please enable audiobook",
            "audiobook_enabled": True,
            "audiobook_voice_id": "male_narrator_1",
            "audiobook_language": "en",
        },
        headers=author_h,
    )
    assert sub_res.status_code == 201
    req_id = sub_res.json()["id"]

    # 5. Admin approves -> audiobook auto-generated in male_narrator_1
    app_res = client.post(
        f"/api/v1/admin/publications/{req_id}/approve", headers=admin_h
    )
    assert app_res.status_code == 200

    by_book = client.get(f"/api/v1/audiobooks/by-book/{book_id}")
    assert by_book.status_code == 200
    ab_id = by_book.json()["id"]
    assert by_book.json()["voice_id"] == "male_narrator_1"

    # Default audio uses author's choice
    def_audio = client.get(f"/api/v1/audiobooks/{ab_id}/chapters/1/audio")
    assert def_audio.status_code == 200
    assert def_audio.content.startswith(b"PRESET:male_narrator_1")

    # Reader can switch to another built-in voice
    alt_audio = client.get(
        f"/api/v1/audiobooks/{ab_id}/chapters/1/audio?voice_id=female_whisper"
    )
    assert alt_audio.status_code == 200
    assert alt_audio.content.startswith(b"PRESET:female_whisper")

    # 6. Reader creates 3-hour ephemeral clone session
    clone_res = client.post(
        f"/api/v1/audiobooks/{ab_id}/clone-session",
        data={"chapter_number": "1", "ref_text": "My ten second voice", "language": "en"},
        files={"ref_audio": ("voice.wav", b"RIFF0000WAVEfmt ", "audio/wav")},
    )
    assert clone_res.status_code == 200
    sid = clone_res.json()["clone_session_id"]

    cloned_audio = client.get(
        f"/api/v1/audiobooks/{ab_id}/chapters/1/audio?clone_session_id={sid}"
    )
    assert cloned_audio.status_code == 200
    assert cloned_audio.content.startswith(b"CLONED:My ten sec")

    # Simulate 3 hours elapsed -> returns 410 Gone and deletes session folder
    meta_path = tmp_path / "audiobooks" / "ephemeral" / sid / "meta.json"
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    meta["expires_at"] = (datetime.now(UTC) - timedelta(minutes=1)).isoformat()
    meta_path.write_text(json.dumps(meta), encoding="utf-8")

    expired_audio = client.get(
        f"/api/v1/audiobooks/{ab_id}/chapters/1/audio?clone_session_id={sid}"
    )
    assert expired_audio.status_code == 410
    assert not (tmp_path / "audiobooks" / "ephemeral" / sid).exists()

    # 7. Author can remove listening after publishment
    del_listen = client.delete(
        f"/api/v1/audiobooks/books/{book_id}/listening", headers=author_h
    )
    assert del_listen.status_code == 204
    assert client.get(f"/api/v1/audiobooks/by-book/{book_id}").status_code == 404

    # Non-owner non-admin cannot toggle listening
    other_h = _register(client, "Other Reader", "other_ab@example.com")
    assert (
        client.post(
            f"/api/v1/audiobooks/books/{book_id}/listening",
            json={"voice_id": "female_narrator", "language": "en"},
            headers=other_h,
        ).status_code
        == 403
    )

    # Admin can enable listening anytime -> voice_choice_by == "admin"
    admin_listen = client.post(
        f"/api/v1/audiobooks/books/{book_id}/listening",
        json={"voice_id": "male_angry", "language": "en"},
        headers=admin_h,
    )
    assert admin_listen.status_code == 200
    assert admin_listen.json()["voice_choice_by"] == "admin"
    assert admin_listen.json()["voice_id"] == "male_angry"

    by_book_admin = client.get(f"/api/v1/audiobooks/by-book/{book_id}")
    assert by_book_admin.status_code == 200
    assert by_book_admin.json()["voice_choice_by"] == "admin"
    ab2_id = by_book_admin.json()["id"]

    # 8. Publish a second book (Sci-Fi) with listening enabled & test ratings + AI recommendations
    scifi_book = client.post(
        "/api/v1/books",
        json={"title": "Orbiting Stars", "description": "Space", "genre": "Science Fiction"},
        headers=author_h,
    ).json()["id"]
    client.post(
        f"/api/v1/books/{scifi_book}/chapters",
        json={
            "title": "Launch",
            "content": {
                "type": "doc",
                "content": [
                    {"type": "paragraph", "content": [{"type": "text", "text": "Into orbit."}]}
                ],
            },
        },
        headers=author_h,
    )
    scifi_req = client.post(
        f"/api/v1/books/{scifi_book}/submit",
        json={
            "author_note": "Sci-fi",
            "audiobook_enabled": True,
            "audiobook_voice_id": "female_narrator",
        },
        headers=author_h,
    ).json()["id"]
    client.post(f"/api/v1/admin/publications/{scifi_req}/approve", headers=admin_h)
    scifi_ab = client.get(f"/api/v1/audiobooks/by-book/{scifi_book}").json()["id"]

    # Rate audiobook
    rate_res = client.post(
        f"/api/v1/audiobooks/{ab2_id}/rate",
        json={"rating": 5, "feedback_text": "Loved it"},
        headers=other_h,
    )
    assert rate_res.status_code == 200
    assert rate_res.json()["average_rating"] == 5.0
    assert rate_res.json()["rating_count"] == 1
    assert rate_res.json()["sentiment"] == "positive"

    # AI Recommendations strictly from existing audiobooks
    recs_pos = client.get(
        f"/api/v1/audiobooks/{ab2_id}/recommendations?sentiment=positive",
        headers=other_h,
    )
    assert recs_pos.status_code == 200
    assert any(r["audiobook"]["id"] == scifi_ab for r in recs_pos.json())

    recs_neg = client.get(
        f"/api/v1/audiobooks/{ab2_id}/recommendations?sentiment=negative",
        headers=other_h,
    )
    assert recs_neg.status_code == 200
    assert any(r["audiobook"]["id"] == scifi_ab for r in recs_neg.json())

    # 9. Chapter content & page-by-page audio synthesis + clone expiry
    ab_detail = client.get(f"/api/v1/audiobooks/{scifi_ab}")
    assert ab_detail.status_code == 200
    assert ab_detail.json()["chapters"][0]["content"] is not None

    page_res = client.post(
        f"/api/v1/audiobooks/{scifi_ab}/page-audio",
        json={
            "chapter_number": 1,
            "page_index": 0,
            "text": "Into orbit.",
            "voice_id": "female_narrator",
        },
    )
    assert page_res.status_code == 200
    assert page_res.content.startswith(b"PRESET:female_narrator:")

    page_clone_res = client.post(
        f"/api/v1/audiobooks/{scifi_ab}/clone-session",
        data={
            "chapter_number": "1",
            "page_index": "0",
            "text": "Into orbit.",
            "ref_text": "My ten second sample",
            "language": "en",
        },
        files={"ref_audio": ("voice-sample.wav", b"FAKE_WAV", "audio/wav")},
        headers=other_h,
    )
    assert page_clone_res.status_code == 200
    page_sid = page_clone_res.json()["clone_session_id"]

    page_cloned_audio = client.post(
        f"/api/v1/audiobooks/{scifi_ab}/page-audio",
        json={
            "chapter_number": 1,
            "page_index": 0,
            "text": "Into orbit.",
            "clone_session_id": page_sid,
        },
    )
    assert page_cloned_audio.status_code == 200
    assert page_cloned_audio.content.startswith(b"CLONED:My ten sec")

    # Simulate 3-hour expiry on page clone session
    p_meta_path = tmp_path / "audiobooks" / "ephemeral" / page_sid / "meta.json"
    p_meta = json.loads(p_meta_path.read_text(encoding="utf-8"))
    p_meta["expires_at"] = (datetime.now(UTC) - timedelta(minutes=1)).isoformat()
    p_meta_path.write_text(json.dumps(p_meta), encoding="utf-8")

    expired_page = client.post(
        f"/api/v1/audiobooks/{scifi_ab}/page-audio",
        json={
            "chapter_number": 1,
            "page_index": 0,
            "text": "Into orbit.",
            "clone_session_id": page_sid,
        },
    )
    assert expired_page.status_code == 410
