import asyncio
import re

import httpx

from app.core.config import settings
from app.core.errors import (
    BadRequest,
    ExternalServiceError,
    Forbidden,
    ServiceUnavailable,
)
from app.core.prompts import AiMode, build_system_prompt
from app.core.rate_limit import ai_rate_limiter
from app.models.user import User
from app.schemas.ai import AiTextRequest, AiTextResponse

_RETRY_STATUS_CODES = {429, 500, 502, 503, 504}
_WRAPPER_PREFIX_RE = re.compile(
    r"^(?:here(?:'s| is) the (?:corrected|improved|cleaned|revised) text:?\s*)",
    re.IGNORECASE,
)


def _clean_suggestion(raw: str) -> str:
    text = raw.strip()
    if text.startswith("```") and text.endswith("```"):
        lines = text.splitlines()
        if len(lines) >= 3:
            text = "\n".join(lines[1:-1]).strip()
    text = _WRAPPER_PREFIX_RE.sub("", text).strip()
    if len(text) >= 2 and (
        (text.startswith('"') and text.endswith('"'))
        or (text.startswith("'") and text.endswith("'"))
    ):
        text = text[1:-1].strip()
    return text


async def call_google_gemini(system_prompt: str, user_text: str) -> str:
    """Call Google Gemini generateContent API as the primary AI provider."""
    model = (settings.google_model or "gemini-3.5-flash-lite").strip()
    api_key = settings.google_api_key.strip()
    google_timeout = min(15, max(8, int(settings.ai_timeout_seconds)))

    def _run_sync() -> str:
        from google import genai  # type: ignore
        from google.genai import types  # type: ignore

        client = genai.Client(
            api_key=api_key,
            http_options={"timeout": google_timeout * 1000},
        )
        candidates = []
        for m in (
            model,
            "gemini-2.5-flash-lite",
            "gemini-3.1-flash-lite",
            "gemini-flash-lite-latest",
        ):
            if m and m not in candidates:
                candidates.append(m)

        last_exc: Exception | None = None
        for m in candidates:
            cfg = (
                types.GenerateContentConfig(system_instruction=system_prompt)
                if "lite" in m.lower()
                else types.GenerateContentConfig(
                    system_instruction=system_prompt,
                    thinking_config=types.ThinkingConfig(thinking_budget=0),
                )
            )
            for attempt in range(2):
                try:
                    resp = client.models.generate_content(
                        model=m,
                        contents=user_text,
                        config=cfg,
                    )
                    txt = (resp.text or "").strip()
                    if txt:
                        return txt
                except Exception as exc:
                    last_exc = exc
                    msg_err = str(exc).lower()
                    if any(
                        k in msg_err
                        for k in (
                            "500",
                            "502",
                            "503",
                            "504",
                            "429",
                            "404",
                            "unavailable",
                            "not_found",
                            "high demand",
                            "deadline",
                        )
                    ):
                        if attempt == 0:
                            import time

                            time.sleep(0.3)
                            continue
                        break
                    raise
        if last_exc is not None:
            raise last_exc
        return ""

    try:
        content = await asyncio.to_thread(_run_sync)
    except Exception as exc:
        msg = str(exc).lower()
        if "timeout" in msg or "timed out" in msg:
            raise ExternalServiceError(
                "There is something wrong right now. Please try again 15 minutes later.",
                code="ai_timeout",
                status_code=504,
            ) from exc
        raise ExternalServiceError(
            "There is something wrong right now. Please try again 15 minutes later.",
            code="ai_provider_error",
            status_code=503,
        ) from exc

    if not content:
        raise ExternalServiceError(
            "Google AI provider returned an empty response",
            code="ai_provider_error",
            status_code=502,
        )
    return _clean_suggestion(content)


async def _call_secondary_gateway(system_prompt: str, user_text: str) -> str:
    """Call the secondary OpenAI-compatible chat completions endpoint with one retry."""
    url = f"{settings.ai_base_url.rstrip('/')}/chat/completions"
    headers = {
        "Authorization": f"Bearer {settings.ai_api_key}",
        "Content-Type": "application/json",
    }
    body = {
        "model": settings.ai_model,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_text},
        ],
    }

    last_error: Exception | None = None
    async with httpx.AsyncClient(timeout=settings.ai_timeout_seconds) as client:
        for attempt in range(2):
            try:
                response = await client.post(url, headers=headers, json=body)
            except httpx.TimeoutException as exc:
                last_error = exc
                if attempt == 0:
                    await asyncio.sleep(0.25)
                    continue
                raise ExternalServiceError(
                    "AI provider timed out",
                    code="ai_timeout",
                    status_code=504,
                ) from exc
            except httpx.HTTPError as exc:
                last_error = exc
                if attempt == 0:
                    await asyncio.sleep(0.25)
                    continue
                raise ExternalServiceError(
                    "AI provider connection failed",
                    code="ai_provider_error",
                    status_code=502,
                ) from exc

            if response.status_code in _RETRY_STATUS_CODES and attempt == 0:
                await asyncio.sleep(0.25)
                continue

            if response.status_code >= 400:
                raise ExternalServiceError(
                    "AI provider returned an error",
                    code="ai_provider_error",
                    status_code=502,
                )

            try:
                data = response.json()
                content = data["choices"][0]["message"]["content"]
            except (ValueError, KeyError, IndexError, TypeError) as exc:
                raise ExternalServiceError(
                    "AI provider returned an invalid response",
                    code="ai_provider_error",
                    status_code=502,
                ) from exc

            if not isinstance(content, str) or not content.strip():
                raise ExternalServiceError(
                    "AI provider returned an empty response",
                    code="ai_provider_error",
                    status_code=502,
                )
            return _clean_suggestion(content)

    raise ExternalServiceError(
        "AI provider request failed",
        code="ai_provider_error",
        status_code=502,
    ) from last_error


async def call_ai_gateway(system_prompt: str, user_text: str) -> str:
    """Use Google Gemini as primary AI provider, falling back to secondary gateway."""
    has_google = bool(settings.google_api_key.strip())
    has_secondary = bool(settings.ai_api_key.strip())

    if not has_google and not has_secondary:
        raise ServiceUnavailable("AI service is not configured")

    if has_google:
        try:
            return await call_google_gemini(system_prompt, user_text)
        except ExternalServiceError:
            if not has_secondary:
                raise

    return await _call_secondary_gateway(system_prompt, user_text)


async def process_ai_text(
    user: User, mode: AiMode, payload: AiTextRequest
) -> AiTextResponse:
    if not user.ai_enabled:
        raise Forbidden("AI assistance is disabled in your settings")

    if not payload.text.strip():
        raise BadRequest("Text cannot be empty")

    if len(payload.text) > settings.ai_max_input_chars:
        raise BadRequest(
            f"Text exceeds maximum length of {settings.ai_max_input_chars} characters"
        )

    ai_rate_limiter.check_and_record(user.id)

    system_prompt = build_system_prompt(mode, payload.language)
    suggestion = await call_ai_gateway(system_prompt, payload.text)
    return AiTextResponse(original=payload.text, suggestion=suggestion)
