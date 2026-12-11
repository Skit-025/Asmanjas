import hmac
import urllib.parse
import uuid
from datetime import UTC, datetime, timedelta
from typing import Literal

import jwt
from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    Header,
    Query,
    Request,
    Response,
    UploadFile,
    status,
)
from fastapi.responses import FileResponse, RedirectResponse
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.dependencies import (
    get_current_user,
    get_optional_current_user,
    require_admin,
)
from app.core.errors import Forbidden
from app.core.music_storage import verify_stream_token
from app.db.session import get_db
from app.models.user import User
from app.schemas.music import (
    AdminMusicTrackOut,
    AdminMusicUpdateRequest,
    CuratedUnlockOut,
    CuratedUnlockRequest,
    ExternalPlaylistOut,
    ExternalProviderStatusOut,
    ExternalTrackOut,
    MusicTrackCreateRequest,
    SpotifyPlaybackTokenOut,
    MusicTrackOut,
    PaginatedAdminMusicOut,
    PaginatedUserMusicOut,
    PlaybackHistoryItemOut,
    PlaybackHistoryUpsertRequest,
    PlaylistAddTrackRequest,
    PlaylistCreateRequest,
    PlaylistOut,
    PlaylistUpdateRequest,
    UserMusicTrackOut,
    UserMusicUpdateRequest,
)
from app.services import external_music_service, music_service

router = APIRouter(tags=["music"])


def _base_url(request: Request) -> str:
    return str(request.base_url).rstrip("/")


# ---------- Legacy compatibility routes ----------


@router.get("/music/tracks", response_model=list[MusicTrackOut])
def list_tracks(
    category: str | None = None,
    db: Session = Depends(get_db),
) -> list[MusicTrackOut]:
    tracks = music_service.list_tracks(db, category)
    return [MusicTrackOut.model_validate(t) for t in tracks]


