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


def _create_admin_headers(db: Session, email: str = "rev_admin@example.com") -> dict[str, str]:
    admin = User(
        name="Review Admin",
        email=email,
        password_hash=hash_password("adminpassword123"),
        role="admin",
    )
    db.add(admin)
    db.flush()
    token = create_access_token(subject=str(admin.id), role="admin")
    return {"Authorization": f"Bearer {token}"}


def _publish_book(
    client: TestClient,
    author_headers: dict[str, str],
    admin_headers: dict[str, str],
    title: str = "Reviewed Novel",
) -> str:
    book_id = client.post(
        "/api/v1/books",
        json={"title": title, "genre": "Fiction"},
        headers=author_headers,
    ).json()["id"]
    client.post(
        f"/api/v1/books/{book_id}/chapters",
        json={
            "title": "Chapter 1",
            "content": {
                "type": "doc",
                "content": [
                    {
                        "type": "paragraph",
                        "content": [{"type": "text", "text": "Great story."}],
                    }
                ],
            },
        },
        headers=author_headers,
    )
    req_id = client.post(
        f"/api/v1/books/{book_id}/submit", headers=author_headers
    ).json()["id"]
    assert (
        client.post(
            f"/api/v1/admin/publications/{req_id}/approve", headers=admin_headers
        ).status_code
        == 200
    )
    return book_id


def test_review_rules_and_library_averages(
    client: TestClient, db: Session
) -> None:
    author_h = _register_and_headers(client, "Author Rev", "author_rev@example.com")
    reader1_h = _register_and_headers(client, "Reader One", "reader1@example.com")
    reader2_h = _register_and_headers(client, "Reader Two", "reader2@example.com")
    admin_h = _create_admin_headers(db)

    book_id = _publish_book(client, author_h, admin_h)

    # Draft book cannot be reviewed
    draft_id = client.post(
        "/api/v1/books", json={"title": "Unpublished Draft"}, headers=author_h
    ).json()["id"]
    assert (
        client.post(
            f"/api/v1/books/{draft_id}/reviews",
            json={"rating": 5, "text": "Nice"},
            headers=reader1_h,
        ).status_code
        == 404
    )

    # Author cannot review own book
    own = client.post(
        f"/api/v1/books/{book_id}/reviews",
        json={"rating": 5, "text": "Best book ever"},
        headers=author_h,
    )
    assert own.status_code == 403

    # Validation: rating out of 1..5 and text too long
    assert (
        client.post(
            f"/api/v1/books/{book_id}/reviews",
            json={"rating": 6, "text": "Too high"},
            headers=reader1_h,
        ).status_code
        == 422
    )
    assert (
        client.post(
            f"/api/v1/books/{book_id}/reviews",
            json={"rating": 4, "text": "a" * 2001},
            headers=reader1_h,
        ).status_code
        == 422
    )

    # Reader 1 reviews with 5
    r1 = client.post(
        f"/api/v1/books/{book_id}/reviews",
        json={"rating": 5, "text": "Loved it!"},
        headers=reader1_h,
    )
    assert r1.status_code == 201
    assert r1.json()["reviewer_name"] == "Reader One"

    # Duplicate review by Reader 1 blocked
    dup = client.post(
        f"/api/v1/books/{book_id}/reviews",
        json={"rating": 4, "text": "Again"},
        headers=reader1_h,
    )
    assert dup.status_code == 409

    # Reader 2 reviews with 4 -> average = 4.5, count = 2
    r2 = client.post(
        f"/api/v1/books/{book_id}/reviews",
        json={"rating": 4, "text": "Solid read."},
        headers=reader2_h,
    )
    assert r2.status_code == 201

    # Public reviews listing with pagination
    rev_page = client.get(f"/api/v1/library/books/{book_id}/reviews?page=1&page_size=1")
    assert rev_page.status_code == 200
    assert rev_page.json()["total"] == 2
    assert len(rev_page.json()["items"]) == 1

    # Library list & detail reflect accurate average_rating and review_count
    lib_list = client.get("/api/v1/library/books").json()
    item = next(i for i in lib_list["items"] if i["id"] == book_id)
    assert item["average_rating"] == 4.5
    assert item["review_count"] == 2

    lib_detail = client.get(f"/api/v1/library/books/{book_id}").json()
    assert lib_detail["average_rating"] == 4.5
    assert lib_detail["review_count"] == 2


