import uuid

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_admin
from app.core.errors import BadRequest, NotFound
from app.core.music_storage import music_storage
from app.db.session import get_db
from app.models.music import UserMusicTrack
from app.models.user import User
from app.schemas.dashboard import AdminDashboardOut, UserDashboardOut
from app.schemas.user import (
    AdminSuspendUserRequest,
    AdminUserOut,
    PaginatedAdminUsersOut,
)
from app.services import dashboard_service

router = APIRouter(tags=["dashboard"])


@router.get("/dashboard/me", response_model=UserDashboardOut)
def get_my_dashboard(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserDashboardOut:
    return dashboard_service.get_user_dashboard(db, current_user.id)


@router.get("/admin/dashboard", response_model=AdminDashboardOut)
def get_admin_dashboard(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminDashboardOut:
    return dashboard_service.get_admin_dashboard(db)


@router.get("/admin/users", response_model=PaginatedAdminUsersOut)
def list_admin_users(
    q: str | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> PaginatedAdminUsersOut:
    filters = []
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        filters.append(or_(User.name.ilike(pattern), User.email.ilike(pattern)))
    total = int(db.scalar(select(func.count(User.id)).where(*filters)) or 0)
    offset = (page - 1) * page_size
    rows = list(
        db.scalars(
            select(User)
            .where(*filters)
            .order_by(User.created_at.desc())
            .offset(offset)
            .limit(page_size)
        ).all()
    )
    return PaginatedAdminUsersOut(
        items=[AdminUserOut.model_validate(u) for u in rows],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.patch("/admin/users/{user_id}/suspend", response_model=AdminUserOut)
def suspend_user(
    user_id: uuid.UUID,
    payload: AdminSuspendUserRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminUserOut:
    if user_id == admin.id:
        raise BadRequest("You cannot suspend your own admin account.")
    user = db.get(User, user_id)
    if user is None:
        raise NotFound("User not found")
    user.is_suspended = payload.suspended
    db.commit()
    db.refresh(user)
    return AdminUserOut.model_validate(user)


@router.delete("/admin/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(
    user_id: uuid.UUID,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Response:
    if user_id == admin.id:
        raise BadRequest("You cannot delete your own admin account.")
    user = db.get(User, user_id)
    if user is None:
        raise NotFound("User not found")
    music_tracks = list(
        db.scalars(select(UserMusicTrack).where(UserMusicTrack.user_id == user.id)).all()
    )
    for track in music_tracks:
        music_storage.delete(track.storage_key)
        music_storage.delete(track.cover_image_key)
    db.delete(user)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
