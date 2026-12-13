import httpx
import pytest
import respx
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.rate_limit import ai_rate_limiter


@pytest.fixture(autouse=True)
def _reset_rate_limiter_and_settings(monkeypatch: pytest.MonkeyPatch):
    ai_rate_limiter.reset()
    monkeypatch.setattr(settings, "google_api_key", "")
    monkeypatch.setattr(settings, "google_model", "gemini-2.5-flash")
    monkeypatch.setattr(settings, "ai_api_key", "test-api-key")
    monkeypatch.setattr(settings, "ai_model", "test-model")
    monkeypatch.setattr(settings, "ai_max_input_chars", 200)
    monkeypatch.setattr(settings, "ai_requests_per_minute", 3)
    yield
    ai_rate_limiter.reset()


def _register_and_headers(client: TestClient, email: str) -> dict[str, str]:
    resp = client.post(
        "/api/v1/auth/register",
        json={"name": "AI Writer", "email": email, "password": "strongpassword123"},
    )
    assert resp.status_code == 201
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def test_ai_endpoints_require_auth(client: TestClient) -> None:
    for path in ("/api/v1/ai/grammar", "/api/v1/ai/improve", "/api/v1/ai/fix-transcript"):
        resp = client.post(path, json={"text": "Hello world"})
        assert resp.status_code == 401


def test_ai_success_and_strips_wrapper_quotes(client: TestClient) -> None:
    headers = _register_and_headers(client, "ai_ok@example.com")
    gateway_url = f"{settings.ai_base_url.rstrip('/')}/chat/completions"

    with respx.mock(assert_all_called=True) as mock:
        mock.post(gateway_url).mock(
            side_effect=[
                httpx.Response(
                    200,
                    json={
                        "choices": [
                            {"message": {"content": '"He goes to school."'}}
                        ]
                    },
                ),
                httpx.Response(
                    200,
                    json={
                        "choices": [
                            {
                                "message": {
                                    "content": "Here is the improved text:\nThe sky burned amber at dusk."
                                }
                            }
                        ]
                    },
                ),
                httpx.Response(
                    200,
                    json={
                        "choices": [
                            {
                                "message": {
                                    "content": "I walked to the river and watched the boats."
                                }
                            }
                        ]
                    },
                ),
            ]
        )

        g = client.post(
            "/api/v1/ai/grammar",
            json={"text": "He go to school."},
            headers=headers,
        )
        assert g.status_code == 200
        assert g.json() == {
            "original": "He go to school.",
            "suggestion": "He goes to school.",
        }

        imp = client.post(
            "/api/v1/ai/improve",
            json={"text": "The sky was orange in evening."},
            headers=headers,
        )
        assert imp.status_code == 200
        assert imp.json()["suggestion"] == "The sky burned amber at dusk."

        tr = client.post(
            "/api/v1/ai/fix-transcript",
            json={"text": "um i walked to the uh river and watched the boats"},
            headers=headers,
        )
        assert tr.status_code == 200
        assert (
            tr.json()["suggestion"]
            == "I walked to the river and watched the boats."
        )


def test_ai_disabled_for_user_returns_403(client: TestClient) -> None:
    headers = _register_and_headers(client, "ai_off@example.com")
    toggle = client.patch(
        "/api/v1/users/me/settings",
        json={"ai_enabled": False},
        headers=headers,
    )
    assert toggle.status_code == 200

    resp = client.post(
        "/api/v1/ai/grammar",
        json={"text": "Some text"},
        headers=headers,
    )
    assert resp.status_code == 403
    assert resp.json()["error"]["code"] == "forbidden"


def test_ai_empty_and_too_long_text_rejected(client: TestClient) -> None:
    headers = _register_and_headers(client, "ai_len@example.com")

    empty = client.post(
        "/api/v1/ai/grammar",
        json={"text": "   "},
        headers=headers,
    )
    assert empty.status_code == 400

    too_long = client.post(
        "/api/v1/ai/grammar",
        json={"text": "x" * 201},
        headers=headers,
    )
    assert too_long.status_code == 400
    assert too_long.json()["error"]["code"] == "bad_request"


