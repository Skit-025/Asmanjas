import uuid
from datetime import UTC, datetime, timedelta
from urllib.parse import urlencode

import httpx
import jwt
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import BadRequest, Conflict, Forbidden, NotFound, ServiceUnavailable, Unauthorized
from app.core.security import create_access_token, hash_password, verify_password
from app.models.user import User
from app.schemas.auth import CompleteGoogleSignupRequest, LoginRequest, RegisterRequest
from app.schemas.user import UserSettingsUpdateRequest, UserUpdateRequest

# Precomputed dummy hash so failed logins take comparable work even when email is unknown.
_DUMMY_HASH = hash_password("asmanjas-dummy-password-for-timing")


def normalize_email(email: str) -> str:
    return email.strip().lower()


def register_user(db: Session, payload: RegisterRequest) -> tuple[str, User]:
    email = normalize_email(payload.email)
    name = payload.name.strip()
    if not name:
        raise BadRequest("Name cannot be empty")

    existing = db.scalar(select(User).where(User.email == email))
    if existing is not None:
        raise Conflict("An account with this email already exists")

    user = User(
        name=name,
        email=email,
        password_hash=hash_password(payload.password),
        role="user",
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(subject=str(user.id), role=user.role)
    return token, user


def authenticate_user(db: Session, payload: LoginRequest) -> tuple[str, User]:
    email = normalize_email(payload.email)
    user = db.scalar(select(User).where(User.email == email))

    if user is None:
        verify_password(payload.password, _DUMMY_HASH)
        raise Unauthorized("Invalid email or password")

    if not verify_password(payload.password, user.password_hash):
        raise Unauthorized("Invalid email or password")

    if user.is_suspended:
        raise Forbidden("Your account has been suspended by an administrator.")

    token = create_access_token(subject=str(user.id), role=user.role)
    return token, user


def update_user_profile(
    db: Session, user: User, payload: UserUpdateRequest
) -> User:
    if payload.name is not None:
        stripped = payload.name.strip()
        if not stripped:
            raise BadRequest("Name cannot be empty")
        user.name = stripped
    if payload.bio is not None:
        user.bio = payload.bio.strip()
    if payload.nationality is not None:
        user.nationality = payload.nationality.strip()
    if payload.preferred_genres is not None:
        from app.models.recommendations import UserGenrePreference

        clean_genres: list[str] = []
        seen: set[str] = set()
        for g in payload.preferred_genres:
            norm = g.strip()
            if norm and norm.lower() not in seen:
                seen.add(norm.lower())
                clean_genres.append(norm)
        user.preferred_genres = clean_genres
        db.query(UserGenrePreference).filter(
            UserGenrePreference.user_id == user.id
        ).delete()
        for g in clean_genres:
            db.add(UserGenrePreference(user_id=user.id, genre=g))

    db.commit()
    db.refresh(user)
    return user


def build_google_authorize_url(mode: str = "signin") -> str:
    if not settings.google_client_id.strip() or not settings.google_client_secret.strip():
        raise ServiceUnavailable("Google OAuth is not configured")

    now = datetime.now(UTC)
    state_token = jwt.encode(
        {
            "purpose": "google_oauth_state",
            "mode": mode if mode in ("signin", "signup") else "signin",
            "exp": int((now + timedelta(minutes=10)).timestamp()),
        },
        settings.jwt_secret_key,
        algorithm=settings.jwt_algorithm,
    )
    params = urlencode(
        {
            "client_id": settings.google_client_id.strip(),
            "redirect_uri": settings.google_redirect_uri.strip(),
            "response_type": "code",
            "scope": "openid email profile",
            "state": state_token,
            "prompt": "select_account",
        }
    )
    return f"https://accounts.google.com/o/oauth2/v2/auth?{params}"


def handle_google_callback(
    db: Session,
    *,
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
) -> str:
    frontend = settings.frontend_url.rstrip("/")

    if error:
        return f"{frontend}/login?{urlencode({'error': 'Google sign-in was cancelled or denied.'})}"

    if not code or not state:
        return f"{frontend}/login?{urlencode({'error': 'Missing Google OAuth authorization code.'})}"

    try:
        decoded_state = jwt.decode(
            state,
            settings.jwt_secret_key,
            algorithms=[settings.jwt_algorithm],
        )
        if decoded_state.get("purpose") != "google_oauth_state":
            raise ValueError("Invalid state purpose")
    except Exception:
        return f"{frontend}/login?{urlencode({'error': 'Invalid or expired Google OAuth session. Please try again.'})}"

    try:
        with httpx.Client(timeout=15) as client:
            token_resp = client.post(
                "https://oauth2.googleapis.com/token",
                data={
                    "code": code,
                    "client_id": settings.google_client_id.strip(),
                    "client_secret": settings.google_client_secret.strip(),
                    "redirect_uri": settings.google_redirect_uri.strip(),
                    "grant_type": "authorization_code",
                },
            )
            if token_resp.status_code >= 400:
                return f"{frontend}/login?{urlencode({'error': 'Failed to verify Google authorization code.'})}"

            google_access_token = token_resp.json().get("access_token")
            if not google_access_token:
                return f"{frontend}/login?{urlencode({'error': 'Google did not return an access token.'})}"

            userinfo_resp = client.get(
                "https://www.googleapis.com/oauth2/v3/userinfo",
                headers={"Authorization": f"Bearer {google_access_token}"},
            )
            if userinfo_resp.status_code >= 400:
                return f"{frontend}/login?{urlencode({'error': 'Could not fetch Google profile information.'})}"
            userinfo = userinfo_resp.json()
    except httpx.HTTPError:
        return f"{frontend}/login?{urlencode({'error': 'Could not reach Google OAuth servers. Please retry.'})}"

    raw_email = str(userinfo.get("email") or "").strip()
    if not raw_email:
        return f"{frontend}/login?{urlencode({'error': 'Google account did not provide an email address.'})}"

    email = normalize_email(raw_email)
    google_name = str(userinfo.get("name") or "").strip()

    existing_user = db.scalar(select(User).where(User.email == email))
    if existing_user is not None:
        if existing_user.is_suspended:
            return f"{frontend}/login?{urlencode({'error': 'Your account has been suspended by an administrator.'})}"
        access_token = create_access_token(
            subject=str(existing_user.id), role=existing_user.role
        )
        return f"{frontend}/auth/google/callback?{urlencode({'token': access_token})}"

    now = datetime.now(UTC)
    onboarding_token = jwt.encode(
        {
            "purpose": "google_signup_onboarding",
            "email": email,
            "name": google_name,
            "exp": int((now + timedelta(minutes=20)).timestamp()),
        },
        settings.jwt_secret_key,
        algorithm=settings.jwt_algorithm,
    )
    query = urlencode(
        {
            "onboarding_token": onboarding_token,
            "email": email,
            "name": google_name,
        }
    )
    return f"{frontend}/complete-signup?{query}"


def complete_google_signup(
    db: Session, payload: CompleteGoogleSignupRequest
) -> tuple[str, User]:
    try:
        decoded = jwt.decode(
            payload.onboarding_token,
            settings.jwt_secret_key,
            algorithms=[settings.jwt_algorithm],
        )
    except jwt.ExpiredSignatureError as exc:
        raise Unauthorized(
            "Your Google sign-up session expired. Please continue with Google again."
        ) from exc
    except Exception as exc:
        raise Unauthorized("Invalid Google sign-up session.") from exc

    if decoded.get("purpose") != "google_signup_onboarding":
        raise Unauthorized("Invalid Google sign-up session.")

    email = normalize_email(str(decoded.get("email") or ""))
    if not email:
        raise Unauthorized("Google email missing from sign-up session.")

    name = payload.name.strip()
    nationality = payload.nationality.strip()
    if not name:
        raise BadRequest("Name cannot be empty")
    if not nationality:
        raise BadRequest("Nationality cannot be empty")

    existing = db.scalar(select(User).where(User.email == email))
    if existing is not None:
        raise Conflict("An account with this email already exists. Please sign in.")

    user = User(
        name=name,
        email=email,
        nationality=nationality,
        password_hash=hash_password(payload.password),
        role="user",
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(subject=str(user.id), role=user.role)
    return token, user


def update_user_settings(
    db: Session, user: User, payload: UserSettingsUpdateRequest
) -> User:
    user.ai_enabled = payload.ai_enabled
    db.commit()
    db.refresh(user)
    return user


def get_public_user(db: Session, user_id: uuid.UUID) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise NotFound("User not found")
    return user
