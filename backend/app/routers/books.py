import hashlib
import io
import time
import uuid
from pathlib import Path

import httpx
from fastapi import APIRouter, Depends, File, Request, Response, UploadFile, status
from PIL import Image, ImageOps
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.dependencies import get_current_user
from app.core.errors import BadRequest, ExternalServiceError
from app.db.session import get_db
from app.models.user import User
from app.schemas.book import (
    BookCreateRequest,
    BookDeleteConfirmRequest,
    BookDetailOut,
    BookOut,
    BookUpdateRequest,
)
from app.services import book_service

router = APIRouter(prefix="/books", tags=["books"])


@router.post("", response_model=BookOut, status_code=status.HTTP_201_CREATED)
def create_book(
    payload: BookCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BookOut:
    book = book_service.create_book(db, current_user.id, payload)
    return BookOut.model_validate(book)


@router.get("/my", response_model=list[BookOut])
def list_my_books(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[BookOut]:
    books = book_service.list_my_books(db, current_user.id)
    return [BookOut.model_validate(b) for b in books]


COVER_WIDTH = 500
COVER_HEIGHT = 700
MAX_COVER_UPLOAD_BYTES = 8 * 1024 * 1024


@router.post("/cover-upload")
async def upload_book_cover(
    request: Request,
    file: UploadFile = File(...),
    _current_user: User = Depends(get_current_user),
) -> dict[str, str | int]:
    raw = await file.read()
    if not raw:
        raise BadRequest("Cover image file is empty")
    if len(raw) > MAX_COVER_UPLOAD_BYTES:
        raise BadRequest("Cover image must be 8 MB or smaller")

    try:
        img = Image.open(io.BytesIO(raw))
        img = ImageOps.exif_transpose(img).convert("RGB")
        fitted = ImageOps.fit(
            img, (COVER_WIDTH, COVER_HEIGHT), method=Image.Resampling.LANCZOS
        )
        out_buf = io.BytesIO()
        fitted.save(out_buf, format="JPEG", quality=90, optimize=True)
        processed_bytes = out_buf.getvalue()
    except Exception as exc:
        raise BadRequest("Invalid image file. Please upload a JPG, PNG, or WebP photo.") from exc

    cloud_name = settings.cloudinary_cloud_name.strip()
    api_key = settings.cloudinary_api_key.strip()
    api_secret = settings.cloudinary_api_secret.strip()
    if cloud_name and api_key and api_secret:
        timestamp = int(time.time())
        folder = settings.cloudinary_folder.strip() or "asmanjas/covers"
        sig_payload = f"folder={folder}&timestamp={timestamp}{api_secret}"
        signature = hashlib.sha1(sig_payload.encode("utf-8")).hexdigest()
        upload_url = f"https://api.cloudinary.com/v1_1/{cloud_name}/image/upload"
        async with httpx.AsyncClient(timeout=20) as client:
            resp = await client.post(
                upload_url,
                data={
                    "api_key": api_key,
                    "timestamp": str(timestamp),
                    "folder": folder,
                    "signature": signature,
                },
                files={"file": ("cover.jpg", processed_bytes, "image/jpeg")},
            )
        if resp.status_code >= 400:
            raise ExternalServiceError("Cloudinary cover upload failed")
        data = resp.json()
        secure_url = str(data.get("secure_url", "")).strip()
        if not secure_url:
            raise ExternalServiceError("Cloudinary did not return a cover URL")
        return {
            "cover_url": secure_url,
            "provider": "cloudinary",
            "width": COVER_WIDTH,
            "height": COVER_HEIGHT,
        }

    covers_dir = Path(__file__).resolve().parents[2] / "static" / "covers"
    covers_dir.mkdir(parents=True, exist_ok=True)
    filename = f"{uuid.uuid4().hex}.jpg"
    (covers_dir / filename).write_bytes(processed_bytes)
    base_url = str(request.base_url).rstrip("/")
    return {
        "cover_url": f"{base_url}/static/covers/{filename}",
        "provider": "local",
        "width": COVER_WIDTH,
        "height": COVER_HEIGHT,
    }


@router.get("/{book_id}", response_model=BookDetailOut)
def get_book(
    book_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BookDetailOut:
    from sqlalchemy import select
    from app.models.publication import CoverChangeRequest, ThemeChangeRequest

    book = book_service.get_my_book(db, book_id, current_user.id)
    out = BookDetailOut.model_validate(book)
    has_pending_theme = db.scalar(
        select(ThemeChangeRequest.id).where(
            ThemeChangeRequest.book_id == book.id,
            ThemeChangeRequest.status == "pending",
        )
    )
    has_pending_cover = db.scalar(
        select(CoverChangeRequest.id).where(
            CoverChangeRequest.book_id == book.id,
            CoverChangeRequest.status == "pending",
        )
    )
    out.pending_theme_change = has_pending_theme is not None
    out.pending_cover_change = has_pending_cover is not None
    return out


@router.patch("/{book_id}", response_model=BookOut)
def update_book(
    book_id: uuid.UUID,
    payload: BookUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BookOut:
    book = book_service.update_book(db, book_id, current_user.id, payload)
    return BookOut.model_validate(book)


@router.delete("/{book_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_book(
    book_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    book_service.delete_book(
        db, book_id, current_user.id, is_admin=(current_user.role == "admin")
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{book_id}/confirm-delete", status_code=status.HTTP_204_NO_CONTENT)
def confirm_delete_book(
    book_id: uuid.UUID,
    payload: BookDeleteConfirmRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    book_service.delete_book_with_password(
        db, book_id, current_user, payload.password
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
