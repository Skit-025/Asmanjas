import base64
import hashlib
import json
from typing import Any

from cryptography.fernet import Fernet, InvalidToken

from app.core.config import settings


def _get_fernet() -> Fernet:
    """Derive a deterministic Fernet key from jwt_secret_key (or explicit key)."""
    raw_secret = settings.jwt_secret_key.encode("utf-8")
    digest = hashlib.sha256(b"asmanjas-diary-v1:" + raw_secret).digest()
    key = base64.urlsafe_b64encode(digest)
    return Fernet(key)


def encrypt_json(payload: dict[str, Any]) -> str:
    serialized = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    return _get_fernet().encrypt(serialized).decode("utf-8")


def decrypt_json(token: str) -> dict[str, Any]:
    try:
        raw = _get_fernet().decrypt(token.encode("utf-8"))
        data = json.loads(raw.decode("utf-8"))
        return data if isinstance(data, dict) else {"type": "doc", "content": []}
    except (InvalidToken, ValueError):
        return {"type": "doc", "content": []}
