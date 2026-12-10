import uuid

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_admin
from app.db.session import get_db
from app.models.user import User
from app.schemas.community import (
    AdminReportItemOut,
    AuthorPortfolioOut,
    CommentCreateRequest,
    CommentOut,
    CommentUpdateRequest,
    NotificationOut,
    ReportCreateRequest,
    ReportOut,
)
from app.schemas.user import PublicUserOut
from app.services import community_service

router = APIRouter(tags=["community"])


@router.get("/library/books/{book_id}/comments", response_model=list[CommentOut])
def list_book_comments(
    book_id: uuid.UUID,
    db: Session = Depends(get_db),
) -> list[CommentOut]:
    return community_service.list_comments(db, book_id)


@router.post(
    "/books/{book_id}/comments",
    response_model=CommentOut,
    status_code=status.HTTP_201_CREATED,
)
def post_comment(
    book_id: uuid.UUID,
    payload: CommentCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CommentOut:
    return community_service.create_comment(db, book_id, current_user, payload)


@router.patch("/comments/{comment_id}", response_model=CommentOut)
def edit_comment(
    comment_id: uuid.UUID,
    payload: CommentUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CommentOut:
    return community_service.update_comment(db, comment_id, current_user, payload)


@router.delete("/comments/{comment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_comment(
    comment_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    community_service.delete_comment(db, comment_id, current_user)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/follows/me", response_model=list[uuid.UUID])
def get_my_following(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[uuid.UUID]:
    return community_service.list_my_following_ids(db, current_user.id)


@router.get("/follows/me/details", response_model=list[PublicUserOut])
def get_my_following_details(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[PublicUserOut]:
    return community_service.list_my_following_authors(db, current_user.id)


@router.post("/follows/{author_id}", status_code=status.HTTP_204_NO_CONTENT)
def follow_author(
    author_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    community_service.follow_author(db, current_user, author_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/follows/{author_id}", status_code=status.HTTP_204_NO_CONTENT)
def unfollow_author(
    author_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    community_service.unfollow_author(db, current_user.id, author_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/profiles/{author_id}", response_model=AuthorPortfolioOut)
def get_author_portfolio(
    author_id: uuid.UUID,
    db: Session = Depends(get_db),
) -> AuthorPortfolioOut:
    return community_service.get_author_portfolio(db, author_id)


@router.get("/notifications", response_model=list[NotificationOut])
def get_notifications(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[NotificationOut]:
    return community_service.list_notifications(db, current_user.id)


@router.post(
    "/notifications/{notification_id}/read",
    status_code=status.HTTP_204_NO_CONTENT,
)
def mark_read(
    notification_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    community_service.mark_notification_read(db, current_user.id, notification_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/reports",
    response_model=ReportOut,
    status_code=status.HTTP_201_CREATED,
)
def submit_report(
    payload: ReportCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReportOut:
    return community_service.create_report(db, current_user.id, payload)


@router.get("/admin/reports", response_model=list[AdminReportItemOut])
def admin_list_reports(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[AdminReportItemOut]:
    return community_service.list_admin_reports(db)


@router.delete(
    "/admin/reports/{report_id}/target",
    status_code=status.HTTP_204_NO_CONTENT,
)
def admin_delete_reported_target(
    report_id: uuid.UUID,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Response:
    community_service.delete_reported_target(db, report_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/admin/reports/{report_id}/dismiss",
    status_code=status.HTTP_204_NO_CONTENT,
)
def admin_dismiss_report(
    report_id: uuid.UUID,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Response:
    community_service.dismiss_report(db, report_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
