import uuid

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


def _create_admin_headers(db: Session, email: str = "lib_admin@example.com") -> dict[str, str]:
    admin = User(
        name="Library Admin",
        email=email,
        password_hash=hash_password("adminpassword123"),
        role="admin",
    )
    db.add(admin)
    db.flush()
    token = create_access_token(subject=str(admin.id), role="admin")
    return {"Authorization": f"Bearer {token}"}


def _create_and_publish(
    client: TestClient,
    author_headers: dict[str, str],
    admin_headers: dict[str, str],
    *,
    title: str,
    genre: str,
    chapter_text: str = "Sample chapter body.",
) -> str:
    book_id = client.post(
        "/api/v1/books",
        json={"title": title, "description": f"About {title}", "genre": genre},
        headers=author_headers,
    ).json()["id"]
    client.post(
        f"/api/v1/books/{book_id}/chapters",
        json={
            "title": "Opening",
            "content": {
                "type": "doc",
                "content": [
                    {
                        "type": "paragraph",
                        "content": [{"type": "text", "text": chapter_text}],
                    }
                ],
            },
        },
        headers=author_headers,
    )
    req_id = client.post(
        f"/api/v1/books/{book_id}/submit", headers=author_headers
    ).json()["id"]
    approve = client.post(
        f"/api/v1/admin/publications/{req_id}/approve", headers=admin_headers
    )
    assert approve.status_code == 200
    return book_id


def test_only_published_appear_drafts_pending_rejected_never_leak(
    client: TestClient, db: Session
) -> None:
    author_headers = _register_and_headers(client, "Maya Sen", "maya@example.com")
    admin_headers = _create_admin_headers(db)

    pub_id = _create_and_publish(
        client, author_headers, admin_headers, title="Visible Novel", genre="Drama"
    )

    # Draft book
    draft_id = client.post(
        "/api/v1/books", json={"title": "Secret Draft"}, headers=author_headers
    ).json()["id"]

    # Pending book
    pending_id = client.post(
        "/api/v1/books", json={"title": "Pending Story"}, headers=author_headers
    ).json()["id"]
    client.post(
        f"/api/v1/books/{pending_id}/chapters",
        json={
            "title": "Ch 1",
            "content": {
                "type": "doc",
                "content": [
                    {"type": "paragraph", "content": [{"type": "text", "text": "Wait"}]}
                ],
            },
        },
        headers=author_headers,
    )
    client.post(f"/api/v1/books/{pending_id}/submit", headers=author_headers)

    # Rejected book
    rej_id = client.post(
        "/api/v1/books", json={"title": "Rejected Story"}, headers=author_headers
    ).json()["id"]
    client.post(
        f"/api/v1/books/{rej_id}/chapters",
        json={
            "title": "Ch 1",
            "content": {
                "type": "doc",
                "content": [
                    {"type": "paragraph", "content": [{"type": "text", "text": "No"}]}
                ],
            },
        },
        headers=author_headers,
    )
    rej_req = client.post(
        f"/api/v1/books/{rej_id}/submit", headers=author_headers
    ).json()["id"]
    client.post(
        f"/api/v1/admin/publications/{rej_req}/reject",
        json={"reason": "Needs work"},
        headers=admin_headers,
    )

    # Public call (no auth headers!)
    listing = client.get("/api/v1/library/books")
    assert listing.status_code == 200
    data = listing.json()
    assert data["total"] == 1
    assert [item["id"] for item in data["items"]] == [pub_id]

    for hidden_id in (draft_id, pending_id, rej_id):
        assert client.get(f"/api/v1/library/books/{hidden_id}").status_code == 404
        assert (
            client.get(f"/api/v1/library/books/{hidden_id}/chapters/1").status_code
            == 404
        )


