from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password
from app.models.publication import PublicationRequest, PublishedEdition
from app.models.user import User


def _register_and_headers(
    client: TestClient, name: str, email: str
) -> tuple[str, dict[str, str]]:
    resp = client.post(
        "/api/v1/auth/register",
        json={"name": name, "email": email, "password": "StrongPassword123!"},
    )
    assert resp.status_code == 201
    data = resp.json()
    return data["user"]["id"], {"Authorization": f"Bearer {data['access_token']}"}


def _create_admin_headers(db: Session, email: str = "admin_pub@example.com") -> tuple[str, dict[str, str]]:
    admin = User(
        name="Chief Editor",
        email=email,
        password_hash=hash_password("adminpassword123"),
        role="admin",
    )
    db.add(admin)
    db.flush()
    token = create_access_token(subject=str(admin.id), role="admin")
    return str(admin.id), {"Authorization": f"Bearer {token}"}


def _create_book_with_chapter(
    client: TestClient,
    headers: dict[str, str],
    title: str = "Published Tale",
    text: str = "Once upon a time in Asmanjas.",
) -> tuple[str, str]:
    book_id = client.post(
        "/api/v1/books",
        json={"title": title, "description": "A story", "genre": "Fiction"},
        headers=headers,
    ).json()["id"]
    ch_id = client.post(
        f"/api/v1/books/{book_id}/chapters",
        json={
            "title": "Chapter 1",
            "content": {
                "type": "doc",
                "content": [
                    {
                        "type": "paragraph",
                        "content": [{"type": "text", "text": text}],
                    }
                ],
            },
        },
        headers=headers,
    ).json()["id"]
    return book_id, ch_id


def test_submit_requires_nonempty_chapter(client: TestClient) -> None:
    _, headers = _register_and_headers(client, "Author Empty", "empty_sub@example.com")
    book_id = client.post(
        "/api/v1/books", json={"title": "Empty Book"}, headers=headers
    ).json()["id"]

    # No chapters
    assert client.post(f"/api/v1/books/{book_id}/submit", headers=headers).status_code == 400

    # Chapter with empty doc
    client.post(
        f"/api/v1/books/{book_id}/chapters",
        json={"title": "Blank Chapter"},
        headers=headers,
    )
    assert client.post(f"/api/v1/books/{book_id}/submit", headers=headers).status_code == 400


def test_full_submit_approve_snapshot_immutable_and_double_approve_fails(
    client: TestClient, db: Session
) -> None:
    _, author_headers = _register_and_headers(client, "Author One", "pub_author@example.com")
    _, admin_headers = _create_admin_headers(db)

    book_id, chapter_id = _create_book_with_chapter(client, author_headers)

    submit = client.post(f"/api/v1/books/{book_id}/submit", headers=author_headers)
    assert submit.status_code == 201
    req_id = submit.json()["id"]
    assert submit.json()["status"] == "pending"

    # Pending list (oldest first) and detail
    pending = client.get("/api/v1/admin/publications/pending", headers=admin_headers)
    assert pending.status_code == 200
    assert pending.json()["total"] == 1
    assert pending.json()["items"][0]["id"] == req_id

    detail = client.get(f"/api/v1/admin/publications/{req_id}", headers=admin_headers)
    assert detail.status_code == 200
    assert detail.json()["chapters"][0]["title"] == "Chapter 1"

    # Approve
    approve = client.post(
        f"/api/v1/admin/publications/{req_id}/approve", headers=admin_headers
    )
    assert approve.status_code == 200
    edition = approve.json()
    assert edition["version"] == 1
    assert edition["title"] == "Published Tale"
    assert edition["snapshot"]["chapters"][0]["title"] == "Chapter 1"

    # Double approve fails
    double = client.post(
        f"/api/v1/admin/publications/{req_id}/approve", headers=admin_headers
    )
    assert double.status_code == 409

    # Owner cannot edit published book or chapter, and snapshot stays identical
    assert (
        client.patch(
            f"/api/v1/books/{book_id}",
            json={"title": "Mutated Title"},
            headers=author_headers,
        ).status_code
        == 409
    )
    assert (
        client.put(
            f"/api/v1/chapters/{chapter_id}/content",
            json={"content": {"type": "doc", "content": []}},
            headers=author_headers,
        ).status_code
        == 409
    )

    stored_edition = db.scalar(
        select(PublishedEdition).where(PublishedEdition.request_id == req_id)
    )
    assert stored_edition is not None
    assert stored_edition.snapshot == edition["snapshot"]


