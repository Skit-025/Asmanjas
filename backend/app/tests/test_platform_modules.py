import hashlib
import hmac
import json
import os

import httpx
import pytest
import respx
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password
from app.models.user import User


def _register_and_headers(
    client: TestClient, name: str, email: str
) -> dict[str, str]:
    resp = client.post(
        "/api/v1/auth/register",
        json={"name": name, "email": email, "password": "strongpassword123"},
    )
    assert resp.status_code == 201
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def _create_admin_headers(db: Session, email: str) -> dict[str, str]:
    admin = User(
        name="Platform Admin",
        email=email,
        password_hash=hash_password("adminpassword123"),
        role="admin",
    )
    db.add(admin)
    db.flush()
    return {"Authorization": f"Bearer {create_access_token(subject=str(admin.id), role='admin')}"}


def test_music_playlists_recommendations_and_privacy_opt_out(
    client: TestClient, db: Session
) -> None:
    admin_h = _create_admin_headers(db, "plat_admin@example.com")
    author_h = _register_and_headers(client, "Plat Author", "plat_author@example.com")
    reader_h = _register_and_headers(client, "Plat Reader", "plat_reader@example.com")

    # Music track + playlist
    track = client.post(
        "/api/v1/admin/music/tracks",
        json={
            "title": "Rainy Window",
            "artist": "Public Domain",
            "category": "rain",
            "audio_url": "https://cdn.example.com/rain.mp3",
            "duration_seconds": 240,
        },
        headers=admin_h,
    )
    assert track.status_code == 201
    track_id = track.json()["id"]

    pl = client.post(
        "/api/v1/music/playlists",
        json={"name": "Late Night Writing"},
        headers=author_h,
    )
    assert pl.status_code == 201
    pl_id = pl.json()["id"]

    added = client.post(
        f"/api/v1/music/playlists/{pl_id}/tracks",
        json={"track_id": track_id},
        headers=author_h,
    )
    assert added.status_code == 200
    assert len(added.json()["tracks"]) == 1

    # Publish two books in different genres
    for title, genre in [("Starlight", "Sci-Fi"), ("Forest Song", "Fantasy")]:
        b_id = client.post(
            "/api/v1/books",
            json={"title": title, "description": f"A {genre} tale", "genre": genre},
            headers=author_h,
        ).json()["id"]
        client.post(
            f"/api/v1/books/{b_id}/chapters",
            json={
                "title": "Ch 1",
                "content": {
                    "type": "doc",
                    "content": [
                        {"type": "paragraph", "content": [{"type": "text", "text": "Story"}]}
                    ],
                },
            },
            headers=author_h,
        )
        req_id = client.post(f"/api/v1/books/{b_id}/submit", headers=author_h).json()["id"]
        assert client.post(f"/api/v1/admin/publications/{req_id}/approve", headers=admin_h).status_code == 200

    # Set genre preference -> Fantasy ranks first
    assert (
        client.put(
            "/api/v1/recommendations/preferences",
            json={"genres": ["Fantasy"]},
            headers=reader_h,
        ).status_code
        == 200
    )
    recs = client.get("/api/v1/recommendations/me", headers=reader_h).json()
    assert recs[0]["book"]["genre"] == "Fantasy"

    # Opt out of personalization -> non-personalized popular reason
    client.patch(
        "/api/v1/users/me/preferences",
        json={"allow_recommendations": False},
        headers=reader_h,
    )
    opt_out_recs = client.get("/api/v1/recommendations/me", headers=reader_h).json()
    assert opt_out_recs[0]["reason"] == "Popular in the Asmanjas library"


def test_exports_subscriptions_and_audiobook_generation(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch, tmp_path
) -> None:
    monkeypatch.setenv("LOCAL_STORAGE_DIR", str(tmp_path))
    monkeypatch.setenv("PAYMENT_WEBHOOK_SECRET", "test-webhook-secret")

    admin_h = _create_admin_headers(db, "exp_admin@example.com")
    author_h = _register_and_headers(client, "Exp Author", "exp_author@example.com")
    other_h = _register_and_headers(client, "Exp Other", "exp_other@example.com")

    book_id = client.post(
        "/api/v1/books",
        json={"title": "Exportable", "description": "Desc", "genre": "Fiction"},
        headers=author_h,
    ).json()["id"]
    client.post(
        f"/api/v1/books/{book_id}/chapters",
        json={
            "title": "One",
            "content": {
                "type": "doc",
                "content": [
                    {"type": "paragraph", "content": [{"type": "text", "text": "Hello readers."}]}
                ],
            },
        },
        headers=author_h,
    )

    # Draft export: owner ok, other user 404
    assert client.get(f"/api/v1/exports/books/{book_id}?fmt=txt", headers=other_h).status_code == 404
    txt = client.get(f"/api/v1/exports/books/{book_id}?fmt=txt", headers=author_h)
    assert txt.status_code == 200
    assert b"Hello readers." in txt.content

    epub = client.get(f"/api/v1/exports/books/{book_id}?fmt=epub", headers=author_h)
    assert epub.status_code == 200
    assert epub.content[:2] == b"PK"

    pdf = client.get(f"/api/v1/exports/books/{book_id}?fmt=pdf", headers=author_h)
    assert pdf.status_code == 200
    assert pdf.content.startswith(b"%PDF-1.4")

    # Subscriptions & webhook verification
    plans = client.get("/api/v1/subscriptions/plans").json()
    assert len(plans) >= 2
    chk = client.post(
        "/api/v1/subscriptions/checkout",
        json={"plan_code": "pro"},
        headers=author_h,
    ).json()
    ext_id = chk["external_id"]

    payload_bytes = json.dumps(
        {"external_id": ext_id, "amount_cents": 900, "currency": "USD"}
    ).encode("utf-8")
    bad_sig = client.post(
        "/api/v1/subscriptions/webhook",
        content=payload_bytes,
        headers={"X-Webhook-Signature": "bad"},
    )
    assert bad_sig.status_code == 401

    good_sig = hmac.new(
        b"test-webhook-secret", payload_bytes, hashlib.sha256
    ).hexdigest()
    ok_hook = client.post(
        "/api/v1/subscriptions/webhook",
        content=payload_bytes,
        headers={"X-Webhook-Signature": good_sig},
    )
    assert ok_hook.status_code == 200

    # Publish & generate audiobook with mocked TTS provider
    req_id = client.post(f"/api/v1/books/{book_id}/submit", headers=author_h).json()["id"]
    assert client.post(f"/api/v1/admin/publications/{req_id}/approve", headers=admin_h).status_code == 200

    monkeypatch.setenv("TTS_API_KEY", "test-tts-key")
    with respx.mock() as mock:
        mock.post("https://api.openai.com/v1/audio/speech").mock(
            return_value=httpx.Response(200, content=b"ID3-mock-mp3-bytes")
        )
        gen = client.post(
            "/api/v1/audiobooks/generate",
            json={"book_id": book_id, "voice_id": "alloy", "language": "en"},
            headers=author_h,
        )
        assert gen.status_code == 201
        ab_id = gen.json()["id"]
        assert gen.json()["status"] == "ready"

    audio_resp = client.get(f"/api/v1/audiobooks/{ab_id}/chapters/1/audio")
    assert audio_resp.status_code == 200
    assert audio_resp.content == b"ID3-mock-mp3-bytes"