def test_library_search_filter_sort_pagination_and_reader(
    client: TestClient, db: Session
) -> None:
    h1 = _register_and_headers(client, "Kabir Rao", "kabir@example.com")
    h2 = _register_and_headers(client, "Zoya Khan", "zoya@example.com")
    admin_headers = _create_admin_headers(db, email="lib_admin2@example.com")

    b1 = _create_and_publish(
        client,
        h1,
        admin_headers,
        title="Alpha Winds",
        genre="Fantasy",
        chapter_text="The wind whispered.",
    )
    b2 = _create_and_publish(
        client,
        h2,
        admin_headers,
        title="Beta Stars",
        genre="Sci-Fi",
        chapter_text="Stars aligned.",
    )
    b3 = _create_and_publish(
        client,
        h1,
        admin_headers,
        title="Gamma Echoes",
        genre="Fantasy",
        chapter_text="Echoes remained.",
    )

    # Search by title (case-insensitive)
    by_title = client.get("/api/v1/library/books?q=beta").json()
    assert by_title["total"] == 1
    assert by_title["items"][0]["id"] == b2

    # Search by author (case-insensitive)
    by_author = client.get("/api/v1/library/books?q=KABIR").json()
    assert by_author["total"] == 2

    # Genre filter + sort by title (A-Z) and title_desc (Z-A)
    fantasy = client.get("/api/v1/library/books?genre=fantasy&sort=title").json()
    assert fantasy["total"] == 2
    assert [item["id"] for item in fantasy["items"]] == [b1, b3]

    fantasy_desc = client.get(
        "/api/v1/library/books?genre=fantasy&sort=title_desc"
    ).json()
    assert [item["id"] for item in fantasy_desc["items"]] == [b3, b1]

    # Sort by newest vs oldest vs rating (give b1 a 5-star review so rating differs from newest)
    from datetime import datetime, timedelta, timezone
    from sqlalchemy import select
    from app.models.publication import PublishedEdition

    t0 = datetime(2026, 1, 1, tzinfo=timezone.utc)
    for idx, bid in enumerate((b1, b2, b3)):
        ed = db.scalar(select(PublishedEdition).where(PublishedEdition.book_id == bid))
        assert ed is not None
        ed.published_at = t0 + timedelta(days=idx)
    db.flush()

    rev_res = client.post(
        f"/api/v1/books/{b1}/reviews",
        json={"rating": 5, "comment": "Wonderful story!"},
        headers=h2,
    )
    assert rev_res.status_code == 201

    newest = client.get("/api/v1/library/books?sort=newest").json()
    assert [item["id"] for item in newest["items"]] == [b3, b2, b1]

    oldest = client.get("/api/v1/library/books?sort=oldest").json()
    assert [item["id"] for item in oldest["items"]] == [b1, b2, b3]

    by_rating = client.get("/api/v1/library/books?sort=rating").json()
    assert by_rating["items"][0]["id"] == b1

    # Pagination
    p1 = client.get("/api/v1/library/books?sort=title&page=1&page_size=2").json()
    p2 = client.get("/api/v1/library/books?sort=title&page=2&page_size=2").json()
    assert p1["total"] == 3
    assert len(p1["items"]) == 2
    assert len(p2["items"]) == 1

    # page_size > 50 rejected
    assert client.get("/api/v1/library/books?page_size=51").status_code == 422

    # Book detail: author public-safe, chapters titles only (no content)
    detail = client.get(f"/api/v1/library/books/{b1}")
    assert detail.status_code == 200
    d_json = detail.json()
    assert "email" not in d_json["author"]
    assert "password_hash" not in d_json["author"]
    assert d_json["chapters"][0]["title"] == "Opening"
    assert "content" not in d_json["chapters"][0]

    # Chapter reader
    ch = client.get(f"/api/v1/library/books/{b1}/chapters/1")
    assert ch.status_code == 200
    assert ch.json()["content"]["content"][0]["content"][0]["text"] == "The wind whispered."

    # Unknown book or chapter -> 404
    assert client.get(f"/api/v1/library/books/{uuid.uuid4()}").status_code == 404
    assert client.get(f"/api/v1/library/books/{b1}/chapters/99").status_code == 404


def test_genre_preferences_and_contextual_ai_suggestions(
    client: TestClient, db: Session, monkeypatch
) -> None:
    from app.core.config import settings

    monkeypatch.setattr(settings, "google_api_key", "")
    monkeypatch.setattr(settings, "ai_api_key", "")

    author_headers = _register_and_headers(client, "Aarav Mehta", "aarav@example.com")
    reader_headers = _register_and_headers(client, "Diya Verma", "diya@example.com")
    admin_headers = _create_admin_headers(db, email="rec_admin@example.com")

    # Publish 3 books with distinct genres and tags
    b_cur = _create_and_publish(
        client,
        author_headers,
        admin_headers,
        title="Shadows of Shimla",
        genre="Mystery",
        chapter_text="Fog rolled across the ridge.",
    )
    b_match = _create_and_publish(
        client,
        author_headers,
        admin_headers,
        title="Echoes in the Mist",
        genre="Mystery",
        chapter_text="Clues waited in the mist.",
    )
    b_alt = _create_and_publish(
        client,
        author_headers,
        admin_headers,
        title="Garden of Verses",
        genre="Poetry",
        chapter_text="Roses bloomed at dawn.",
    )

    from sqlalchemy import select
    from app.models.publication import PublishedEdition

    for bid, tags in (
        (b_cur, ["shimla", "detective"]),
        (b_match, ["shimla", "clues"]),
        (b_alt, ["nature", "verse"]),
    ):
        ed = db.scalar(select(PublishedEdition).where(PublishedEdition.book_id == bid))
        assert ed is not None
        ed.tags = tags
    db.flush()

    # Save and read back user's preferred genres
    put_res = client.put(
        "/api/v1/recommendations/preferences",
        json={"genres": ["Poetry", "Fantasy"]},
        headers=reader_headers,
    )
    assert put_res.status_code == 200
    assert put_res.json() == ["Poetry", "Fantasy"]

    get_res = client.get(
        "/api/v1/recommendations/preferences", headers=reader_headers
    )
    assert get_res.status_code == 200
    assert get_res.json() == ["Fantasy", "Poetry"]

    # Positive / reading suggestion from b_cur should rank b_match first (shared #shimla + Mystery)
    pos_res = client.get(
        f"/api/v1/recommendations/suggest?book_id={b_cur}&sentiment=positive&limit=2",
        headers=reader_headers,
    )
    assert pos_res.status_code == 200
    pos_items = pos_res.json()
    assert len(pos_items) == 2
    assert pos_items[0]["book"]["id"] == b_match

    # Negative review suggestion from b_cur should pivot to reader's preferred Poetry book (b_alt)
    neg_res = client.get(
        f"/api/v1/recommendations/suggest?book_id={b_cur}&sentiment=negative&limit=2",
        headers=reader_headers,
    )
    assert neg_res.status_code == 200
    neg_items = neg_res.json()
    assert 1 <= len(neg_items) <= 2
    assert neg_items[0]["book"]["id"] == b_alt

    # Excluding b_match during refresh should suggest b_alt instead
    ref_res = client.get(
        f"/api/v1/recommendations/suggest?book_id={b_cur}&sentiment=positive&limit=4&exclude_ids={b_match}",
        headers=reader_headers,
    )
    assert ref_res.status_code == 200
    ref_items = ref_res.json()
    assert 1 <= len(ref_items) <= 4
    assert all(item["book"]["id"] != b_match for item in ref_items)
