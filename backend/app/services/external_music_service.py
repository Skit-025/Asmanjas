import base64
import urllib.parse
import uuid
from datetime import UTC, datetime, timedelta

import httpx
import jwt
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.encryption import _get_fernet
from app.core.errors import BadRequest, ExternalServiceError, ServiceUnavailable
from app.models.music import ExternalMusicConnection
from app.schemas.music import (
    ExternalPlaylistOut,
    ExternalProviderStatusOut,
    ExternalTrackOut,
)

SPOTIFY_AUTH_URL = "https://accounts.spotify.com/authorize"
SPOTIFY_TOKEN_URL = "https://accounts.spotify.com/api/token"
SPOTIFY_API_BASE = "https://api.spotify.com/v1"
SPOTIFY_SCOPES = (
    "user-read-private user-read-email "
    "playlist-read-private playlist-read-collaborative "
    "streaming user-read-playback-state user-modify-playback-state"
)


def _encrypt_token(plain: str) -> str:
    if not plain:
        return ""
    return _get_fernet().encrypt(plain.encode("utf-8")).decode("utf-8")


def _decrypt_token(cipher: str) -> str:
    if not cipher:
        return ""
    return _get_fernet().decrypt(cipher.encode("utf-8")).decode("utf-8")


def _encode_oauth_state(user_id: uuid.UUID, provider: str) -> str:
    payload = {
        "sub": str(user_id),
        "provider": provider,
        "exp": datetime.now(UTC) + timedelta(minutes=10),
    }
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def decode_oauth_state(state: str, expected_provider: str) -> uuid.UUID:
    try:
        payload = jwt.decode(
            state, settings.jwt_secret_key, algorithms=[settings.jwt_algorithm]
        )
        if payload.get("provider") != expected_provider:
            raise BadRequest("Invalid OAuth state provider")
        return uuid.UUID(str(payload["sub"]))
    except Exception as exc:
        raise BadRequest("Invalid or expired OAuth state") from exc


def list_provider_statuses(
    db: Session, user_id: uuid.UUID
) -> list[ExternalProviderStatusOut]:
    spotify_configured = bool(
        settings.spotify_client_id.strip() and settings.spotify_client_secret.strip()
    )
    spotify_conn = db.scalar(
        select(ExternalMusicConnection).where(
            ExternalMusicConnection.user_id == user_id,
            ExternalMusicConnection.provider == "spotify",
        )
    )
    spotify_connected = (
        spotify_conn is not None
        and spotify_conn.connection_status == "connected"
        and bool(spotify_conn.encrypted_access_token)
    )

    return [
        ExternalProviderStatusOut(
            provider="spotify",
            display_name="Spotify",
            configured=spotify_configured,
            supported=True,
            connection_status="connected" if spotify_connected else "disconnected",
            account_display_name=(
                spotify_conn.account_display_name if spotify_connected and spotify_conn else ""
            ),
            limitation_notice=(
                "Connect via official Spotify OAuth 2.0 to browse your permitted playlists. Full in-browser audio playback requires a Spotify Premium account and Web Playback SDK authorization."
                if spotify_configured
                else "Spotify OAuth credentials (SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET) are not configured on the server yet."
            ),
        ),
    ]


def build_authorize_url(provider: str, user_id: uuid.UUID) -> str:
    if provider != "spotify":
        raise BadRequest("Unsupported music provider")

    if not settings.spotify_client_id.strip() or not settings.spotify_client_secret.strip():
        raise ServiceUnavailable(
            "Spotify OAuth is not configured on the server (SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET required)."
        )

    params = {
        "client_id": settings.spotify_client_id.strip(),
        "response_type": "code",
        "redirect_uri": settings.spotify_redirect_uri.strip(),
        "scope": SPOTIFY_SCOPES,
        "state": _encode_oauth_state(user_id, "spotify"),
        "show_dialog": "true",
    }
    return f"{SPOTIFY_AUTH_URL}?{urllib.parse.urlencode(params)}"