@router.post(
    "/admin/music/tracks",
    response_model=MusicTrackOut,
    status_code=status.HTTP_201_CREATED,
)
def add_track(
    payload: MusicTrackCreateRequest,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> MusicTrackOut:
    track = music_service.create_track(db, payload)
    return MusicTrackOut.model_validate(track)


# ---------- Admin's Choice Catalogue ----------


def _create_curated_unlock_token(user_id: uuid.UUID) -> str:
    payload = {
        "sub": str(user_id),
        "purpose": "curated_music_unlock",
        "exp": datetime.now(UTC) + timedelta(hours=24),
    }
    return jwt.encode(
        payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm
    )


def _verify_curated_unlock_token(token: str | None, user_id: uuid.UUID) -> bool:
    if not token or not token.strip():
        return False
    try:
        payload = jwt.decode(
            token.strip(),
            settings.jwt_secret_key,
            algorithms=[settings.jwt_algorithm],
        )
        return (
            payload.get("purpose") == "curated_music_unlock"
            and payload.get("sub") == str(user_id)
        )
    except Exception:
        return False


@router.post("/music/admin-choice/unlock", response_model=CuratedUnlockOut)
def unlock_admin_choice(
    payload: CuratedUnlockRequest,
    current_user: User = Depends(get_current_user),
) -> CuratedUnlockOut:
    if current_user.role == "admin":
        return CuratedUnlockOut(
            unlocked=True,
            unlock_token=_create_curated_unlock_token(current_user.id),
        )
    expected = settings.music_curated_unlock_password
    if not hmac.compare_digest(payload.password, expected):
        raise Forbidden("Incorrect passphrase for Admin's Choice.")
    return CuratedUnlockOut(
        unlocked=True,
        unlock_token=_create_curated_unlock_token(current_user.id),
    )


@router.get("/music/admin-choice", response_model=PaginatedAdminMusicOut)
def list_admin_choice(
    request: Request,
    q: str | None = None,
    collection: str | None = None,
    genre: str | None = None,
    sort: Literal["recent", "title", "artist", "duration"] = "recent",
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=100, ge=1, le=100),
    x_curated_unlock_token: str | None = Header(
        default=None, alias="X-Curated-Unlock-Token"
    ),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PaginatedAdminMusicOut:
    if current_user.role != "admin" and not _verify_curated_unlock_token(
        x_curated_unlock_token, current_user.id
    ):
        raise Forbidden("Enter the Admin's Choice passphrase to unlock curated playlists.")
    return music_service.list_admin_choice(
        db,
        base_url=_base_url(request),
        user_id=current_user.id,
        q=q,
        collection=collection,
        genre=genre,
        sort=sort,
        page=page,
        page_size=page_size,
        include_unpublished=False,
    )


@router.get("/admin/music", response_model=PaginatedAdminMusicOut)
def admin_list_music(
    request: Request,
    q: str | None = None,
    collection: str | None = None,
    genre: str | None = None,
    sort: Literal["recent", "title", "artist", "duration"] = "recent",
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=100, ge=1, le=100),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> PaginatedAdminMusicOut:
    return music_service.list_admin_choice(
        db,
        base_url=_base_url(request),
        user_id=admin.id,
        q=q,
        collection=collection,
        genre=genre,
        sort=sort,
        page=page,
        page_size=page_size,
        include_unpublished=True,
    )


@router.post(
    "/admin/music",
    response_model=AdminMusicTrackOut,
    status_code=status.HTTP_201_CREATED,
)
async def admin_upload_music(
    request: Request,
    file: UploadFile = File(...),
    title: str = Form(...),
    artist: str = Form(""),
    album: str = Form(""),
    description: str = Form(""),
    genre: str = Form("Romantic"),
    collection: str = Form("Admin's Choice"),
    license_info: str = Form("CC0 / Public Domain"),
    allow_library_add: bool = Form(True),
    publication_status: Literal["published", "unpublished"] = Form("published"),
    cover: UploadFile | None = File(None),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminMusicTrackOut:
    audio_bytes = await file.read()
    cover_bytes = await cover.read() if cover is not None else None
    return music_service.create_admin_music_track(
        db,
        admin_id=admin.id,
        base_url=_base_url(request),
        title=title,
        artist=artist,
        album=album,
        description=description,
        genre=genre,
        collection=collection,
        license_info=license_info,
        allow_library_add=allow_library_add,
        publication_status=publication_status,
        audio_bytes=audio_bytes,
        audio_filename=file.filename or "track.mp3",
        cover_bytes=cover_bytes,
    )


@router.patch("/admin/music/{track_id}", response_model=AdminMusicTrackOut)
def admin_update_music(
    request: Request,
    track_id: uuid.UUID,
    payload: AdminMusicUpdateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminMusicTrackOut:
    return music_service.update_admin_music_track(
        db,
        track_id=track_id,
        admin_id=admin.id,
        base_url=_base_url(request),
        payload=payload,
    )


@router.delete("/admin/music/{track_id}", status_code=status.HTTP_204_NO_CONTENT)
def admin_delete_music(
    track_id: uuid.UUID,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Response:
    music_service.delete_admin_music_track(db, track_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------- Personal Music Library ----------


@router.post(
    "/music/library/upload",
    response_model=UserMusicTrackOut,
    status_code=status.HTTP_201_CREATED,
)
async def upload_personal_music(
    request: Request,
    file: UploadFile = File(...),
    title: str = Form(""),
    artist: str = Form(""),
    album: str = Form(""),
    rights_confirmed: bool = Form(False),
    cover: UploadFile | None = File(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserMusicTrackOut:
    audio_bytes = await file.read()
    cover_bytes = await cover.read() if cover is not None else None
    return music_service.upload_user_music_track(
        db,
        user_id=current_user.id,
        base_url=_base_url(request),
        title=title,
        artist=artist,
        album=album,
        rights_confirmed=rights_confirmed,
        audio_bytes=audio_bytes,
        audio_filename=file.filename or "track.mp3",
        cover_bytes=cover_bytes,
    )


@router.get("/music/library", response_model=PaginatedUserMusicOut)
def get_personal_library(
    request: Request,
    q: str | None = None,
    sort: Literal["recent", "title", "artist", "duration"] = "recent",
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=100, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PaginatedUserMusicOut:
    return music_service.list_user_library(
        db,
        user_id=current_user.id,
        base_url=_base_url(request),
        q=q,
        sort=sort,
        page=page,
        page_size=page_size,
    )


@router.post(
    "/music/library/add-admin/{track_id}",
    response_model=UserMusicTrackOut,
    status_code=status.HTTP_201_CREATED,
)
def add_admin_track_to_my_library(
    request: Request,
    track_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserMusicTrackOut:
    return music_service.add_admin_track_to_library(
        db,
        user_id=current_user.id,
        track_id=track_id,
        base_url=_base_url(request),
    )


@router.get("/music/library/{track_id}", response_model=UserMusicTrackOut)
def get_personal_track(
    request: Request,
    track_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserMusicTrackOut:
    return music_service.get_user_track(
        db, user_id=current_user.id, track_id=track_id, base_url=_base_url(request)
    )


@router.patch("/music/library/{track_id}", response_model=UserMusicTrackOut)
async def update_personal_track(
    request: Request,
    track_id: uuid.UUID,
    title: str | None = Form(None),
    artist: str | None = Form(None),
    album: str | None = Form(None),
    cover: UploadFile | None = File(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserMusicTrackOut:
    cover_bytes = await cover.read() if cover is not None else None
    return music_service.update_user_track(
        db,
        user_id=current_user.id,
        track_id=track_id,
        base_url=_base_url(request),
        payload=UserMusicUpdateRequest(title=title, artist=artist, album=album),
        cover_bytes=cover_bytes,
    )


@router.delete("/music/library/{track_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_personal_track(
    track_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    music_service.delete_user_track(db, user_id=current_user.id, track_id=track_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------- Playlists ----------


@router.get("/music/playlists", response_model=list[PlaylistOut])
def my_playlists(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[PlaylistOut]:
    return music_service.list_playlists(db, current_user.id, base_url=_base_url(request))


@router.post(
    "/music/playlists",
    response_model=PlaylistOut,
    status_code=status.HTTP_201_CREATED,
)
def create_playlist(
    payload: PlaylistCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PlaylistOut:
    return music_service.create_playlist(db, current_user.id, payload)


@router.patch("/music/playlists/{playlist_id}", response_model=PlaylistOut)
def update_playlist(
    request: Request,
    playlist_id: uuid.UUID,
    payload: PlaylistUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PlaylistOut:
    return music_service.update_playlist(
        db, current_user.id, playlist_id, payload, base_url=_base_url(request)
    )


@router.delete(
    "/music/playlists/{playlist_id}", status_code=status.HTTP_204_NO_CONTENT
)
def delete_playlist(
    playlist_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    music_service.delete_playlist(db, current_user.id, playlist_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/music/playlists/{playlist_id}/tracks", response_model=PlaylistOut)
def add_to_playlist(
    request: Request,
    playlist_id: uuid.UUID,
    payload: PlaylistAddTrackRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PlaylistOut:
    return music_service.add_track_to_playlist(
        db, current_user.id, playlist_id, payload, base_url=_base_url(request)
    )


@router.delete(
    "/music/playlists/{playlist_id}/tracks/{track_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def remove_from_playlist(
    playlist_id: uuid.UUID,
    track_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    music_service.remove_track_from_playlist(
        db, current_user.id, playlist_id, track_id
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------- Playback History ----------


@router.get("/music/history", response_model=list[PlaybackHistoryItemOut])
def get_music_history(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[PlaybackHistoryItemOut]:
    return music_service.list_playback_history(
        db, user_id=current_user.id, base_url=_base_url(request)
    )


@router.put("/music/history/{track_id}", response_model=PlaybackHistoryItemOut)
def save_music_history(
    request: Request,
    track_id: uuid.UUID,
    payload: PlaybackHistoryUpsertRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PlaybackHistoryItemOut:
    return music_service.upsert_playback_history(
        db,
        user_id=current_user.id,
        track_id=track_id,
        payload=payload,
        base_url=_base_url(request),
    )


# ---------- Signed Audio & Cover Streaming ----------


@router.get("/music/stream-url/{source}/{track_id}")
def refresh_music_stream_url(
    source: Literal["admin", "user"],
    track_id: uuid.UUID,
    request: Request,
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    uid = current_user.id if current_user else None
    music_service.resolve_signed_media(
        db,
        source=source,
        track_id=track_id,
        token_user_id=uid,
        kind="audio",
    )
    base_url = str(request.base_url).rstrip("/")
    return {
        "stream_url": music_service._build_stream_url(base_url, source, track_id, uid)
    }


@router.get("/music/stream/{source}/{track_id}")
def stream_music_file(
    source: Literal["admin", "user"],
    track_id: uuid.UUID,
    token: str = Query(...),
    db: Session = Depends(get_db),
) -> FileResponse:
    token_user_id = verify_stream_token(token=token, source=source, track_id=track_id)
    path, media_type = music_service.resolve_signed_media(
        db,
        source=source,
        track_id=track_id,
        token_user_id=token_user_id,
        kind="audio",
    )
    return FileResponse(path=str(path), media_type=media_type)


@router.get("/music/cover/{source}/{track_id}")
def stream_music_cover(
    source: Literal["admin", "user"],
    track_id: uuid.UUID,
    token: str = Query(...),
    db: Session = Depends(get_db),
) -> FileResponse:
    token_user_id = verify_stream_token(token=token, source=source, track_id=track_id)
    path, media_type = music_service.resolve_signed_media(
        db,
        source=source,
        track_id=track_id,
        token_user_id=token_user_id,
        kind="cover",
    )
    return FileResponse(path=str(path), media_type=media_type)


# ---------- External Providers (Spotify) ----------


@router.get("/music/providers", response_model=list[ExternalProviderStatusOut])
def list_external_providers(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ExternalProviderStatusOut]:
    return external_music_service.list_provider_statuses(db, current_user.id)


@router.get("/music/connect/{provider}")
def connect_external_provider(
    provider: str,
    mode: Literal["json", "redirect"] = "json",
    current_user: User = Depends(get_current_user),
):
    url = external_music_service.build_authorize_url(provider, current_user.id)
    if mode == "redirect":
        return RedirectResponse(url=url, status_code=status.HTTP_302_FOUND)
    return {"authorize_url": url}


@router.get("/music/callback/{provider}")
async def callback_external_provider(
    provider: str,
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
    db: Session = Depends(get_db),
) -> RedirectResponse:
    frontend = settings.frontend_url.rstrip("/")
    if provider != "spotify":
        return RedirectResponse(f"{frontend}/music?provider={provider}&status=unsupported")
    if error or not code or not state:
        msg = urllib.parse.quote(error or "Authorization cancelled")
        return RedirectResponse(
            f"{frontend}/music?provider=spotify&status=error&message={msg}"
        )
    try:
        await external_music_service.handle_spotify_callback(db, code=code, state=state)
        return RedirectResponse(f"{frontend}/music?provider=spotify&status=connected")
    except Exception as exc:
        msg = urllib.parse.quote(str(exc))
        return RedirectResponse(
            f"{frontend}/music?provider=spotify&status=error&message={msg}"
        )


@router.get(
    "/music/providers/spotify/playlists", response_model=list[ExternalPlaylistOut]
)
async def get_spotify_playlists(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ExternalPlaylistOut]:
    return await external_music_service.list_spotify_playlists(db, current_user.id)


@router.get(
    "/music/providers/spotify/playlists/{playlist_id}/tracks",
    response_model=list[ExternalTrackOut],
)
async def get_spotify_playlist_tracks(
    playlist_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ExternalTrackOut]:
    return await external_music_service.list_spotify_playlist_tracks(
        db, current_user.id, playlist_id
    )


@router.get(
    "/music/providers/spotify/token",
    response_model=SpotifyPlaybackTokenOut,
)
async def get_spotify_playback_token(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SpotifyPlaybackTokenOut:
    token = await external_music_service.get_spotify_access_token(db, current_user.id)
    return SpotifyPlaybackTokenOut(access_token=token)


@router.delete("/music/connect/{provider}", status_code=status.HTTP_204_NO_CONTENT)
def disconnect_external_provider(
    provider: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    external_music_service.disconnect_provider(db, current_user.id, provider)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