def test_reject_requires_reason_then_edit_and_resubmit(
    client: TestClient, db: Session
) -> None:
    _, author_headers = _register_and_headers(client, "Author Two", "rej_author@example.com")
    _, admin_headers = _create_admin_headers(db, email="admin_rej@example.com")

    book_id, _ = _create_book_with_chapter(client, author_headers)
    req1_id = client.post(
        f"/api/v1/books/{book_id}/submit", headers=author_headers
    ).json()["id"]

    # Empty/whitespace reason fails
    assert (
        client.post(
            f"/api/v1/admin/publications/{req1_id}/reject",
            json={"reason": ""},
            headers=admin_headers,
        ).status_code
        == 422
    )
    assert (
        client.post(
            f"/api/v1/admin/publications/{req1_id}/reject",
            json={"reason": "   "},
            headers=admin_headers,
        ).status_code
        == 400
    )

    # Reject with valid reason
    rej = client.post(
        f"/api/v1/admin/publications/{req1_id}/reject",
        json={"reason": "Please expand chapter 1."},
        headers=admin_headers,
    )
    assert rej.status_code == 200
    assert rej.json()["status"] == "rejected"

    # Author sees rejected status & reason on GET /books/{id}
    book_detail = client.get(f"/api/v1/books/{book_id}", headers=author_headers).json()
    assert book_detail["status"] == "rejected"
    assert book_detail["rejection_reason"] == "Please expand chapter 1."

    # Author edits and resubmits -> creates a new request
    assert (
        client.patch(
            f"/api/v1/books/{book_id}",
            json={"title": "Expanded Tale"},
            headers=author_headers,
        ).status_code
        == 200
    )
    req2 = client.post(f"/api/v1/books/{book_id}/submit", headers=author_headers)
    assert req2.status_code == 201
    req2_id = req2.json()["id"]
    assert req2_id != req1_id

    all_reqs = list(
        db.scalars(
            select(PublicationRequest).where(PublicationRequest.book_id == book_id)
        ).all()
    )
    assert len(all_reqs) == 2

    # Admin approves resubmission
    approved = client.post(
        f"/api/v1/admin/publications/{req2_id}/approve", headers=admin_headers
    )
    assert approved.status_code == 200
    assert approved.json()["title"] == "Expanded Tale"
    assert approved.json()["version"] == 1


def test_non_admin_gets_403_and_admin_cannot_approve_own_book(
    client: TestClient, db: Session
) -> None:
    _, user_headers = _register_and_headers(client, "Normal Reader", "norm_pub@example.com")
    _, admin_headers = _create_admin_headers(db, email="admin_self@example.com")

    assert (
        client.get("/api/v1/admin/publications/pending", headers=user_headers).status_code
        == 403
    )

    # Admin writes and submits their own book
    own_book_id, _ = _create_book_with_chapter(client, admin_headers, title="Admin Book")
    own_req_id = client.post(
        f"/api/v1/books/{own_book_id}/submit", headers=admin_headers
    ).json()["id"]

    self_approve = client.post(
        f"/api/v1/admin/publications/{own_req_id}/approve", headers=admin_headers
    )
    assert self_approve.status_code == 403
    assert self_approve.json()["error"]["code"] == "forbidden"