async def handle_spotify_callback(
    db: Session, *, code: str, state: str
) -> ExternalMusicConnection:
    user_id = decode_oauth_state(state, "spotify")
    client_id = settings.spotify_client_id.strip()
    client_secret = settings.spotify_client_secret.strip()
    if not client_id or not client_secret:
        raise ServiceUnavailable("Spotify OAuth is not configured on the server.")

    basic = base64.b64encode(f"{client_id}:{client_secret}".encode("utf-8")).decode(
        "ascii"
    )
    async with httpx.AsyncClient(timeout=15) as client:
        token_resp = await client.post(
            SPOTIFY_TOKEN_URL,
            headers={
                "Authorization": f"Basic {basic}",
                "Content-Type": "application/x-www-form-urlencoded",
            },
            data={
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": settings.spotify_redirect_uri.strip(),
            },
        )
        if token_resp.status_code >= 400:
            raise ExternalServiceError("Spotify OAuth token exchange failed")
        token_data = token_resp.json()
        access_token = str(token_data.get("access_token", "")).strip()
        refresh_token = str(token_data.get("refresh_token", "")).strip()
        expires_in = int(token_data.get("expires_in", 3600))
        if not access_token:
            raise ExternalServiceError("Spotify did not return an access token")

        me_resp = await client.get(
            f"{SPOTIFY_API_BASE}/me",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        if me_resp.status_code == 403:
            raise ExternalServiceError(
                "Spotify rejected this account (403: user not registered in User Management). Add the exact email of the Spotify account you signed in with under Spotify Developer Dashboard -> User Management."
            )
        display_name = ""
        if me_resp.status_code == 200:
            me_json = me_resp.json()
            display_name = str(
                me_json.get("display_name") or me_json.get("id") or ""
            ).strip()

    conn = db.scalar(
        select(ExternalMusicConnection).where(
            ExternalMusicConnection.user_id == user_id,
            ExternalMusicConnection.provider == "spotify",
        )
    )
    expiry = datetime.now(UTC) + timedelta(seconds=max(60, expires_in - 30))
    if conn is None:
        conn = ExternalMusicConnection(
            user_id=user_id,
            provider="spotify",
            encrypted_access_token=_encrypt_token(access_token),
            encrypted_refresh_token=_encrypt_token(refresh_token),
            token_expiry=expiry,
            account_display_name=display_name,
            connection_status="connected",
        )
        db.add(conn)
    else:
        conn.encrypted_access_token = _encrypt_token(access_token)
        if refresh_token:
            conn.encrypted_refresh_token = _encrypt_token(refresh_token)
        conn.token_expiry = expiry
        conn.account_display_name = display_name
        conn.connection_status = "connected"
    db.commit()
    db.refresh(conn)
    return conn


async def _get_valid_spotify_token(
    db: Session, conn: ExternalMusicConnection
) -> str:
    access_token = _decrypt_token(conn.encrypted_access_token)
    if (
        conn.token_expiry is not None
        and conn.token_expiry > datetime.now(UTC)
        and access_token
    ):
        return access_token

    refresh_token = _decrypt_token(conn.encrypted_refresh_token)
    if not refresh_token:
        conn.connection_status = "disconnected"
        db.commit()
        raise BadRequest("Spotify session expired. Please reconnect your account.")

    client_id = settings.spotify_client_id.strip()
    client_secret = settings.spotify_client_secret.strip()
    basic = base64.b64encode(f"{client_id}:{client_secret}".encode("utf-8")).decode(
        "ascii"
    )
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.post(
            SPOTIFY_TOKEN_URL,
            headers={
                "Authorization": f"Basic {basic}",
                "Content-Type": "application/x-www-form-urlencoded",
            },
            data={
                "grant_type": "refresh_token",
                "refresh_token": refresh_token,
            },
        )
    if resp.status_code >= 400:
        conn.connection_status = "disconnected"
        db.commit()
        raise ExternalServiceError("Could not refresh Spotify session")

    data = resp.json()
    new_access = str(data.get("access_token", "")).strip()
    expires_in = int(data.get("expires_in", 3600))
    conn.encrypted_access_token = _encrypt_token(new_access)
    conn.token_expiry = datetime.now(UTC) + timedelta(seconds=max(60, expires_in - 30))
    db.commit()
    return new_access


async def list_spotify_playlists(
    db: Session, user_id: uuid.UUID
) -> list[ExternalPlaylistOut]:
    conn = db.scalar(
        select(ExternalMusicConnection).where(
            ExternalMusicConnection.user_id == user_id,
            ExternalMusicConnection.provider == "spotify",
            ExternalMusicConnection.connection_status == "connected",
        )
    )
    if conn is None:
        raise BadRequest("Spotify account is not connected.")

    token = await _get_valid_spotify_token(db, conn)
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.get(
            f"{SPOTIFY_API_BASE}/me/playlists?limit=25",
            headers={"Authorization": f"Bearer {token}"},
        )
    if resp.status_code >= 400:
        detail = ""
        try:
            err_json = resp.json()
            if isinstance(err_json, dict):
                err_obj = err_json.get("error")
                if isinstance(err_obj, dict):
                    detail = str(err_obj.get("message", "")).strip()
                elif err_obj:
                    detail = str(err_obj).strip()
        except Exception:
            detail = ""
        if not detail:
            detail = resp.text.strip()[:200]
        if resp.status_code == 403:
            raise ExternalServiceError(
                f"Spotify access denied (403): {detail or 'User not registered'}. "
                "If your Spotify app is in Development Mode, add this Spotify account's email under User Management in the Spotify Developer Dashboard."
            )
        raise ExternalServiceError(
            f"Could not fetch Spotify playlists ({resp.status_code}): {detail or 'Unknown error'}"
        )
    items = resp.json().get("items", [])
    results: list[ExternalPlaylistOut] = []
    for pl in items:
        if not isinstance(pl, dict):
            continue
        imgs = pl.get("images") or []
        img_url = str(imgs[0].get("url", "")) if imgs and isinstance(imgs[0], dict) else ""
        tracks_obj = pl.get("items") or pl.get("tracks") or {}
        ext_urls = pl.get("external_urls") or {}
        results.append(
            ExternalPlaylistOut(
                id=str(pl.get("id", "")),
                name=str(pl.get("name", "Untitled Playlist")),
                track_count=int(tracks_obj.get("total", 0))
                if isinstance(tracks_obj, dict)
                else 0,
                image_url=img_url,
                external_url=str(ext_urls.get("spotify", ""))
                if isinstance(ext_urls, dict)
                else "",
            )
        )
    return results


async def get_spotify_access_token(db: Session, user_id: uuid.UUID) -> str:
    conn = db.scalar(
        select(ExternalMusicConnection).where(
            ExternalMusicConnection.user_id == user_id,
            ExternalMusicConnection.provider == "spotify",
            ExternalMusicConnection.connection_status == "connected",
        )
    )
    if conn is None:
        raise BadRequest("Spotify account is not connected.")
    return await _get_valid_spotify_token(db, conn)


async def list_spotify_playlist_tracks(
    db: Session, user_id: uuid.UUID, playlist_id: str
) -> list[ExternalTrackOut]:
    token = await get_spotify_access_token(db, user_id)
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.get(
            f"{SPOTIFY_API_BASE}/playlists/{urllib.parse.quote(playlist_id)}/items?limit=50",
            headers={"Authorization": f"Bearer {token}"},
        )
    if resp.status_code >= 400:
        detail = ""
        try:
            err_json = resp.json()
            if isinstance(err_json, dict) and isinstance(err_json.get("error"), dict):
                detail = str(err_json["error"].get("message", "")).strip()
        except Exception:
            detail = ""
        if resp.status_code == 403:
            raise ExternalServiceError(
                "You can only play songs from playlists you created or collaborate on. Please choose one of your own playlists."
            )
        raise ExternalServiceError(
            f"Could not fetch Spotify playlist tracks ({resp.status_code}): {detail or 'Unknown error'}"
        )

    items = resp.json().get("items", [])
    tracks: list[ExternalTrackOut] = []
    for item in items:
        if not isinstance(item, dict):
            continue
        tr = item.get("item") or item.get("track")
        if not isinstance(tr, dict):
            continue
        track_id = str(tr.get("id") or "").strip()
        if not track_id:
            continue
        artists_raw = tr.get("artists") or []
        artist_names = [
            str(a.get("name", "")).strip()
            for a in artists_raw
            if isinstance(a, dict) and a.get("name")
        ]
        album_obj = tr.get("album") or {}
        album_name = str(album_obj.get("name", "")) if isinstance(album_obj, dict) else ""
        imgs = album_obj.get("images") or [] if isinstance(album_obj, dict) else []
        cover_url = str(imgs[0].get("url", "")) if imgs and isinstance(imgs[0], dict) else ""
        ext_urls = tr.get("external_urls") or {}
        external_url = str(ext_urls.get("spotify", "")) if isinstance(ext_urls, dict) else ""
        tracks.append(
            ExternalTrackOut(
                id=track_id,
                uri=str(tr.get("uri") or f"spotify:track:{track_id}"),
                title=str(tr.get("name") or "Untitled Track"),
                artist=", ".join(artist_names) or "Unknown Artist",
                album=album_name,
                duration_seconds=max(0, int(round(int(tr.get("duration_ms") or 0) / 1000))),
                cover_url=cover_url,
                preview_url=str(tr.get("preview_url") or ""),
                external_url=external_url,
            )
        )
    return tracks


def disconnect_provider(db: Session, user_id: uuid.UUID, provider: str) -> None:
    if provider != "spotify":
        raise BadRequest("Unsupported music provider")
    conn = db.scalar(
        select(ExternalMusicConnection).where(
            ExternalMusicConnection.user_id == user_id,
            ExternalMusicConnection.provider == provider,
        )
    )
    if conn is not None:
        conn.encrypted_access_token = ""
        conn.encrypted_refresh_token = ""
        conn.token_expiry = None
        conn.account_display_name = ""
        conn.connection_status = "disconnected"
        db.commit()
