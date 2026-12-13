from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password
from app.models.diary import DiaryEntry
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


def test_diary_crud_encryption_at_rest_and_strict_privacy(
    client: TestClient, db: Session
) -> None:
    headers_a = _register_and_headers(client, "Diary A", "diary_a@example.com")
    headers_b = _register_and_headers(client, "Diary B", "diary_b@example.com")

    admin = User(
        name="Admin",
        email="diary_admin@example.com",
        password_hash=hash_password("adminpassword123"),
        role="admin",
    )
    db.add(admin)
    db.flush()
    admin_headers = {
        "Authorization": f"Bearer {create_access_token(subject=str(admin.id), role='admin')}"
    }

    secret_phrase = "top secret midnight thoughts"
    create_resp = client.post(
        "/api/v1/diary",
        json={
            "title": "Rainy Night",
            "entry_date": "2026-12-01",
            "mood": "reflective",
            "tags": ["Personal", "Night"],
            "content": {
                "type": "doc",
                "content": [
                    {
                        "type": "paragraph",
                        "content": [{"type": "text", "text": secret_phrase}],
                    }
                ],
            },
        },
        headers=headers_a,
    )
    assert create_resp.status_code == 201
    entry_id = create_resp.json()["id"]
    assert create_resp.json()["word_count"] == 4
    assert create_resp.json()["tags"] == ["personal", "night"]

    # Verify DB stores ciphertext, not plaintext
    raw_row = db.scalar(select(DiaryEntry).where(DiaryEntry.id == entry_id))
    assert raw_row is not None
    assert secret_phrase not in raw_row.content_encrypted

    # Neither User B nor Admin can read, edit, or delete User A's diary
    for other_headers in (headers_b, admin_headers):
        assert client.get(f"/api/v1/diary/{entry_id}", headers=other_headers).status_code == 404
        assert (
            client.patch(
                f"/api/v1/diary/{entry_id}",
                json={"title": "Snooped"},
                headers=other_headers,
            ).status_code
            == 404
        )
        assert client.delete(f"/api/v1/diary/{entry_id}", headers=other_headers).status_code == 404

    # Search & tag filter work for owner
    found = client.get("/api/v1/diary?q=midnight&tag=personal", headers=headers_a)
    assert found.status_code == 200
    assert len(found.json()) == 1

    # Autosave updates word count
    save = client.put(
        f"/api/v1/diary/{entry_id}/content",
        json={
            "content": {
                "type": "doc",
                "content": [
                    {
                        "type": "paragraph",
                        "content": [{"type": "text", "text": "Updated diary prose here"}],
                    }
                ],
            }
        },
        headers=headers_a,
    )
    assert save.status_code == 200
    assert save.json()["word_count"] == 4


def test_preferences_and_reading_progress_bookmarks_favourites(
    client: TestClient, db: Session
) -> None:
    author_h = _register_and_headers(client, "Book Author", "pref_author@example.com")
    reader_h = _register_and_headers(client, "Book Reader", "pref_reader@example.com")

    # Preferences persist
    prefs_get = client.get("/api/v1/users/me/preferences", headers=reader_h)
    assert prefs_get.status_code == 200
    assert prefs_get.json()["allow_recommendations"] is True

    prefs_upd = client.patch(
        "/api/v1/users/me/preferences",
        json={"editor_font_size": "lg", "allow_recommendations": False},
        headers=reader_h,
    )
    assert prefs_upd.status_code == 200
    assert prefs_upd.json()["editor_font_size"] == "lg"
    assert prefs_upd.json()["allow_recommendations"] is False

    # Publish a book
    admin = User(
        name="Admin",
        email="read_admin@example.com",
        password_hash=hash_password("adminpassword123"),
        role="admin",
    )
    db.add(admin)
    db.flush()
    admin_h = {
        "Authorization": f"Bearer {create_access_token(subject=str(admin.id), role='admin')}"
    }

    book_id = client.post(
        "/api/v1/books",
        json={"title": "Tracked Book", "genre": "Essays"},
        headers=author_h,
    ).json()["id"]
    client.post(
        f"/api/v1/books/{book_id}/chapters",
        json={
            "title": "One",
            "content": {
                "type": "doc",
                "content": [
                    {"type": "paragraph", "content": [{"type": "text", "text": "Hello"}]}
                ],
            },
        },
        headers=author_h,
    )
    req_id = client.post(f"/api/v1/books/{book_id}/submit", headers=author_h).json()["id"]
    assert client.post(f"/api/v1/admin/publications/{req_id}/approve", headers=admin_h).status_code == 200

    # Reading progress, bookmarks, favourites
    prog = client.put(
        "/api/v1/reading/progress",
        json={"book_id": book_id, "chapter_number": 1, "scroll_percent": 42.5},
        headers=reader_h,
    )
    assert prog.status_code == 200
    assert prog.json()["scroll_percent"] == 42.5

    hist = client.get("/api/v1/reading/history", headers=reader_h)
    assert hist.status_code == 200
    assert hist.json()[0]["book_id"] == book_id

    bm = client.post(
        "/api/v1/reading/bookmarks",
        json={"book_id": book_id, "chapter_number": 1, "label": "Great quote"},
        headers=reader_h,
    )
    assert bm.status_code == 201
    bm_id = bm.json()["id"]
    assert len(client.get(f"/api/v1/reading/bookmarks?book_id={book_id}", headers=reader_h).json()) == 1
    assert client.delete(f"/api/v1/reading/bookmarks/{bm_id}", headers=reader_h).status_code == 204

    fav = client.post(f"/api/v1/reading/favourites/{book_id}", headers=reader_h)
    assert fav.status_code == 200
    assert len(client.get("/api/v1/reading/favourites", headers=reader_h).json()) == 1
    assert client.delete(f"/api/v1/reading/favourites/{book_id}", headers=reader_h).status_code == 204
