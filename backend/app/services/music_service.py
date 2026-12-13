import io
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Literal

from PIL import Image, ImageOps
from sqlalchemy import delete, func, or_, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import BadRequest, Forbidden, NotFound
from app.core.music_storage import (
    AUDIO_CONTENT_TYPES,
    detect_audio_format,
    generate_stream_token,
    music_storage,
    sanitize_filename,
)
from app.models.music import (
    MusicPlaybackHistory,
    MusicTrack,
    Playlist,
    PlaylistTrack,
    UserMusicLibrary,
    UserMusicTrack,
)
from app.schemas.music import (
    AdminMusicTrackOut,
    AdminMusicUpdateRequest,
    MusicTrackCreateRequest,
    MusicTrackOut,
    PaginatedAdminMusicOut,
    PaginatedUserMusicOut,
    PlaybackHistoryItemOut,
    PlaybackHistoryUpsertRequest,
    PlaylistAddTrackRequest,
    PlaylistCreateRequest,
    PlaylistOut,
    PlaylistTrackItemOut,
    PlaylistUpdateRequest,
    UserMusicTrackOut,
    UserMusicUpdateRequest,
)

COVER_THUMB_SIZE = (400, 400)

CURATED_COLLECTIONS: tuple[str, ...] = (
    "Admin's Choice",
    "Musician's Special (Admin's Frnd)",
    "Devanshu's Choices",
    "Ashish's Choice",
)
CURATED_GENRES: tuple[str, ...] = ("Romantic", "Feel good", "Vibing")
STANDALONE_GENRE_PLAYLISTS: tuple[str, ...] = ("Sad", "Odia", "English")
ALL_CURATED_COLLECTIONS: tuple[str, ...] = CURATED_COLLECTIONS + STANDALONE_GENRE_PLAYLISTS


def _normalize_collection(val: str | None) -> str:
    clean = (val or "").strip()
    for c in ALL_CURATED_COLLECTIONS:
        if c.lower() == clean.lower():
            return c
    return CURATED_COLLECTIONS[0]


def _normalize_curated_genre(val: str | None) -> str:
    clean = (val or "").strip()
    for g in CURATED_GENRES + STANDALONE_GENRE_PLAYLISTS:
        if g.lower() == clean.lower():
            return g
    return clean or CURATED_GENRES[0]


def ensure_curated_music_folders() -> Path:
    curated_root = (
        Path(__file__).resolve().parents[2] / settings.music_storage_dir / "curated"
    )
    for col in CURATED_COLLECTIONS:
        for genre in CURATED_GENRES:
            (curated_root / col / genre).mkdir(parents=True, exist_ok=True)
    for sg in STANDALONE_GENRE_PLAYLISTS:
        (curated_root / sg).mkdir(parents=True, exist_ok=True)
    return curated_root


def _has_existing_folder_file(storage_key: str, *, prefix: str) -> bool:
    """Return True only when storage_key points to an existing file under the expected folder."""
    return bool(
        storage_key
        and storage_key.startswith(prefix)
        and music_storage.resolve_path(storage_key) is not None
    )


def sync_curated_folders_to_db(db: Session) -> None:
    """Register audio files in curated folders and prune tracks whose files no longer exist."""
    curated_root = ensure_curated_music_folders()
    existing_tracks = list(db.scalars(select(MusicTrack)).all())
    existing_keys = {t.storage_key for t in existing_tracks if t.storage_key}
    disk_keys: set[str] = set()
    changed = False

    folder_targets: list[tuple[str, str, Path, str]] = []
    for col in CURATED_COLLECTIONS:
        for genre in CURATED_GENRES:
            folder_targets.append(
                (col, genre, curated_root / col / genre, f"curated/{col}/{genre}")
            )
    for sg in STANDALONE_GENRE_PLAYLISTS:
        folder_targets.append((sg, sg, curated_root / sg, f"curated/{sg}"))

    for col, genre, folder, key_prefix in folder_targets:
        if not folder.is_dir():
            continue
        for file_path in sorted(folder.iterdir()):
            if not file_path.is_file():
                continue
            rel_key = f"{key_prefix}/{file_path.name}"
            disk_keys.add(rel_key)
            if rel_key in existing_keys:
                continue
            try:
                file_size = file_path.stat().st_size
                with file_path.open("rb") as fp:
                    header = fp.read(4096)
                fmt, _ = detect_audio_format(header, file_path.name)
                duration_seconds = max(1, round(file_size / 20_000))
            except Exception:
                continue
            track = MusicTrack(
                title=file_path.stem.replace("_", " ").replace("-", " ").strip()[:160]
                or file_path.name,
                artist=col,
                album=col if col == genre else f"{col} · {genre}",
                description="",
                genre=genre,
                collection=col,
                category=genre.lower()[:40],
                license_info="Curated Asmanjas Selection",
                allow_library_add=True,
                audio_url="",
                storage_key=rel_key,
                cover_image_key="",
                file_format=fmt,
                duration_seconds=duration_seconds,
                publication_status="published",
                is_active=True,
            )
            db.add(track)
            existing_keys.add(rel_key)
            changed = True

    seen_existing_keys: set[str] = set()
    duplicate_ids: list[uuid.UUID] = []
    for t in existing_tracks:
        if t.storage_key:
            if t.storage_key in seen_existing_keys:
                duplicate_ids.append(t.id)
            else:
                seen_existing_keys.add(t.storage_key)

    stale_ids = list(
        set(duplicate_ids)
        | {
            t.id
            for t in existing_tracks
            if t.storage_key not in disk_keys
            and not _has_existing_folder_file(t.storage_key, prefix="curated/")
        }
    )
    if stale_ids:
        db.execute(
            delete(UserMusicLibrary).where(
                UserMusicLibrary.source_type == "admin",
                UserMusicLibrary.source_track_id.in_(stale_ids),
            )
        )
        db.execute(
            delete(PlaylistTrack).where(
                or_(
                    PlaylistTrack.track_id.in_(stale_ids),
                    (PlaylistTrack.source_type == "admin")
                    & (PlaylistTrack.source_track_id.in_(stale_ids)),
                )
            )
        )
        db.execute(
            delete(MusicPlaybackHistory).where(
                MusicPlaybackHistory.track_source == "admin",
                MusicPlaybackHistory.track_id.in_(stale_ids),
            )
        )
        db.execute(delete(MusicTrack).where(MusicTrack.id.in_(stale_ids)))
        changed = True

    if changed:
        db.commit()


