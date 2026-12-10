from fastapi import APIRouter, Depends, status
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import (
    CompleteGoogleSignupRequest,
    LoginRequest,
    RegisterRequest,
    TokenResponse,
)
from app.schemas.user import UserOut
from app.services.auth_service import (
    authenticate_user,
    build_google_authorize_url,
    complete_google_signup,
    handle_google_callback,
    register_user,
)

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)) -> TokenResponse:
    token, user = register_user(db, payload)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> TokenResponse:
    token, user = authenticate_user(db, payload)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.get("/google/login")
def google_login(mode: str = "signin") -> RedirectResponse:
    url = build_google_authorize_url(mode=mode)
    return RedirectResponse(url=url, status_code=status.HTTP_302_FOUND)


@router.get("/google/callback")
def google_callback(
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
    db: Session = Depends(get_db),
) -> RedirectResponse:
    redirect_url = handle_google_callback(db, code=code, state=state, error=error)
    return RedirectResponse(url=redirect_url, status_code=status.HTTP_302_FOUND)


@router.post(
    "/google/complete-signup",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
)
def google_complete_signup(
    payload: CompleteGoogleSignupRequest,
    db: Session = Depends(get_db),
) -> TokenResponse:
    token, user = complete_google_signup(db, payload)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)) -> UserOut:
    return UserOut.model_validate(current_user)
