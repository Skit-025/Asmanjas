from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password
from app.models.user import User


def _register_and_headers(
    client: TestClient, name: str, email: str
) -> tuple[str, dict[str, str]]:
    resp = client.post(
        "/api/v1/auth/register",
        json={"name": name, "email": email, "password": "strongpassword123"},
    )
    assert resp.status_code == 201
    data = resp.json()
    return data["user"]["id"], {"Authorization": f"Bearer {data['access_token']}"}


def test_comments_follows_notifications_and_portfolio(
    client: TestClient, db: Session
) -> None:
    author_id, author_h = _register_and_headers(client, "Port Author", "port_a@example.com")
    _, reader_h = _register_and_headers(client, "Port Reader", "port_r@example.com")

    admin = User(
        name="Admin",
        email="comm_admin@example.com",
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
        json={"title": "Community Book", "genre": "Fiction"},
        headers=author_h,
    ).json()["id"]
    client.post(
        f"/api/v1/books/{book_id}/chapters",
        json={
            "title": "Ch 1",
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

    # Follow author & check portfolio + notification
    assert client.post(f"/api/v1/follows/{author_id}", headers=reader_h).status_code == 204
    portfolio = client.get(f"/api/v1/profiles/{author_id}").json()
    assert portfolio["follower_count"] == 1
    assert len(portfolio["published_books"]) == 1

    # Comment + reply
    c1 = client.post(
        f"/api/v1/books/{book_id}/comments",
        json={"body": "Great chapter!"},
        headers=reader_h,
    )
    assert c1.status_code == 201
    c1_id = c1.json()["id"]

    reply = client.post(
        f"/api/v1/books/{book_id}/comments",
        json={"body": "Thank you!", "parent_id": c1_id},
        headers=author_h,
    )
    assert reply.status_code == 201

    comments = client.get(f"/api/v1/library/books/{book_id}/comments").json()
    assert len(comments) == 2

    # Notifications delivered to author (approval + follower + comment) and reader (reply)
    author_notifs = client.get("/api/v1/notifications", headers=author_h).json()
    assert len(author_notifs) >= 3
    reader_notifs = client.get("/api/v1/notifications", headers=reader_h).json()
    assert any(n["kind"] == "comment_reply" for n in reader_notifs)