def _process_cover_bytes(raw_cover: bytes | None) -> bytes | None:
    if not raw_cover:
        return None
    if len(raw_cover) > 5 * 1024 * 1024:
        raise BadRequest("Cover image must be 5 MB or smaller")
    try:
        img = Image.open(io.BytesIO(raw_cover))
        img = ImageOps.exif_transpose(img).convert("RGB")
        fitted = ImageOps.fit(img, COVER_THUMB_SIZE, method=Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        fitted.save(buf, format="JPEG", quality=88, optimize=True)
        return buf.getvalue()
    except Exception as exc:
        raise BadRequest("Invalid cover image file.") from exc


def _build_stream_url(
    base_url: str, source: Literal["admin", "user"], track_id: uuid.UUID, user_id: uuid.UUID | None
) -> str:
    token = generate_stream_token(source=source, track_id=track_id, user_id=user_id)
    return f"{base_url}/api/v1/music/stream/{source}/{track_id}?token={token}"


def _build_cover_url(
    base_url: str,
    source: Literal["admin", "user"],
    track_id: uuid.UUID,
    cover_key: str,
    user_id: uuid.UUID | None,
) -> str:
    if not cover_key:
        return ""
    token = generate_stream_token(source=source, track_id=track_id, user_id=user_id)
    return f"{base_url}/api/v1/music/cover/{source}/{track_id}?token={token}"


def _admin_track_to_out(
    t: MusicTrack, *, base_url: str, user_id: uuid.UUID | None
) -> AdminMusicTrackOut:
    stream_url = (
        _build_stream_url(base_url, "admin", t.id, user_id)
        if t.storage_key
        else t.audio_url
    )
    cover_url = _build_cover_url(base_url, "admin", t.id, t.cover_image_key, user_id)
    return AdminMusicTrackOut(
        id=t.id,
        title=t.title,
        artist=t.artist,
        album=t.album,
        description=t.description,
        genre=t.genre or t.category or "Romantic",
        collection=t.collection or "Admin's Choice",
        category=t.category,
        license_info=t.license_info,
        allow_library_add=t.allow_library_add,
        file_format=t.file_format,
        duration_seconds=t.duration_seconds,
        publication_status=t.publication_status,
        stream_url=stream_url,
        cover_url=cover_url,
        created_at=t.created_at,
        updated_at=t.updated_at,
    )


def _user_track_to_out(
    t: UserMusicTrack, *, base_url: str, added_at: datetime | None = None
) -> UserMusicTrackOut:
    return UserMusicTrackOut(
        id=t.id,
        source_type="user",
        title=t.title,
        artist=t.artist,
        album=t.album,
        genre="",
        duration_seconds=t.duration_seconds,
        file_format=t.file_format,
        file_size=t.file_size,
        upload_status=t.upload_status,
        stream_url=_build_stream_url(base_url, "user", t.id, t.user_id),
        cover_url=_build_cover_url(base_url, "user", t.id, t.cover_image_key, t.user_id),
        added_at=added_at or t.created_at,
    )


# ---------- Legacy / Compatibility ----------


def list_tracks(db: Session, category: str | None = None) -> list[MusicTrack]:
    stmt = select(MusicTrack).where(
        MusicTrack.is_active.is_(True),
        MusicTrack.publication_status == "published",
        MusicTrack.storage_key.like("curated/%"),
    )
    if category and category.strip():
        stmt = stmt.where(func.lower(MusicTrack.category) == category.strip().lower())
    stmt = stmt.order_by(MusicTrack.title.asc())
    return [
        t
        for t in db.scalars(stmt).all()
        if _has_existing_folder_file(t.storage_key, prefix="curated/")
    ]


def create_track(db: Session, payload: MusicTrackCreateRequest) -> MusicTrack:
    track = MusicTrack(
        title=payload.title.strip(),
        artist=payload.artist.strip(),
        category=payload.category.strip().lower(),
        genre=payload.category.strip().capitalize() or "Focus",
        license_info=payload.license_info.strip(),
        audio_url=payload.audio_url.strip(),
        duration_seconds=payload.duration_seconds,
        publication_status="published",
    )
    db.add(track)
    db.commit()
    db.refresh(track)
    return track


# ---------- Admin's Choice Catalogue ----------


def list_admin_choice(
    db: Session,
    *,
    base_url: str,
    user_id: uuid.UUID | None,
    q: str | None = None,
    collection: str | None = None,
    genre: str | None = None,
    sort: Literal["recent", "title", "artist", "duration"] = "recent",
    page: int = 1,
    page_size: int = 10,
    include_unpublished: bool = False,
) -> PaginatedAdminMusicOut:
    if page == 1:
        sync_curated_folders_to_db(db)

    filters = [MusicTrack.storage_key.like("curated/%")]
    if not include_unpublished:
        filters.append(MusicTrack.is_active.is_(True))
        filters.append(MusicTrack.publication_status == "published")

    if q and q.strip():
        pattern = f"%{q.strip()}%"
        filters.append(
            or_(
                MusicTrack.title.ilike(pattern),
                MusicTrack.artist.ilike(pattern),
                MusicTrack.album.ilike(pattern),
            )
        )

    if collection and collection.strip():
        filters.append(func.lower(MusicTrack.collection) == collection.strip().lower())

    if genre and genre.strip():
        filters.append(func.lower(MusicTrack.genre) == genre.strip().lower())

    total = db.scalar(select(func.count(MusicTrack.id)).where(*filters))
    order_map = {
        "title": MusicTrack.title.asc(),
        "artist": MusicTrack.artist.asc(),
        "duration": MusicTrack.duration_seconds.asc(),
        "recent": MusicTrack.created_at.desc(),
    }
    order_clause = order_map.get(sort, MusicTrack.created_at.desc())
    offset = (page - 1) * page_size
    rows = [
        t
        for t in db.scalars(
            select(MusicTrack)
            .where(*filters)
            .order_by(order_clause, MusicTrack.id.asc())
            .offset(offset)
            .limit(page_size)
        ).all()
        if _has_existing_folder_file(t.storage_key, prefix="curated/")
    ]

    genre_filters = (
        []
        if include_unpublished
        else [MusicTrack.is_active.is_(True), MusicTrack.publication_status == "published"]
    )
    genres = list(CURATED_GENRES + STANDALONE_GENRE_PLAYLISTS)
    for g in db.scalars(select(MusicTrack.genre).where(*genre_filters)).all():
        if g and g.strip() and g.strip() not in genres:
            genres.append(g.strip())

    return PaginatedAdminMusicOut(
        items=[_admin_track_to_out(t, base_url=base_url, user_id=user_id) for t in rows],
        collections=list(ALL_CURATED_COLLECTIONS),
        genres=genres,
        total=int(total or 0),
        page=page,
        page_size=page_size,
    )


def create_admin_music_track(
    db: Session,
    *,
    admin_id: uuid.UUID,
    base_url: str,
    title: str,
    artist: str,
    album: str,
    description: str,
    genre: str,
    collection: str = "Admin's Choice",
    license_info: str = "CC0 / Public Domain",
    allow_library_add: bool = True,
    publication_status: Literal["published", "unpublished"] = "published",
    audio_bytes: bytes = b"",
    audio_filename: str = "track.mp3",
    cover_bytes: bytes | None = None,
) -> AdminMusicTrackOut:
    clean_title = title.strip()
    if not clean_title:
        raise BadRequest("Track title is required")

    max_bytes = settings.music_max_upload_mb * 1024 * 1024
    if len(audio_bytes) > max_bytes:
        raise BadRequest(f"Audio file exceeds {settings.music_max_upload_mb} MB limit")

    ensure_curated_music_folders()
    norm_collection = _normalize_collection(collection)
    norm_genre = (
        norm_collection
        if norm_collection in STANDALONE_GENRE_PLAYLISTS
        else _normalize_curated_genre(genre)
    )

    fmt, duration_seconds = detect_audio_format(audio_bytes, audio_filename)
    track_id = uuid.uuid4()
    safe_stem = sanitize_filename(audio_filename)
    audio_key = (
        f"curated/{norm_collection}/{track_id}_{safe_stem}.{fmt}"
        if norm_collection in STANDALONE_GENRE_PLAYLISTS
        else f"curated/{norm_collection}/{norm_genre}/{track_id}_{safe_stem}.{fmt}"
    )
    music_storage.put_bytes(audio_key, audio_bytes)

    cover_key = ""
    processed_cover = _process_cover_bytes(cover_bytes)
    if processed_cover:
        cover_key = f"curated/_covers/{track_id}.jpg"
        music_storage.put_bytes(cover_key, processed_cover)

    track = MusicTrack(
        id=track_id,
        title=clean_title,
        artist=artist.strip(),
        album=album.strip(),
        description=description.strip(),
        genre=norm_genre,
        collection=norm_collection,
        category=norm_genre.lower()[:40],
        license_info=license_info.strip() or "CC0 / Public Domain",
        allow_library_add=allow_library_add,
        audio_url="",
        storage_key=audio_key,
        cover_image_key=cover_key,
        file_format=fmt,
        duration_seconds=duration_seconds,
        publication_status=publication_status,
        is_active=(publication_status == "published"),
        uploaded_by=admin_id,
    )
    db.add(track)
    db.commit()
    db.refresh(track)
    return _admin_track_to_out(track, base_url=base_url, user_id=admin_id)


def update_admin_music_track(
    db: Session,
    *,
    track_id: uuid.UUID,
    admin_id: uuid.UUID,
    base_url: str,
    payload: AdminMusicUpdateRequest,
) -> AdminMusicTrackOut:
    track = db.get(MusicTrack, track_id)
    if track is None:
        raise NotFound("Track not found")

    if payload.title is not None:
        t = payload.title.strip()
        if not t:
            raise BadRequest("Track title cannot be empty")
        track.title = t
    if payload.artist is not None:
        track.artist = payload.artist.strip()
    if payload.album is not None:
        track.album = payload.album.strip()
    if payload.description is not None:
        track.description = payload.description.strip()
    if payload.genre is not None:
        g = _normalize_curated_genre(payload.genre)
        track.genre = g
        track.category = g.lower()[:40]
    if payload.collection is not None:
        track.collection = _normalize_collection(payload.collection)
    if payload.license_info is not None:
        track.license_info = payload.license_info.strip()
    if payload.allow_library_add is not None:
        track.allow_library_add = payload.allow_library_add
    if payload.publication_status is not None:
        track.publication_status = payload.publication_status
        track.is_active = payload.publication_status == "published"

    db.commit()
    db.refresh(track)
    return _admin_track_to_out(track, base_url=base_url, user_id=admin_id)


def delete_admin_music_track(db: Session, track_id: uuid.UUID) -> None:
    track = db.get(MusicTrack, track_id)
    if track is None:
        raise NotFound("Track not found")
    music_storage.delete(track.storage_key)
    music_storage.delete(track.cover_image_key)
    db.execute(
        delete(UserMusicLibrary).where(
            UserMusicLibrary.source_type == "admin",
            UserMusicLibrary.source_track_id == track.id,
        )
    )
    db.execute(
        delete(PlaylistTrack).where(
            PlaylistTrack.source_type == "admin",
            PlaylistTrack.source_track_id == track.id,
        )
    )
    db.delete(track)
    db.commit()


# ---------- Personal Music Library ----------


def upload_user_music_track(
    db: Session,
    *,
    user_id: uuid.UUID,
    base_url: str,
    title: str,
    artist: str,
    album: str,
    rights_confirmed: bool,
    audio_bytes: bytes,
    audio_filename: str,
    cover_bytes: bytes | None = None,
) -> UserMusicTrackOut:
    if not rights_confirmed:
        raise BadRequest(
            "You must confirm you own the rights or license to upload and use this audio."
        )

    clean_title = title.strip() or Path(audio_filename).stem
    max_bytes = settings.music_max_upload_mb * 1024 * 1024
    if len(audio_bytes) > max_bytes:
        raise BadRequest(f"Audio file exceeds {settings.music_max_upload_mb} MB limit.")

    used_bytes = int(
        db.scalar(
            select(func.coalesce(func.sum(UserMusicTrack.file_size), 0)).where(
                UserMusicTrack.user_id == user_id
            )
        )
        or 0
    )
    quota_bytes = settings.music_user_quota_mb * 1024 * 1024
    if used_bytes + len(audio_bytes) > quota_bytes:
        raise BadRequest(
            f"Upload would exceed your {settings.music_user_quota_mb} MB personal music quota."
        )

    fmt, duration_seconds = detect_audio_format(audio_bytes, audio_filename)
    track_id = uuid.uuid4()
    safe_stem = sanitize_filename(audio_filename)
    audio_key = f"users/{user_id}/tracks/{track_id}_{safe_stem}.{fmt}"
    music_storage.put_bytes(audio_key, audio_bytes)

    cover_key = ""
    processed_cover = _process_cover_bytes(cover_bytes)
    if processed_cover:
        cover_key = f"users/{user_id}/covers/{track_id}.jpg"
        music_storage.put_bytes(cover_key, processed_cover)

    track = UserMusicTrack(
        id=track_id,
        user_id=user_id,
        title=clean_title[:160],
        artist=artist.strip()[:120],
        album=album.strip()[:160],
        duration_seconds=duration_seconds,
        file_format=fmt,
        file_size=len(audio_bytes),
        storage_key=audio_key,
        cover_image_key=cover_key,
        upload_status="ready",
        rights_confirmed=True,
    )
    db.add(track)
    db.add(
        UserMusicLibrary(
            user_id=user_id,
            source_type="user",
            source_track_id=track_id,
        )
    )
    db.commit()
    db.refresh(track)
    return _user_track_to_out(track, base_url=base_url)


def add_admin_track_to_library(
    db: Session, *, user_id: uuid.UUID, track_id: uuid.UUID, base_url: str
) -> UserMusicTrackOut:
    track = db.get(MusicTrack, track_id)
    if (
        track is None
        or not track.is_active
        or track.publication_status != "published"
        or not _has_existing_folder_file(track.storage_key, prefix="curated/")
    ):
        raise NotFound("Track not found")
    if not track.allow_library_add:
        raise Forbidden("This track's license does not permit adding to personal libraries.")

    existing = db.scalar(
        select(UserMusicLibrary).where(
            UserMusicLibrary.user_id == user_id,
            UserMusicLibrary.source_type == "admin",
            UserMusicLibrary.source_track_id == track.id,
        )
    )
    if existing is None:
        existing = UserMusicLibrary(
            user_id=user_id,
            source_type="admin",
            source_track_id=track.id,
        )
        db.add(existing)
        db.commit()
        db.refresh(existing)

    admin_out = _admin_track_to_out(track, base_url=base_url, user_id=user_id)
    return UserMusicTrackOut(
        id=track.id,
        source_type="admin",
        title=track.title,
        artist=track.artist,
        album=track.album,
        genre=track.genre,
        duration_seconds=track.duration_seconds,
        file_format=track.file_format,
        file_size=0,
        upload_status="ready",
        stream_url=admin_out.stream_url,
        cover_url=admin_out.cover_url,
        added_at=existing.added_at,
    )


def list_user_library(
    db: Session,
    *,
    user_id: uuid.UUID,
    base_url: str,
    q: str | None = None,
    sort: Literal["recent", "title", "artist", "duration"] = "recent",
    page: int = 1,
    page_size: int = 20,
) -> PaginatedUserMusicOut:
    entries = list(
        db.scalars(
            select(UserMusicLibrary).where(UserMusicLibrary.user_id == user_id)
        ).all()
    )

    user_ids = [e.source_track_id for e in entries if e.source_type == "user"]
    admin_ids = [e.source_track_id for e in entries if e.source_type == "admin"]

    user_tracks = {
        t.id: t
        for t in db.scalars(
            select(UserMusicTrack).where(
                UserMusicTrack.user_id == user_id,
                UserMusicTrack.id.in_(user_ids) if user_ids else False,
            )
        ).all()
        if _has_existing_folder_file(t.storage_key, prefix="users/")
    } if user_ids else {}

    admin_tracks = {
        t.id: t
        for t in db.scalars(
            select(MusicTrack).where(
                MusicTrack.is_active.is_(True),
                MusicTrack.publication_status == "published",
                MusicTrack.id.in_(admin_ids),
            )
        ).all()
        if _has_existing_folder_file(t.storage_key, prefix="curated/")
    } if admin_ids else {}

    items: list[UserMusicTrackOut] = []
    for entry in entries:
        if entry.source_type == "user" and entry.source_track_id in user_tracks:
            items.append(
                _user_track_to_out(
                    user_tracks[entry.source_track_id],
                    base_url=base_url,
                    added_at=entry.added_at,
                )
            )
        elif entry.source_type == "admin" and entry.source_track_id in admin_tracks:
            t = admin_tracks[entry.source_track_id]
            admin_out = _admin_track_to_out(t, base_url=base_url, user_id=user_id)
            items.append(
                UserMusicTrackOut(
                    id=t.id,
                    source_type="admin",
                    title=t.title,
                    artist=t.artist,
                    album=t.album,
                    genre=t.genre,
                    duration_seconds=t.duration_seconds,
                    file_format=t.file_format,
                    file_size=0,
                    upload_status="ready",
                    stream_url=admin_out.stream_url,
                    cover_url=admin_out.cover_url,
                    added_at=entry.added_at,
                )
            )

    if q and q.strip():
        needle = q.strip().lower()
        items = [
            it
            for it in items
            if needle in it.title.lower()
            or needle in it.artist.lower()
            or needle in it.album.lower()
        ]

    if sort == "title":
        items.sort(key=lambda x: x.title.lower())
    elif sort == "artist":
        items.sort(key=lambda x: (x.artist.lower(), x.title.lower()))
    elif sort == "duration":
        items.sort(key=lambda x: x.duration_seconds)
    else:
        items.sort(key=lambda x: x.added_at, reverse=True)

    total = len(items)
    offset = (page - 1) * page_size
    paged = items[offset : offset + page_size]

    used_bytes = int(
        db.scalar(
            select(func.coalesce(func.sum(UserMusicTrack.file_size), 0)).where(
                UserMusicTrack.user_id == user_id
            )
        )
        or 0
    )
    return PaginatedUserMusicOut(
        items=paged,
        total=total,
        page=page,
        page_size=page_size,
        quota_used_bytes=used_bytes,
        quota_limit_bytes=settings.music_user_quota_mb * 1024 * 1024,
    )


def get_user_track(
    db: Session, *, user_id: uuid.UUID, track_id: uuid.UUID, base_url: str
) -> UserMusicTrackOut:
    track = db.scalar(
        select(UserMusicTrack).where(
            UserMusicTrack.id == track_id, UserMusicTrack.user_id == user_id
        )
    )
    if track is None:
        raise NotFound("Music track not found")
    return _user_track_to_out(track, base_url=base_url)


def update_user_track(
    db: Session,
    *,
    user_id: uuid.UUID,
    track_id: uuid.UUID,
    base_url: str,
    payload: UserMusicUpdateRequest,
    cover_bytes: bytes | None = None,
) -> UserMusicTrackOut:
    track = db.scalar(
        select(UserMusicTrack).where(
            UserMusicTrack.id == track_id, UserMusicTrack.user_id == user_id
        )
    )
    if track is None:
        raise NotFound("Music track not found")

    if payload.title is not None:
        t = payload.title.strip()
        if not t:
            raise BadRequest("Track title cannot be empty")
        track.title = t
    if payload.artist is not None:
        track.artist = payload.artist.strip()
    if payload.album is not None:
        track.album = payload.album.strip()

    processed_cover = _process_cover_bytes(cover_bytes)
    if processed_cover:
        if track.cover_image_key:
            music_storage.delete(track.cover_image_key)
        cover_key = f"users/{user_id}/covers/{track.id}.jpg"
        music_storage.put_bytes(cover_key, processed_cover)
        track.cover_image_key = cover_key

    db.commit()
    db.refresh(track)
    return _user_track_to_out(track, base_url=base_url)


def delete_user_track(
    db: Session, *, user_id: uuid.UUID, track_id: uuid.UUID
) -> None:
    track = db.scalar(
        select(UserMusicTrack).where(
            UserMusicTrack.id == track_id, UserMusicTrack.user_id == user_id
        )
    )
    if track is not None:
        music_storage.delete(track.storage_key)
        music_storage.delete(track.cover_image_key)
        db.execute(
            delete(UserMusicLibrary).where(
                UserMusicLibrary.user_id == user_id,
                UserMusicLibrary.source_type == "user",
                UserMusicLibrary.source_track_id == track.id,
            )
        )
        db.execute(
            delete(PlaylistTrack).where(
                PlaylistTrack.source_type == "user",
                PlaylistTrack.source_track_id == track.id,
            )
        )
        db.delete(track)
        db.commit()
        return

    # Also allow removing a saved Admin's Choice entry from personal library
    lib_entry = db.scalar(
        select(UserMusicLibrary).where(
            UserMusicLibrary.user_id == user_id,
            UserMusicLibrary.source_type == "admin",
            UserMusicLibrary.source_track_id == track_id,
        )
    )
    if lib_entry is None:
        raise NotFound("Music track not found")
    db.delete(lib_entry)
    db.commit()


# ---------- Playlists ----------


def _resolve_playlist_tracks(
    db: Session, playlists: list[Playlist], *, base_url: str, user_id: uuid.UUID
) -> dict[uuid.UUID, list[PlaylistTrackItemOut]]:
    if not playlists:
        return {}
    pl_ids = [p.id for p in playlists]
    pt_rows = list(
        db.scalars(
            select(PlaylistTrack)
            .where(PlaylistTrack.playlist_id.in_(pl_ids))
            .order_by(PlaylistTrack.position.asc())
        ).all()
    )
    admin_ids = {
        pt.source_track_id or pt.track_id
        for pt in pt_rows
        if pt.source_type == "admin" and (pt.source_track_id or pt.track_id)
    }
    user_ids = {
        pt.source_track_id
        for pt in pt_rows
        if pt.source_type == "user" and pt.source_track_id
    }

    admin_map = {
        t.id: t
        for t in db.scalars(
            select(MusicTrack).where(
                MusicTrack.id.in_(admin_ids),
                MusicTrack.is_active.is_(True),
                MusicTrack.publication_status == "published",
            )
        ).all()
        if _has_existing_folder_file(t.storage_key, prefix="curated/")
    } if admin_ids else {}

    user_map = {
        t.id: t
        for t in db.scalars(
            select(UserMusicTrack).where(
                UserMusicTrack.id.in_(user_ids),
                UserMusicTrack.user_id == user_id,
            )
        ).all()
        if _has_existing_folder_file(t.storage_key, prefix="users/")
    } if user_ids else {}

    out_map: dict[uuid.UUID, list[PlaylistTrackItemOut]] = {}
    for pt in pt_rows:
        tid = pt.source_track_id or pt.track_id
        if tid is None:
            continue
        if pt.source_type == "admin" and tid in admin_map:
            t = admin_map[tid]
            a_out = _admin_track_to_out(t, base_url=base_url, user_id=user_id)
            out_map.setdefault(pt.playlist_id, []).append(
                PlaylistTrackItemOut(
                    id=t.id,
                    source_type="admin",
                    title=t.title,
                    artist=t.artist,
                    album=t.album,
                    duration_seconds=t.duration_seconds,
                    stream_url=a_out.stream_url,
                    cover_url=a_out.cover_url,
                    position=pt.position,
                )
            )
        elif pt.source_type == "user" and tid in user_map:
            t = user_map[tid]
            u_out = _user_track_to_out(t, base_url=base_url)
            out_map.setdefault(pt.playlist_id, []).append(
                PlaylistTrackItemOut(
                    id=t.id,
                    source_type="user",
                    title=t.title,
                    artist=t.artist,
                    album=t.album,
                    duration_seconds=t.duration_seconds,
                    stream_url=u_out.stream_url,
                    cover_url=u_out.cover_url,
                    position=pt.position,
                )
            )
    return out_map


def create_playlist(
    db: Session, user_id: uuid.UUID, payload: PlaylistCreateRequest
) -> PlaylistOut:
    name = payload.name.strip()
    if not name:
        raise BadRequest("Playlist name cannot be empty")
    pl = Playlist(
        user_id=user_id, name=name, description=payload.description.strip()
    )
    db.add(pl)
    db.commit()
    db.refresh(pl)
    return PlaylistOut(
        id=pl.id,
        name=pl.name,
        description=pl.description,
        created_at=pl.created_at,
        tracks=[],
    )


def list_playlists(
    db: Session, user_id: uuid.UUID, *, base_url: str = ""
) -> list[PlaylistOut]:
    playlists = list(
        db.scalars(
            select(Playlist)
            .where(Playlist.user_id == user_id)
            .order_by(Playlist.created_at.desc())
        ).all()
    )
    tracks_by_pl = _resolve_playlist_tracks(
        db, playlists, base_url=base_url, user_id=user_id
    )
    return [
        PlaylistOut(
            id=p.id,
            name=p.name,
            description=p.description,
            created_at=p.created_at,
            tracks=tracks_by_pl.get(p.id, []),
        )
        for p in playlists
    ]


def update_playlist(
    db: Session,
    user_id: uuid.UUID,
    playlist_id: uuid.UUID,
    payload: PlaylistUpdateRequest,
    *,
    base_url: str = "",
) -> PlaylistOut:
    pl = db.scalar(
        select(Playlist).where(Playlist.id == playlist_id, Playlist.user_id == user_id)
    )
    if pl is None:
        raise NotFound("Playlist not found")
    if payload.name is not None:
        n = payload.name.strip()
        if not n:
            raise BadRequest("Playlist name cannot be empty")
        pl.name = n
    if payload.description is not None:
        pl.description = payload.description.strip()
    db.commit()
    db.refresh(pl)
    tracks_by_pl = _resolve_playlist_tracks(db, [pl], base_url=base_url, user_id=user_id)
    return PlaylistOut(
        id=pl.id,
        name=pl.name,
        description=pl.description,
        created_at=pl.created_at,
        tracks=tracks_by_pl.get(pl.id, []),
    )


def delete_playlist(
    db: Session, user_id: uuid.UUID, playlist_id: uuid.UUID
) -> None:
    pl = db.scalar(
        select(Playlist).where(Playlist.id == playlist_id, Playlist.user_id == user_id)
    )
    if pl is None:
        raise NotFound("Playlist not found")
    db.delete(pl)
    db.commit()


def add_track_to_playlist(
    db: Session,
    user_id: uuid.UUID,
    playlist_id: uuid.UUID,
    payload: PlaylistAddTrackRequest,
    *,
    base_url: str = "",
) -> PlaylistOut:
    pl = db.scalar(
        select(Playlist).where(Playlist.id == playlist_id, Playlist.user_id == user_id)
    )
    if pl is None:
        raise NotFound("Playlist not found")

    if payload.source_type == "admin":
        track = db.get(MusicTrack, payload.track_id)
        if (
            track is None
            or not track.is_active
            or track.publication_status != "published"
            or not _has_existing_folder_file(track.storage_key, prefix="curated/")
        ):
            raise NotFound("Track not found")
    else:
        utrack = db.scalar(
            select(UserMusicTrack).where(
                UserMusicTrack.id == payload.track_id,
                UserMusicTrack.user_id == user_id,
            )
        )
        if utrack is None or not _has_existing_folder_file(
            utrack.storage_key, prefix="users/"
        ):
            raise NotFound("Track not found")

    max_pos = db.scalar(
        select(func.coalesce(func.max(PlaylistTrack.position), 0)).where(
            PlaylistTrack.playlist_id == pl.id
        )
    )
    db.add(
        PlaylistTrack(
            playlist_id=pl.id,
            track_id=payload.track_id if payload.source_type == "admin" else None,
            source_type=payload.source_type,
            source_track_id=payload.track_id,
            position=int(max_pos or 0) + 1,
        )
    )
    db.commit()
    return list_playlists(db, user_id, base_url=base_url)[0]


def remove_track_from_playlist(
    db: Session, user_id: uuid.UUID, playlist_id: uuid.UUID, track_id: uuid.UUID
) -> None:
    pl = db.scalar(
        select(Playlist).where(Playlist.id == playlist_id, Playlist.user_id == user_id)
    )
    if pl is None:
        raise NotFound("Playlist not found")
    db.execute(
        delete(PlaylistTrack).where(
            PlaylistTrack.playlist_id == pl.id,
            or_(
                PlaylistTrack.source_track_id == track_id,
                PlaylistTrack.track_id == track_id,
            ),
        )
    )
    db.commit()


# ---------- Playback History ----------


def upsert_playback_history(
    db: Session,
    *,
    user_id: uuid.UUID,
    track_id: uuid.UUID,
    payload: PlaybackHistoryUpsertRequest,
    base_url: str,
) -> PlaybackHistoryItemOut:
    entry = db.scalar(
        select(MusicPlaybackHistory).where(
            MusicPlaybackHistory.user_id == user_id,
            MusicPlaybackHistory.track_source == payload.track_source,
            MusicPlaybackHistory.track_id == track_id,
        )
    )
    now = datetime.now(UTC)
    if entry is None:
        entry = MusicPlaybackHistory(
            user_id=user_id,
            track_source=payload.track_source,
            track_id=track_id,
            last_position_seconds=payload.last_position_seconds,
            last_played_at=now,
        )
        db.add(entry)
    else:
        entry.last_position_seconds = payload.last_position_seconds
        entry.last_played_at = now
    db.commit()

    items = list_playback_history(db, user_id=user_id, base_url=base_url, limit=1)
    if not items:
        raise NotFound("Track not found")
    return items[0]


def list_playback_history(
    db: Session, *, user_id: uuid.UUID, base_url: str, limit: int = 20
) -> list[PlaybackHistoryItemOut]:
    rows = list(
        db.scalars(
            select(MusicPlaybackHistory)
            .where(MusicPlaybackHistory.user_id == user_id)
            .order_by(MusicPlaybackHistory.last_played_at.desc())
            .limit(limit)
        ).all()
    )
    if not rows:
        return []

    admin_ids = {r.track_id for r in rows if r.track_source == "admin"}
    user_ids = {r.track_id for r in rows if r.track_source == "user"}

    admin_map = {
        t.id: t
        for t in db.scalars(
            select(MusicTrack).where(
                MusicTrack.id.in_(admin_ids),
                MusicTrack.is_active.is_(True),
                MusicTrack.publication_status == "published",
            )
        ).all()
        if _has_existing_folder_file(t.storage_key, prefix="curated/")
    } if admin_ids else {}

    user_map = {
        t.id: t
        for t in db.scalars(
            select(UserMusicTrack).where(
                UserMusicTrack.id.in_(user_ids), UserMusicTrack.user_id == user_id
            )
        ).all()
        if _has_existing_folder_file(t.storage_key, prefix="users/")
    } if user_ids else {}

    out: list[PlaybackHistoryItemOut] = []
    for r in rows:
        if r.track_source == "admin" and r.track_id in admin_map:
            t = admin_map[r.track_id]
            a_out = _admin_track_to_out(t, base_url=base_url, user_id=user_id)
            out.append(
                PlaybackHistoryItemOut(
                    track_id=t.id,
                    track_source="admin",
                    title=t.title,
                    artist=t.artist,
                    duration_seconds=t.duration_seconds,
                    stream_url=a_out.stream_url,
                    cover_url=a_out.cover_url,
                    last_position_seconds=r.last_position_seconds,
                    last_played_at=r.last_played_at,
                )
            )
        elif r.track_source == "user" and r.track_id in user_map:
            t = user_map[r.track_id]
            u_out = _user_track_to_out(t, base_url=base_url)
            out.append(
                PlaybackHistoryItemOut(
                    track_id=t.id,
                    track_source="user",
                    title=t.title,
                    artist=t.artist,
                    duration_seconds=t.duration_seconds,
                    stream_url=u_out.stream_url,
                    cover_url=u_out.cover_url,
                    last_position_seconds=r.last_position_seconds,
                    last_played_at=r.last_played_at,
                )
            )
    return out


# ---------- Signed Stream & Cover Resolution ----------


def resolve_signed_media(
    db: Session,
    *,
    source: Literal["admin", "user"],
    track_id: uuid.UUID,
    token_user_id: uuid.UUID | None,
    kind: Literal["audio", "cover"],
) -> tuple[Path, str]:
    if source == "user":
        if token_user_id is None:
            raise Forbidden("Private track requires user authentication")
        track = db.scalar(
            select(UserMusicTrack).where(
                UserMusicTrack.id == track_id,
                UserMusicTrack.user_id == token_user_id,
            )
        )
        if track is None or not _has_existing_folder_file(
            track.storage_key, prefix="users/"
        ):
            raise NotFound("Track not found")
        key = track.storage_key if kind == "audio" else track.cover_image_key
        media_type = (
            AUDIO_CONTENT_TYPES.get(track.file_format, "application/octet-stream")
            if kind == "audio"
            else "image/jpeg"
        )
    else:
        track_a = db.get(MusicTrack, track_id)
        if (
            track_a is None
            or not track_a.is_active
            or track_a.publication_status != "published"
            or not _has_existing_folder_file(track_a.storage_key, prefix="curated/")
        ):
            raise NotFound("Track not found")
        key = track_a.storage_key if kind == "audio" else track_a.cover_image_key
        media_type = (
            AUDIO_CONTENT_TYPES.get(track_a.file_format, "audio/mpeg")
            if kind == "audio"
            else "image/jpeg"
        )

    resolved = music_storage.resolve_path(key)
    if resolved is None:
        raise NotFound("Media file not found")
    return resolved, media_type
