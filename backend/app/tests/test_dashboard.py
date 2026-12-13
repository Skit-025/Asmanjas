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


def _create_admin_headers(db: Session, email: str = "dash_admin@example.com") -> dict[str, str]:
    admin = User(
        name="Dashboard Admin",
        email=email,
        password_hash=hash_password("adminpassword123"),
        role="admin",
    )
    db.add(admin)
    db.flush()
    token = create_access_token(subject=str(admin.id), role="admin")
    return {"Authorization": f"Bearer {token}"}


def _create_submittable_book(
    client: TestClient, headers: dict[str, str], title: str
) -> str:
    book_id = client.post(
        "/api/v1/books",
        json={"title": title, "genre": "Fiction"},
        headers=headers,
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
                        "content": [{"type": "text", "text": "Content."}],
                    }
                ],
            },
        },
        headers=headers,
    )
    return book_id


def test_user_and_admin_dashboards_match_real_counts(
    client: TestClient, db: Session
) -> None:
    author_h = _register_and_headers(client, "Dash Author", "dash_author@example.com")
    other_h = _register_and_headers(client, "Other Author", "other_dash@example.com")
    admin_h = _create_admin_headers(db)

    # Non-admin blocked from admin dashboard
    assert client.get("/api/v1/admin/dashboard", headers=author_h).status_code == 403

    # Create 1 draft for other user (must not appear in author_h's dashboard)
    client.post("/api/v1/books", json={"title": "Other Draft"}, headers=other_h)

    # Author creates: 1 draft, 1 pending_review, 1 published, 1 rejected
    client.post("/api/v1/books", json={"title": "My Draft"}, headers=author_h)

    pending_id = _create_submittable_book(client, author_h, "My Pending")
    client.post(f"/api/v1/books/{pending_id}/submit", headers=author_h)

    pub_id = _create_submittable_book(client, author_h, "My Published")
    pub_req = client.post(
        f"/api/v1/books/{pub_id}/submit", headers=author_h
    ).json()["id"]
    assert (
        client.post(
            f"/api/v1/admin/publications/{pub_req}/approve", headers=admin_h
        ).status_code
        == 200
    )

    rej_id = _create_submittable_book(client, author_h, "My Rejected")
    rej_req = client.post(
        f"/api/v1/books/{rej_id}/submit", headers=author_h
    ).json()["id"]
    assert (
        client.post(
            f"/api/v1/admin/publications/{rej_req}/reject",
            json={"reason": "Needs polish"},
            headers=admin_h,
        ).status_code
        == 200
    )

    user_dash = client.get("/api/v1/dashboard/me", headers=author_h)
    assert user_dash.status_code == 200
    u_data = user_dash.json()
    assert u_data["total_books"] == 4
    assert u_data["draft_count"] == 1
    assert u_data["pending_review_count"] == 1
    assert u_data["published_count"] == 1
    assert u_data["rejected_count"] == 1
    assert len(u_data["recent_books"]) == 4

    admin_dash = client.get("/api/v1/admin/dashboard", headers=admin_h)
    assert admin_dash.status_code == 200
    a_data = admin_dash.json()
    assert a_data["pending_count"] == 1
    assert a_data["approved_count"] == 1
    assert a_data["rejected_count"] == 1
    assert len(a_data["oldest_pending"]) == 1
    assert a_data["oldest_pending"][0]["book_id"] == pending_id
