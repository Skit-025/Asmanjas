import uuid

from sqlalchemy.orm import Session

from app.models.preferences import UserPreferences
from app.schemas.preferences import UserPreferencesUpdateRequest


def get_or_create_preferences(db: Session, user_id: uuid.UUID) -> UserPreferences:
    prefs = db.get(UserPreferences, user_id)
    if prefs is None:
        prefs = UserPreferences(user_id=user_id)
        db.add(prefs)
        db.commit()
        db.refresh(prefs)
    return prefs


def update_preferences(
    db: Session, user_id: uuid.UUID, payload: UserPreferencesUpdateRequest
) -> UserPreferences:
    prefs = get_or_create_preferences(db, user_id)
    for field, value in payload.model_dump(exclude_none=True).items():
        setattr(prefs, field, value)
    db.commit()
    db.refresh(prefs)
    return prefs
