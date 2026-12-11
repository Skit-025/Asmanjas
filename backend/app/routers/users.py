import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.preferences import (
    UserPreferencesOut,
    UserPreferencesUpdateRequest,
)
from app.schemas.user import (
    PublicUserOut,
    UserOut,
    UserSettingsUpdateRequest,
    UserUpdateRequest,
)
from app.services.auth_service import (
    get_public_user,
    update_user_profile,
    update_user_settings,
)
from app.services.preferences_service import (
    get_or_create_preferences,
    update_preferences,
)

router = APIRouter(prefix="/users", tags=["users"])


@router.patch("/me", response_model=UserOut)
def patch_me(
    payload: UserUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserOut:
    updated = update_user_profile(db, current_user, payload)
    return UserOut.model_validate(updated)


@router.patch("/me/settings", response_model=UserOut)
def patch_my_settings(
    payload: UserSettingsUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserOut:
    updated = update_user_settings(db, current_user, payload)
    return UserOut.model_validate(updated)


@router.get("/me/preferences", response_model=UserPreferencesOut)
def get_my_preferences(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserPreferencesOut:
    prefs = get_or_create_preferences(db, current_user.id)
    return UserPreferencesOut.model_validate(prefs)


@router.patch("/me/preferences", response_model=UserPreferencesOut)
def patch_my_preferences(
    payload: UserPreferencesUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserPreferencesOut:
    prefs = update_preferences(db, current_user.id, payload)
    return UserPreferencesOut.model_validate(prefs)


@router.get("/{user_id}", response_model=PublicUserOut)
def get_user_profile(
    user_id: uuid.UUID,
    db: Session = Depends(get_db),
) -> PublicUserOut:
    user = get_public_user(db, user_id)
    return PublicUserOut.model_validate(user)
