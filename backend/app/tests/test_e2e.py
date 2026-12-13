import uuid

import httpx
import pytest
import respx
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.rate_limit import ai_rate_limiter
from app.core.security import create_access_token, hash_password
from app.models.user import User


def test_full_v1_end_to_end_flow(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    ai_rate_limiter.reset()
    monkeypatch.setattr(settings, "ai_api_key", "e2e-test-key")
    monkeypatch.setattr(settings, "ai_model", "test-model")

    # 1. Register author
    author_reg = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Ananya Verma",
            "email": "ananya@example.com",
            "password": "strongpassword123",
        },
    )
    assert author_reg.status_code == 201
    author_headers = {"Authorization": f"Bearer {author_reg.json()['access_token']}"}

    # 2. Create book + 2 chapters
    book_resp = client.post(
        "/api/v1/books",
        json={
            "title": "Monsoon Letters",
            "description": "Stories from the coast.",
            "genre": "Literary",
        },
        headers=author_headers,
    )
    assert book_resp.status_code == 201
    book_id = book_resp.json()["id"]

    ch1 = client.post(
        f"/api/v1/books/{book_id}/chapters",
        json={"title": "Rain"},
        headers=author_headers,
    ).json()
    ch2 = client.post(
        f"/api/v1/books/{book_id}/chapters",
        json={"title": "Harbor"},
        headers=author_headers,
    ).json()

    # 3. Autosave content
    save1 = client.put(
        f"/api/v1/chapters/{ch1['id']}/content",
        json={
            "content": {
                "type": "doc",
                "content": [
                    {
                        "type": "paragraph",
                        "content": [{"type": "text", "text": "The rain fell softly."}],
                    }
                ],
            }
        },
        headers=author_headers,
    )
    assert save1.status_code == 200
    assert save1.json()["word_count"] == 4

    save2 = client.put(
        f"/api/v1/chapters/{ch2['id']}/content",
        json={
            "content": {
                "type": "doc",
                "content": [
                    {
                        "type": "paragraph",
                        "content": [{"type": "text", "text": "Boats waited at dawn."}],
                    }
                ],
            }
        },
        headers=author_headers,
    )
    assert save2.status_code == 200
    assert save2.json()["word_count"] == 4

    # 4. Mocked AI suggestion (does NOT mutate chapter in DB)
    gateway_url = f"{settings.ai_base_url.rstrip('/')}/chat/completions"
    with respx.mock() as mock:
        mock.post(gateway_url).mock(
            return_value=httpx.Response(
                200,
                json={
                    "choices": [
                        {"message": {"content": "The rain fell gently."}}
                    ]
                },
            )
        )
        ai_resp = client.post(
            "/api/v1/ai/improve",
            json={"text": "The rain fell softly."},
            headers=author_headers,
        )
        assert ai_resp.status_code == 200
        assert ai_resp.json()["suggestion"] == "The rain fell gently."

    book_before_submit = client.get(
        f"/api/v1/books/{book_id}", headers=author_headers
    ).json()
    assert (
        book_before_submit["chapters"][0]["content"]["content"][0]["content"][0]["text"]
        == "The rain fell softly."
    )

    # 5. Submit for review
    submit = client.post(f"/api/v1/books/{book_id}/submit", headers=author_headers)
    assert submit.status_code == 201
    req_id = submit.json()["id"]

    # 6. Admin approves
    admin = User(
        name="E2E Admin",
        email="e2e_admin@example.com",
        password_hash=hash_password("adminpassword123"),
        role="admin",
    )
    db.add(admin)
    db.flush()
    admin_headers = {
        "Authorization": f"Bearer {create_access_token(subject=str(admin.id), role='admin')}"
    }

    approve = client.post(
        f"/api/v1/admin/publications/{req_id}/approve", headers=admin_headers
    )
    assert approve.status_code == 200
    assert approve.json()["version"] == 1

    # 7. Second user reads and reviews
    reader_reg = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Rohan Mehta",
            "email": "rohan@example.com",
            "password": "strongpassword123",
        },
    )
    assert reader_reg.status_code == 201
    reader_headers = {"Authorization": f"Bearer {reader_reg.json()['access_token']}"}

    lib_list = client.get("/api/v1/library/books?q=Monsoon").json()
    assert lib_list["total"] == 1
    assert lib_list["items"][0]["id"] == book_id

    lib_detail = client.get(f"/api/v1/library/books/{book_id}").json()
    assert len(lib_detail["chapters"]) == 2

    ch_read = client.get(f"/api/v1/library/books/{book_id}/chapters/2").json()
    assert ch_read["title"] == "Harbor"

    review = client.post(
        f"/api/v1/books/{book_id}/reviews",
        json={"rating": 5, "text": "Evocative and concise."},
        headers=reader_headers,
    )
    assert review.status_code == 201

    lib_after_review = client.get(f"/api/v1/library/books/{book_id}").json()
    assert lib_after_review["average_rating"] == 5.0
    assert lib_after_review["review_count"] == 1

    # 8. Dashboards reflect exact counts
    author_dash = client.get("/api/v1/dashboard/me", headers=author_headers).json()
    assert author_dash["total_books"] == 1
    assert author_dash["published_count"] == 1
    assert author_dash["draft_count"] == 0

    admin_dash = client.get("/api/v1/admin/dashboard", headers=admin_headers).json()
    assert admin_dash["approved_count"] == 1
    assert admin_dash["pending_count"] == 0


