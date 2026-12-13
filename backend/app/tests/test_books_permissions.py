from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.book import Book


def _register_and_headers(
    client: TestClient, name: str, email: str
) -> dict[str, str]:
    resp = client.post(
        "/api/v1/auth/register",
        json={"name": name, "email": email, "password": "strongpassword123"},
    )
    assert resp.status_code == 201
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_user_b_cannot_read_edit_or_delete_user_a_book_or_chapter(
    client: TestClient,
) -> None:
    headers_a = _register_and_headers(client, "Author A", "author_a@example.com")
    headers_b = _register_and_headers(client, "Author B", "author_b@example.com")

    book_resp = client.post(
        "/api/v1/books",
        json={"title": "A's Secret Book", "description": "Draft", "genre": "Fiction"},
        headers=headers_a,
    )
    assert book_resp.status_code == 201
    book_id = book_resp.json()["id"]

    ch_resp = client.post(
        f"/api/v1/books/{book_id}/chapters",
        json={"title": "Chapter One"},
        headers=headers_a,
    )
    assert ch_resp.status_code == 201
    chapter_id = ch_resp.json()["id"]

    # User B receives 404 (never 403) on User A's private book & chapter
    assert client.get(f"/api/v1/books/{book_id}", headers=headers_b).status_code == 404
    assert (
        client.patch(
            f"/api/v1/books/{book_id}", json={"title": "Hijacked"}, headers=headers_b
        ).status_code
        == 404
    )
    assert (
        client.delete(f"/api/v1/books/{book_id}", headers=headers_b).status_code == 404
    )
    assert (
        client.post(
            f"/api/v1/books/{book_id}/chapters",
            json={"title": "Injected"},
            headers=headers_b,
        ).status_code
        == 404
    )
    assert (
        client.patch(
            f"/api/v1/chapters/{chapter_id}",
            json={"title": "Hijacked Ch"},
            headers=headers_b,
        ).status_code
        == 404
    )
    assert (
        client.put(
            f"/api/v1/chapters/{chapter_id}/content",
            json={"content": {"type": "doc", "content": []}},
            headers=headers_b,
        ).status_code
        == 404
    )
    assert (
        client.delete(
            f"/api/v1/chapters/{chapter_id}", headers=headers_b
        ).status_code
        == 404
    )


def test_edits_and_delete_blocked_when_pending_review_or_published(
    client: TestClient, db: Session
) -> None:
    headers = _register_and_headers(client, "Author Lock", "lock@example.com")

    book_id = client.post(
        "/api/v1/books",
        json={"title": "Locked Book"},
        headers=headers,
    ).json()["id"]

    chapter_id = client.post(
        f"/api/v1/books/{book_id}/chapters",
        json={"title": "Ch 1"},
        headers=headers,
    ).json()["id"]

    book = db.get(Book, book_id)
    assert book is not None

    for locked_status in ("pending_review", "published"):
        book.status = locked_status
        db.flush()

        assert (
            client.patch(
                f"/api/v1/books/{book_id}",
                json={"title": "New Title"},
                headers=headers,
            ).status_code
            == 409
        )
        assert (
            client.delete(f"/api/v1/books/{book_id}", headers=headers).status_code
            == 409
        )
        assert (
            client.post(
                f"/api/v1/books/{book_id}/chapters",
                json={"title": "Ch 2"},
                headers=headers,
            ).status_code
            == 409
        )
        assert (
            client.patch(
                f"/api/v1/chapters/{chapter_id}",
                json={"title": "Renamed"},
                headers=headers,
            ).status_code
            == 409
        )
        assert (
            client.put(
                f"/api/v1/chapters/{chapter_id}/content",
                json={"content": {"type": "doc", "content": []}},
                headers=headers,
            ).status_code
            == 409
        )
        assert (
            client.delete(f"/api/v1/chapters/{chapter_id}", headers=headers).status_code
            == 409
        )

    # Editable and deletable again when rejected
    book.status = "rejected"
    db.flush()
    assert (
        client.patch(
            f"/api/v1/books/{book_id}",
            json={"title": "Revised Title"},
            headers=headers,
        ).status_code
        == 200
    )
    assert client.delete(f"/api/v1/books/{book_id}", headers=headers).status_code == 204