def test_ai_missing_api_key_returns_503(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    headers = _register_and_headers(client, "ai_nokey@example.com")
    monkeypatch.setattr(settings, "ai_api_key", "")

    resp = client.post(
        "/api/v1/ai/grammar",
        json={"text": "Hello"},
        headers=headers,
    )
    assert resp.status_code == 503
    assert resp.json()["error"]["code"] == "service_unavailable"


def test_ai_rate_limit_returns_429_with_retry_after(client: TestClient) -> None:
    headers = _register_and_headers(client, "ai_rl@example.com")
    gateway_url = f"{settings.ai_base_url.rstrip('/')}/chat/completions"

    with respx.mock() as mock:
        mock.post(gateway_url).mock(
            return_value=httpx.Response(
                200,
                json={"choices": [{"message": {"content": "Fixed."}}]},
            )
        )
        for _ in range(3):
            ok = client.post(
                "/api/v1/ai/grammar",
                json={"text": "test"},
                headers=headers,
            )
            assert ok.status_code == 200

        limited = client.post(
            "/api/v1/ai/grammar",
            json={"text": "test"},
            headers=headers,
        )
        assert limited.status_code == 429
        assert limited.json()["error"]["code"] == "rate_limit_exceeded"
        assert int(limited.headers["Retry-After"]) >= 1


def test_ai_provider_timeout_retries_once_and_returns_504(
    client: TestClient,
) -> None:
    headers = _register_and_headers(client, "ai_to@example.com")
    gateway_url = f"{settings.ai_base_url.rstrip('/')}/chat/completions"

    with respx.mock() as mock:
        route = mock.post(gateway_url).mock(
            side_effect=httpx.ReadTimeout("timed out")
        )
        resp = client.post(
            "/api/v1/ai/improve",
            json={"text": "A short sentence."},
            headers=headers,
        )
        assert resp.status_code == 504
        assert resp.json()["error"]["code"] == "ai_timeout"
        assert route.call_count == 2


def test_ai_provider_500_retries_once_and_returns_502(
    client: TestClient,
) -> None:
    headers = _register_and_headers(client, "ai_502@example.com")
    gateway_url = f"{settings.ai_base_url.rstrip('/')}/chat/completions"

    with respx.mock() as mock:
        route = mock.post(gateway_url).mock(
            return_value=httpx.Response(500, json={"error": "upstream down"})
        )
        resp = client.post(
            "/api/v1/ai/grammar",
            json={"text": "A short sentence."},
            headers=headers,
        )
        assert resp.status_code == 502
        assert resp.json()["error"]["code"] == "ai_provider_error"
        assert route.call_count == 2


def test_google_gemini_primary_and_fallback_to_gateway(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    headers = _register_and_headers(client, "ai_google@example.com")
    monkeypatch.setattr(settings, "google_api_key", "test-google-key")
    monkeypatch.setattr(settings, "google_model", "gemini-2.5-flash")

    google_url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        "gemini-2.5-flash:generateContent?key=test-google-key"
    )
    gateway_url = f"{settings.ai_base_url.rstrip('/')}/chat/completions"

    with respx.mock(assert_all_called=True) as mock:
        mock.post(google_url).mock(
            side_effect=[
                httpx.Response(
                    200,
                    json={
                        "candidates": [
                            {"content": {"parts": [{"text": "She goes to school."}]}}
                        ]
                    },
                ),
                httpx.Response(503, json={"error": "overloaded"}),
                httpx.Response(503, json={"error": "overloaded"}),
            ]
        )
        mock.post(gateway_url).mock(
            return_value=httpx.Response(
                200,
                json={"choices": [{"message": {"content": "Secondary worked."}}]},
            )
        )

        r1 = client.post(
            "/api/v1/ai/grammar",
            json={"text": "She go to school."},
            headers=headers,
        )
        assert r1.status_code == 200
        assert r1.json()["suggestion"] == "She goes to school."

        r2 = client.post(
            "/api/v1/ai/improve",
            json={"text": "Test fallback."},
            headers=headers,
        )
        assert r2.status_code == 200
        assert r2.json()["suggestion"] == "Secondary worked."