def test_security_matrix_auth_and_admin_guards(client: TestClient) -> None:
    fake_id = str(uuid.uuid4())
    protected_endpoints = [
        ("GET", "/api/v1/auth/me"),
        ("PATCH", "/api/v1/users/me"),
        ("PATCH", "/api/v1/users/me/settings"),
        ("POST", "/api/v1/books"),
        ("GET", "/api/v1/books/my"),
        ("GET", f"/api/v1/books/{fake_id}"),
        ("PATCH", f"/api/v1/books/{fake_id}"),
        ("DELETE", f"/api/v1/books/{fake_id}"),
        ("POST", f"/api/v1/books/{fake_id}/chapters"),
        ("PATCH", f"/api/v1/chapters/{fake_id}"),
        ("PUT", f"/api/v1/chapters/{fake_id}/content"),
        ("PATCH", f"/api/v1/books/{fake_id}/chapters/reorder"),
        ("DELETE", f"/api/v1/chapters/{fake_id}"),
        ("POST", f"/api/v1/books/{fake_id}/submit"),
        ("POST", f"/api/v1/books/{fake_id}/reviews"),
        ("POST", "/api/v1/ai/grammar"),
        ("POST", "/api/v1/ai/improve"),
        ("POST", "/api/v1/ai/fix-transcript"),
        ("GET", "/api/v1/dashboard/me"),
    ]
    for method, path in protected_endpoints:
        resp = client.request(method, path)
        assert resp.status_code == 401, f"Expected 401 on {method} {path}, got {resp.status_code}"

    # Register normal user and verify all admin routes return 403
    reg = client.post(
        "/api/v1/auth/register",
        json={"name": "Sec User", "email": "sec@example.com", "password": "strongpassword123"},
    )
    user_headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    admin_endpoints = [
        ("GET", "/api/v1/admin/publications/pending"),
        ("GET", f"/api/v1/admin/publications/{fake_id}"),
        ("POST", f"/api/v1/admin/publications/{fake_id}/approve"),
        ("POST", f"/api/v1/admin/publications/{fake_id}/reject"),
        ("GET", "/api/v1/admin/dashboard"),
    ]
    for method, path in admin_endpoints:
        resp = client.request(method, path, headers=user_headers)
        assert resp.status_code == 403, f"Expected 403 on {method} {path}, got {resp.status_code}"
