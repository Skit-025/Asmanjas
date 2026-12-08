import hashlib
import hmac
import io
import os
import re
import time
import uuid
import wave
from abc import ABC, abstractmethod
from pathlib import Path

from app.core.config import settings
from app.core.errors import BadRequest, Unauthorized

ALLOWED_AUDIO_FORMATS: dict[str, tuple[str, ...]] = {
    "mp3": ("audio/mpeg", "audio/mp3"),
    "wav": ("audio/wav", "audio/x-wav", "audio/wave"),
    "m4a": ("audio/mp4", "audio/x-m4a", "audio/aac", "audio/m4a"),
    "aac": ("audio/aac", "audio/mp4"),
    "ogg": ("audio/ogg", "application/ogg"),
    "flac": ("audio/flac", "audio/x-flac"),
}

AUDIO_CONTENT_TYPES: dict[str, str] = {
    "mp3": "audio/mpeg",
    "wav": "audio/wav",
    "m4a": "audio/mp4",
    "aac": "audio/aac",
    "ogg": "audio/ogg",
    "flac": "audio/flac",
}


def sanitize_filename(name: str) -> str:
    base = Path(name or "track").stem
    cleaned = re.sub(r"[^a-zA-Z0-9._-]+", "-", base).strip("-")
    return cleaned[:60] or "track"


def detect_audio_format(data: bytes, filename: str) -> tuple[str, int]:
    """Validate actual audio magic bytes and extract best-effort duration in seconds.

    Never trusts client-supplied MIME types.
    """
    ext = Path(filename or "").suffix.lower().lstrip(".")
    if ext not in ALLOWED_AUDIO_FORMATS:
        raise BadRequest(
            "Unsupported audio extension. Allowed formats: MP3, WAV, M4A/AAC, OGG, FLAC."
        )
    if len(data) < 16:
        raise BadRequest("Uploaded audio file is empty or corrupted.")

    detected: str | None = None
    if data[0] == 0xFF and (data[1] & 0xF6) == 0xF0:
        detected = "aac"
    elif data[:3] == b"ID3" or (data[0] == 0xFF and (data[1] & 0xE0) == 0xE0):
        detected = "mp3"
    elif data[:4] == b"RIFF" and data[8:12] == b"WAVE":
        detected = "wav"
    elif data[:4] == b"OggS":
        detected = "ogg"
    elif data[:4] == b"fLaC":
        detected = "flac"
    elif len(data) >= 12 and data[4:8] == b"ftyp":
        detected = "m4a"

    if detected is None:
        raise BadRequest(
            "File content does not match a valid MP3, WAV, M4A/AAC, OGG, or FLAC audio stream."
        )

    # Allow m4a/aac interchangeability
    if ext != detected and not ({ext, detected} <= {"m4a", "aac"}):
        raise BadRequest(
            f"File extension '.{ext}' does not match actual audio format ({detected.upper()})."
        )

    duration_seconds = _estimate_duration_seconds(data, detected)
    return ext, max(1, duration_seconds)


def _estimate_duration_seconds(data: bytes, fmt: str) -> int:
    if fmt == "wav":
        try:
            with wave.open(io.BytesIO(data), "rb") as wf:
                frames = wf.getnframes()
                rate = wf.getframerate()
                if rate > 0:
                    return max(1, round(frames / rate))
        except Exception as exc:
            raise BadRequest("Corrupted WAV file header.") from exc

    # Try pydub if ffmpeg/ffprobe is available
    try:
        from pydub import AudioSegment  # type: ignore

        seg = AudioSegment.from_file(io.BytesIO(data), format=fmt)
        if len(seg) > 0:
            return max(1, round(len(seg) / 1000))
    except Exception:
        pass

    # Fallback: approximate from typical bitrate (~160 kbps = 20 KB/s)
    return max(1, round(len(data) / 20_000))


class ObjectStorageBackend(ABC):
    """Abstract storage interface so providers (local / S3 / R2 / GCS) can be swapped."""

    @abstractmethod
    def put_bytes(self, key: str, data: bytes) -> str:
        raise NotImplementedError

    @abstractmethod
    def resolve_path(self, key: str) -> Path | None:
        raise NotImplementedError

    @abstractmethod
    def delete(self, key: str) -> None:
        raise NotImplementedError


class LocalObjectStorageBackend(ObjectStorageBackend):
    def __init__(self, root_dir: Path) -> None:
        self.root_dir = root_dir.resolve()
        self.root_dir.mkdir(parents=True, exist_ok=True)

    def _safe_path(self, key: str) -> Path:
        clean_key = key.lstrip("/\\").replace("..", "")
        target = (self.root_dir / clean_key).resolve()
        if not str(target).startswith(str(self.root_dir)):
            raise BadRequest("Invalid storage key")
        return target

    def put_bytes(self, key: str, data: bytes) -> str:
        target = self._safe_path(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        return key

    def resolve_path(self, key: str) -> Path | None:
        if not key:
            return None
        target = self._safe_path(key)
        return target if target.is_file() else None

    def delete(self, key: str) -> None:
        if not key:
            return
        try:
            target = self._safe_path(key)
            if target.is_file():
                os.remove(target)
        except OSError:
            pass


_BACKEND_ROOT = Path(__file__).resolve().parents[2] / settings.music_storage_dir
music_storage: ObjectStorageBackend = LocalObjectStorageBackend(_BACKEND_ROOT)


def generate_stream_token(
    *, source: str, track_id: uuid.UUID, user_id: uuid.UUID | None, ttl_seconds: int = 2592000
) -> str:
    exp = int(time.time()) + ttl_seconds
    uid = str(user_id) if user_id else "public"
    payload = f"{source}:{track_id}:{uid}:{exp}"
    sig = hmac.new(
        settings.jwt_secret_key.encode("utf-8"),
        payload.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return f"{exp}.{uid}.{sig}"


def verify_stream_token(
    *, token: str, source: str, track_id: uuid.UUID
) -> uuid.UUID | None:
    parts = token.split(".", 2)
    if len(parts) != 3:
        raise Unauthorized("Invalid stream token")
    exp_str, uid, sig = parts
    try:
        exp = int(exp_str)
    except ValueError as exc:
        raise Unauthorized("Invalid stream token") from exc
    if exp < int(time.time()):
        raise Unauthorized("Stream token expired")

    payload = f"{source}:{track_id}:{uid}:{exp}"
    expected = hmac.new(
        settings.jwt_secret_key.encode("utf-8"),
        payload.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(sig, expected):
        raise Unauthorized("Invalid stream token")

    if uid == "public":
        return None
    try:
        return uuid.UUID(uid)
    except ValueError as exc:
        raise Unauthorized("Invalid stream token") from exc
