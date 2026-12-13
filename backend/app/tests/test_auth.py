from datetime import timedelta

import pytest
from fastapi import Depends
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.dependencies import require_admin
from app.core.security import create_access_token, hash_password
from app.models.user import User


def test_register_success_lowercases_email(client: TestClient) -> None:
    response = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Aarav Sharma",
            "email": "Aarav.Sharma@Example.COM",
            "password": "StrongPassword123!",
        },
    )
    assert response.status_code == 201
    data = response.json()
    assert data["token_type"] == "bearer"
    assert data["access_token"]
    user = data["user"]
    assert user["email"] == "aarav.sharma@example.com"
    assert user["role"] == "user"
    assert user["ai_enabled"] is True
    assert "password_hash" not in user


def test_register_short_password_rejected(client: TestClient) -> None:
    response = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Short Pass",
            "email": "short@example.com",
            "password": "1234567",
        },
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"


def test_register_duplicate_email_returns_409(client: TestClient) -> None:
    payload = {
        "name": "Writer One",
        "email": "writer@example.com",
        "password": "StrongPassword123!",
    }
    first = client.post("/api/v1/auth/register", json=payload)
    assert first.status_code == 201

    second = client.post(
        "/api/v1/auth/register",
        json={**payload, "email": "WRITER@EXAMPLE.COM"},
    )
    assert second.status_code == 409
    assert second.json()["error"]["code"] == "conflict"


def test_login_ok_and_constant_fail_error(client: TestClient) -> None:
    client.post(
        "/api/v1/auth/register",
        json={
            "name": "Writer Two",
            "email": "writer2@example.com",
            "password": "StrongPassword123!",
        },
    )

    ok = client.post(
        "/api/v1/auth/login",
        json={"email": "WRITER2@example.com", "password": "StrongPassword123!"},
    )
    assert ok.status_code == 200
    assert ok.json()["access_token"]

    bad_pw = client.post(
        "/api/v1/auth/login",
        json={"email": "writer2@example.com", "password": "wrongpassword"},
    )
    bad_email = client.post(
        "/api/v1/auth/login",
        json={"email": "nobody@example.com", "password": "wrongpassword"},
    )
    assert bad_pw.status_code == 401
    assert bad_email.status_code == 401
    assert bad_pw.json() == bad_email.json()


def test_me_with_and_without_token(client: TestClient) -> None:
    no_token = client.get("/api/v1/auth/me")
    assert no_token.status_code == 401

    reg = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Me User",
            "email": "me@example.com",
            "password": "StrongPassword123!",
        },
    )
    token = reg.json()["access_token"]

    with_token = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert with_token.status_code == 200
    assert with_token.json()["email"] == "me@example.com"


def test_expired_and_invalid_tokens(client: TestClient) -> None:
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Token User",
            "email": "token@example.com",
            "password": "StrongPassword123!",
        },
    )
    user_id = reg.json()["user"]["id"]

    expired_token = create_access_token(
        subject=user_id,
        role="user",
        expires_delta=timedelta(minutes=-5),
    )
    expired_resp = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {expired_token}"},
    )
    assert expired_resp.status_code == 401

    invalid_resp = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": "Bearer not.a.valid.jwt"},
    )
    assert invalid_resp.status_code == 401


