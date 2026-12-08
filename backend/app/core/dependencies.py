import uuid

import jwt
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.errors import Forbidden, Unauthorized
from app.core.security import decode_access_token
from app.db.session import get_db
from app.models.user import User

_bearer_scheme = HTTPBearer(auto_error=False)


def _resolve_user(
    credentials: HTTPAuthorizationCredentials | None,
    db: Session,
) -> User | None:
    if credentials is None or credentials.scheme.lower() != "bearer":
        return None
    try:
        payload = decode_access_token(credentials.credentials)
        sub = payload.get("sub")
        user_id = uuid.UUID(sub) if isinstance(sub, str) else None
    except (jwt.PyJWTError, ValueError):
        return None
    if user_id is None:
        return None
    user = db.get(User, user_id)
    if user is not None and user.is_suspended:
        return None
    return user


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise Unauthorized("Authentication required")
    try:
        payload = decode_access_token(credentials.credentials)
        sub = payload.get("sub")
        user_id = uuid.UUID(sub) if isinstance(sub, str) else None
    except (jwt.PyJWTError, ValueError) as exc:
        raise Unauthorized("Invalid or expired token") from exc
    if user_id is None:
        raise Unauthorized("Invalid or expired token")
    user = db.get(User, user_id)
    if user is None:
        raise Unauthorized("Invalid or expired token")
    if user.is_suspended:
        raise Forbidden("Your account has been suspended by an administrator.")
    return user


def get_optional_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
) -> User | None:
    return _resolve_user(credentials, db)


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != "admin":
        raise Forbidden("Admin privileges required")
    return current_user