def test_chapters_created_in_order_word_count_and_compacted_on_delete(
    client: TestClient,
) -> None:
    headers = _register_and_headers(client, "Chapter Author", "chapters@example.com")
    book_id = client.post(
        "/api/v1/books", json={"title": "Ordered Book"}, headers=headers
    ).json()["id"]

    tiptap_sample = {
        "type": "doc",
        "content": [
            {
                "type": "paragraph",
                "content": [{"type": "text", "text": "Hello creative world"}],
            }
        ],
    }

    c1 = client.post(
        f"/api/v1/books/{book_id}/chapters",
        json={"title": "First", "content": tiptap_sample},
        headers=headers,
    ).json()
    c2 = client.post(
        f"/api/v1/books/{book_id}/chapters",
        json={"title": "Second"},
        headers=headers,
    ).json()
    c3 = client.post(
        f"/api/v1/books/{book_id}/chapters",
        json={"title": "Third"},
        headers=headers,
    ).json()

    assert c1["position"] == 1
    assert c1["word_count"] == 3
    assert c2["position"] == 2
    assert c2["word_count"] == 0
    assert c3["position"] == 3

    # Autosave updates content & word_count and returns compact payload
    c2_upd = client.put(
        f"/api/v1/chapters/{c2['id']}/content",
        json={"content": tiptap_sample},
        headers=headers,
    )
    assert c2_upd.status_code == 200
    assert set(c2_upd.json().keys()) == {"word_count", "updated_at"}
    assert c2_upd.json()["word_count"] == 3

    # Delete middle chapter -> remaining compact to 1, 2
    del_resp = client.delete(f"/api/v1/chapters/{c2['id']}", headers=headers)
    assert del_resp.status_code == 204

    detail = client.get(f"/api/v1/books/{book_id}", headers=headers).json()
    assert [(ch["title"], ch["position"]) for ch in detail["chapters"]] == [
        ("First", 1),
        ("Third", 2),
    ]

    # Reorder remaining chapters
    reorder_resp = client.patch(
        f"/api/v1/books/{book_id}/chapters/reorder",
        json={"chapter_ids": [c3["id"], c1["id"]]},
        headers=headers,
    )
    assert reorder_resp.status_code == 200
    assert [(ch["title"], ch["position"]) for ch in reorder_resp.json()] == [
        ("Third", 1),
        ("First", 2),
    ]


def test_autosave_rapid_saves_malformed_and_oversized_payloads(
    client: TestClient,
) -> None:
    headers = _register_and_headers(client, "Autosave Writer", "autosave@example.com")
    book_id = client.post(
        "/api/v1/books", json={"title": "Autosave Book"}, headers=headers
    ).json()["id"]
    chapter_id = client.post(
        f"/api/v1/books/{book_id}/chapters",
        json={"title": "Draft Chapter"},
        headers=headers,
    ).json()["id"]

    # Rapid repeated saves
    for n in range(1, 6):
        words = " ".join(f"word{i}" for i in range(n))
        resp = client.put(
            f"/api/v1/chapters/{chapter_id}/content",
            json={
                "content": {
                    "type": "doc",
                    "content": [
                        {
                            "type": "paragraph",
                            "content": [{"type": "text", "text": words}],
                        }
                    ],
                }
            },
            headers=headers,
        )
        assert resp.status_code == 200
        assert set(resp.json().keys()) == {"word_count", "updated_at"}
        assert resp.json()["word_count"] == n

    # Malformed Tiptap JSON rejected
    for bad_doc in (
        {"type": "paragraph", "content": []},
        {"type": "doc", "content": "not-a-list"},
        {"content": []},
    ):
        bad_resp = client.put(
            f"/api/v1/chapters/{chapter_id}/content",
            json={"content": bad_doc},
            headers=headers,
        )
        assert bad_resp.status_code == 422
        assert bad_resp.json()["error"]["code"] == "validation_error"

    # Oversized payload (> 1 MB) rejected
    huge_text = "a" * (1_048_576 + 100)
    oversized_resp = client.put(
        f"/api/v1/chapters/{chapter_id}/content",
        json={
            "content": {
                "type": "doc",
                "content": [
                    {
                        "type": "paragraph",
                        "content": [{"type": "text", "text": huge_text}],
                    }
                ],
            }
        },
        headers=headers,
    )
    assert oversized_resp.status_code == 400
    assert oversized_resp.json()["error"]["code"] == "bad_request"