def test_require_admin_returns_403_for_normal_user(
    client: TestClient, db: Session
) -> None:
    @client.app.get("/api/v1/_test/admin-only")
    def admin_only_probe(_admin: User = Depends(require_admin)) -> dict[str, bool]:
        return {"ok": True}

    reg = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Normal User",
            "email": "normal@example.com",
            "password": "StrongPassword123!",
        },
    )
    user_token = reg.json()["access_token"]

    forbidden = client.get(
        "/api/v1/_test/admin-only",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert forbidden.status_code == 403
    assert forbidden.json()["error"]["code"] == "forbidden"

    admin = User(
        name="Admin User",
        email="admin@example.com",
        password_hash=hash_password("adminpassword123"),
        role="admin",
    )
    db.add(admin)
    db.flush()

    admin_token = create_access_token(subject=str(admin.id), role="admin")
    allowed = client.get(
        "/api/v1/_test/admin-only",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert allowed.status_code == 200
    assert allowed.json() == {"ok": True}


def test_toggle_ai_enabled_and_profile_update(client: TestClient, db: Session) -> None:
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Settings User",
            "email": "settings@example.com",
            "password": "StrongPassword123!",
        },
    )
    token = reg.json()["access_token"]
    user_id = reg.json()["user"]["id"]
    headers = {"Authorization": f"Bearer {token}"}

    toggled_off = client.patch(
        "/api/v1/users/me/settings",
        json={"ai_enabled": False},
        headers=headers,
    )
    assert toggled_off.status_code == 200
    assert toggled_off.json()["ai_enabled"] is False

    # Re-fetch via /auth/me to confirm persistence
    me_after = client.get("/api/v1/auth/me", headers=headers)
    assert me_after.status_code == 200
    assert me_after.json()["ai_enabled"] is False

    profile_upd = client.patch(
        "/api/v1/users/me",
        json={"name": "Updated Writer", "bio": "Writes fiction."},
        headers=headers,
    )
    assert profile_upd.status_code == 200
    assert profile_upd.json()["name"] == "Updated Writer"
    assert profile_upd.json()["bio"] == "Writes fiction."

    public_profile = client.get(f"/api/v1/users/{user_id}")
    assert public_profile.status_code == 200
    pub_data = public_profile.json()
    assert pub_data["name"] == "Updated Writer"
    assert pub_data["bio"] == "Writes fiction."
    assert "email" not in pub_data
    assert "password_hash" not in pub_data
    assert "ai_enabled" not in pub_data


