import uuid
from typing import Literal

from fastapi import APIRouter, Depends, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.security import decode_access_token
from app.db.session import get_db
from app.services import export_service

router = APIRouter(prefix="/exports", tags=["exports"])
_optional_bearer = HTTPBearer(auto_error=False)


def _optional_user_id(
    credentials: HTTPAuthorizationCredentials | None = Depends(_optional_bearer),
) -> uuid.UUID | None:
    if credentials is None or credentials.scheme.lower() != "bearer":
        return None
    try:
        payload = decode_access_token(credentials.credentials)
        sub = payload.get("sub")
        return uuid.UUID(sub) if isinstance(sub, str) else None
    except Exception:
        return None


@router.get("/books/{book_id}")
def export_book(
    book_id: uuid.UUID,
    fmt: Literal["txt", "epub", "pdf"] = "epub",
    requester_id: uuid.UUID | None = Depends(_optional_user_id),
    db: Session = Depends(get_db),
) -> Response:
    if fmt == "txt":
        title, content = export_service.export_txt(db, book_id, requester_id)
        media_type = "text/plain; charset=utf-8"
    elif fmt == "pdf":
        title, content = export_service.export_pdf(db, book_id, requester_id)
        media_type = "application/pdf"
    else:
        title, content = export_service.export_epub(db, book_id, requester_id)
        media_type = "application/epub+zip"

    safe_name = "".join(c if c.isalnum() or c in "-_ " else "_" for c in title).strip() or "book"
    return Response(
        content=content,
        media_type=media_type,
        headers={
            "Content-Disposition": f'attachment; filename="{safe_name}.{fmt}"'
        },
    )