def test_reorder_validation_and_multi_chapter_rotation(
    client: TestClient,
) -> None:
    headers = _register_and_headers(client, "Reorder Writer", "reorder@example.com")
    book_id = client.post(
        "/api/v1/books", json={"title": "Reorder Book"}, headers=headers
    ).json()["id"]

    c1 = client.post(
        f"/api/v1/books/{book_id}/chapters", json={"title": "C1"}, headers=headers
    ).json()["id"]
    c2 = client.post(
        f"/api/v1/books/{book_id}/chapters", json={"title": "C2"}, headers=headers
    ).json()["id"]
    c3 = client.post(
        f"/api/v1/books/{book_id}/chapters", json={"title": "C3"}, headers=headers
    ).json()["id"]

    # Rotate 3 chapters: [C3, C1, C2]
    ok = client.patch(
        f"/api/v1/books/{book_id}/chapters/reorder",
        json={"chapter_ids": [c3, c1, c2]},
        headers=headers,
    )
    assert ok.status_code == 200
    assert [(ch["title"], ch["position"]) for ch in ok.json()] == [
        ("C3", 1),
        ("C1", 2),
        ("C2", 3),
    ]

    # Duplicate IDs rejected
    dup = client.patch(
        f"/api/v1/books/{book_id}/chapters/reorder",
        json={"chapter_ids": [c1, c1, c2]},
        headers=headers,
    )
    assert dup.status_code == 400

    # Missing ID rejected
    missing = client.patch(
        f"/api/v1/books/{book_id}/chapters/reorder",
        json={"chapter_ids": [c1, c2]},
        headers=headers,
    )
    assert missing.status_code == 400

    # Unknown ID rejected
    unknown = client.patch(
        f"/api/v1/books/{book_id}/chapters/reorder",
        json={"chapter_ids": [c1, c2, "00000000-0000-0000-0000-000000000000"]},
        headers=headers,
    )
    assert unknown.status_code == 400

    # Empty list rejected
    empty = client.patch(
        f"/api/v1/books/{book_id}/chapters/reorder",
        json={"chapter_ids": []},
        headers=headers,
    )
    assert empty.status_code == 422


def test_admin_can_delete_any_book(client: TestClient, db: Session) -> None:
    from app.core.security import create_access_token, hash_password
    from app.models.user import User

    writer_headers = _register_and_headers(client, "Writer X", "writerx@example.com")
    book_id = client.post(
        "/api/v1/books", json={"title": "Target Book"}, headers=writer_headers
    ).json()["id"]

    admin = User(
        name="Super Admin",
        email="superadmin@example.com",
        password_hash=hash_password("AdminPass123"),
        role="admin",
    )
    db.add(admin)
    db.flush()
    admin_headers = {
        "Authorization": f"Bearer {create_access_token(str(admin.id), 'admin')}"
    }

    del_resp = client.delete(f"/api/v1/books/{book_id}", headers=admin_headers)
    assert del_resp.status_code == 204
    assert client.get(f"/api/v1/books/{book_id}", headers=writer_headers).status_code == 404