def test_google_oauth_signup_onboarding_and_signin_flow(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    from urllib.parse import parse_qs, urlparse

    import httpx
    import respx

    from app.core.config import settings

    monkeypatch.setattr(settings, "google_client_id", "test-google-client-id")
    monkeypatch.setattr(settings, "google_client_secret", "test-google-client-secret")
    monkeypatch.setattr(
        settings,
        "google_redirect_uri",
        "http://localhost:8000/api/v1/auth/google/callback",
    )
    monkeypatch.setattr(settings, "frontend_url", "http://localhost:5173")

    login_redirect = client.get(
        "/api/v1/auth/google/login?mode=signup", follow_redirects=False
    )
    assert login_redirect.status_code == 302
    loc = login_redirect.headers["location"]
    assert loc.startswith("https://accounts.google.com/o/oauth2/v2/auth")
    state = parse_qs(urlparse(loc).query)["state"][0]

    with respx.mock(assert_all_called=True) as mock:
        mock.post("https://oauth2.googleapis.com/token").mock(
            return_value=httpx.Response(200, json={"access_token": "g-access-1"})
        )
        mock.get("https://www.googleapis.com/oauth2/v3/userinfo").mock(
            return_value=httpx.Response(
                200, json={"email": "OAuthUser@Example.com", "name": "Google Name"}
            )
        )

        cb_new = client.get(
            f"/api/v1/auth/google/callback?code=auth-code-1&state={state}",
            follow_redirects=False,
        )
        assert cb_new.status_code == 302
        cb_loc = cb_new.headers["location"]
        assert cb_loc.startswith("http://localhost:5173/complete-signup")
        qs = parse_qs(urlparse(cb_loc).query)
        assert qs["email"][0] == "oauthuser@example.com"
        onboarding_token = qs["onboarding_token"][0]

    # Complete onboarding with name, nationality, and password
    complete_resp = client.post(
        "/api/v1/auth/google/complete-signup",
        json={
            "onboarding_token": onboarding_token,
            "name": "Aarav Sharma",
            "nationality": "India",
            "password": "MySecurePassword123!",
        },
    )
    assert complete_resp.status_code == 201
    user_data = complete_resp.json()["user"]
    assert user_data["email"] == "oauthuser@example.com"
    assert user_data["name"] == "Aarav Sharma"
    assert user_data["nationality"] == "India"

    # Subsequent sign-in using email + password works
    pw_login = client.post(
        "/api/v1/auth/login",
        json={"email": "oauthuser@example.com", "password": "MySecurePassword123!"},
    )
    assert pw_login.status_code == 200
    assert pw_login.json()["user"]["email"] == "oauthuser@example.com"

    # Subsequent Google OAuth callback for existing user redirects with token directly
    with respx.mock(assert_all_called=True) as mock:
        mock.post("https://oauth2.googleapis.com/token").mock(
            return_value=httpx.Response(200, json={"access_token": "g-access-2"})
        )
        mock.get("https://www.googleapis.com/oauth2/v3/userinfo").mock(
            return_value=httpx.Response(
                200, json={"email": "oauthuser@example.com", "name": "Google Name"}
            )
        )
        cb_existing = client.get(
            f"/api/v1/auth/google/callback?code=auth-code-2&state={state}",
            follow_redirects=False,
        )
        assert cb_existing.status_code == 302
        existing_loc = cb_existing.headers["location"]
        assert existing_loc.startswith("http://localhost:5173/auth/google/callback?token=")


def test_password_strength_and_admin_suspend_delete_user(
    client: TestClient, db
) -> None:
    from app.core.security import create_access_token, hash_password
    from app.models.user import User

    # Weak passwords rejected (spaces, missing upper/lower/number/special)
    for bad_pw in [
        "        ",
        "Pass word1!",
        "password1!",
        "PASSWORD1!",
        "Password!",
        "Password1",
    ]:
        res = client.post(
            "/api/v1/auth/register",
            json={
                "name": "Weak User",
                "email": "weak@example.com",
                "password": bad_pw,
            },
        )
        assert res.status_code == 422, f"Expected 422 for {bad_pw!r}, got {res.status_code}"

    # Strong password succeeds
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Target User",
            "email": "target@example.com",
            "password": "StrongPass1!",
        },
    )
    assert reg.status_code == 201
    user_id = reg.json()["user"]["id"]
    user_token = reg.json()["access_token"]
    user_headers = {"Authorization": f"Bearer {user_token}"}

    # Create admin headers
    admin = User(
        name="Site Admin",
        email="siteadmin@example.com",
        password_hash=hash_password("AdminPass1!"),
        role="admin",
    )
    db.add(admin)
    db.commit()
    db.refresh(admin)
    admin_headers = {
        "Authorization": f"Bearer {create_access_token(subject=str(admin.id), role='admin')}"
    }

    # Admin lists users
    list_res = client.get("/api/v1/admin/users?q=target@example.com", headers=admin_headers)
    assert list_res.status_code == 200
    assert list_res.json()["total"] == 1
    assert list_res.json()["items"][0]["is_suspended"] is False

    # Admin suspends user -> user blocked on login and authenticated requests
    susp_res = client.patch(
        f"/api/v1/admin/users/{user_id}/suspend",
        json={"suspended": True},
        headers=admin_headers,
    )
    assert susp_res.status_code == 200
    assert susp_res.json()["is_suspended"] is True

    assert client.get("/api/v1/auth/me", headers=user_headers).status_code == 403
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "target@example.com", "password": "StrongPass1!"},
        ).status_code
        == 403
    )

    # Admin unsuspends user -> user can access again
    unsusp_res = client.patch(
        f"/api/v1/admin/users/{user_id}/suspend",
        json={"suspended": False},
        headers=admin_headers,
    )
    assert unsusp_res.status_code == 200
    assert unsusp_res.json()["is_suspended"] is False
    assert client.get("/api/v1/auth/me", headers=user_headers).status_code == 200

    # Admin deletes user -> user gone
    del_res = client.delete(f"/api/v1/admin/users/{user_id}", headers=admin_headers)
    assert del_res.status_code == 204
    assert client.get("/api/v1/auth/me", headers=user_headers).status_code == 401