def test_review_edit_within_1h_and_delete_by_owner_or_admin(
    client: TestClient, db: Session
) -> None:
    from datetime import UTC, datetime, timedelta
    import uuid as _uuid

    from app.models.review import Review

    author_h = _register_and_headers(client, "Author Rev2", "author_rev2@example.com")
    reader1_h = _register_and_headers(client, "Reader A", "readera@example.com")
    reader2_h = _register_and_headers(client, "Reader B", "readerb@example.com")
    admin_h = _create_admin_headers(db, email="rev_admin2@example.com")

    book_id = _publish_book(client, author_h, admin_h)

    r1 = client.post(
        f"/api/v1/books/{book_id}/reviews",
        json={"rating": 4, "text": "Initial review"},
        headers=reader1_h,
    )
    assert r1.status_code == 201
    r1_id = r1.json()["id"]

    # Another non-admin user cannot edit or delete Reader A's review
    assert (
        client.patch(
            f"/api/v1/reviews/{r1_id}",
            json={"rating": 1, "text": "Tampered"},
            headers=reader2_h,
        ).status_code
        == 403
    )
    assert (
        client.delete(f"/api/v1/reviews/{r1_id}", headers=reader2_h).status_code == 403
    )

    # Owner can edit within 1 hour
    edited = client.patch(
        f"/api/v1/reviews/{r1_id}",
        json={"rating": 5, "text": "Updated within 1 hour"},
        headers=reader1_h,
    )
    assert edited.status_code == 200
    assert edited.json()["rating"] == 5
    assert edited.json()["text"] == "Updated within 1 hour"

    # After 1 hour, edit is forbidden
    rev_row = db.get(Review, _uuid.UUID(r1_id))
    assert rev_row is not None
    rev_row.created_at = datetime.now(UTC) - timedelta(hours=1, minutes=2)
    db.commit()

    late_edit = client.patch(
        f"/api/v1/reviews/{r1_id}",
        json={"rating": 2, "text": "Too late"},
        headers=reader1_h,
    )
    assert late_edit.status_code == 403

    # Owner can still delete their own review even after 1 hour
    del_owner = client.delete(f"/api/v1/reviews/{r1_id}", headers=reader1_h)
    assert del_owner.status_code == 204

    # Reader B posts a review and admin deletes it
    r2 = client.post(
        f"/api/v1/books/{book_id}/reviews",
        json={"rating": 3, "text": "Admin moderation test"},
        headers=reader2_h,
    )
    assert r2.status_code == 201
    r2_id = r2.json()["id"]

    del_admin = client.delete(f"/api/v1/reviews/{r2_id}", headers=admin_h)
    assert del_admin.status_code == 204


def test_profanity_filter_and_report_moderation_queue(
    client: TestClient, db: Session
) -> None:
    author_h = _register_and_headers(client, "Author Mod", "author_mod@example.com")
    reader1_h = _register_and_headers(client, "Reader Mod1", "readermod1@example.com")
    reader2_h = _register_and_headers(client, "Reader Mod2", "readermod2@example.com")
    admin_h = _create_admin_headers(db, email="mod_admin@example.com")

    book_id = _publish_book(client, author_h, admin_h)

    # Profanity and obfuscated slang rejected on create
    bad = client.post(
        f"/api/v1/books/{book_id}/reviews",
        json={"rating": 1, "text": "This is f*cking bullsh1t"},
        headers=reader1_h,
    )
    assert bad.status_code == 400

    # Clean literary review succeeds (no false positives on 'classic' / 'passion')
    good = client.post(
        f"/api/v1/books/{book_id}/reviews",
        json={"rating": 5, "text": "A classic story full of passion."},
        headers=reader1_h,
    )
    assert good.status_code == 201
    rev_id = good.json()["id"]

    # Profanity rejected on edit too
    bad_edit = client.patch(
        f"/api/v1/reviews/{rev_id}",
        json={"text": "You are an asshole"},
        headers=reader1_h,
    )
    assert bad_edit.status_code == 400

    # Author of the review cannot report their own review
    self_rep = client.post(
        "/api/v1/reports",
        json={
            "target_type": "review",
            "target_id": rev_id,
            "reason": "Testing self report",
        },
        headers=reader1_h,
    )
    assert self_rep.status_code == 400
    assert "own review" in self_rep.json()["error"]["message"].lower()

    # Another user reports the review
    rep = client.post(
        "/api/v1/reports",
        json={
            "target_type": "review",
            "target_id": rev_id,
            "reason": "Offensive tone toward readers",
        },
        headers=reader2_h,
    )
    assert rep.status_code == 201
    rep_id = rep.json()["id"]

    # Non-admin cannot view admin reports
    assert client.get("/api/v1/admin/reports", headers=reader2_h).status_code == 403

    # Admin sees reported review with full context and deletes it
    reports = client.get("/api/v1/admin/reports", headers=admin_h)
    assert reports.status_code == 200
    items = reports.json()
    assert len(items) == 1
    assert items[0]["id"] == rep_id
    assert items[0]["target_text"] == "A classic story full of passion."
    assert items[0]["reporter_name"] == "Reader Mod2"

    del_resp = client.delete(
        f"/api/v1/admin/reports/{rep_id}/target", headers=admin_h
    )
    assert del_resp.status_code == 204

    # Report queue is now empty and review is gone
    assert client.get("/api/v1/admin/reports", headers=admin_h).json() == []
    assert (
        client.get(f"/api/v1/library/books/{book_id}/reviews").json()["total"] == 0
    )
