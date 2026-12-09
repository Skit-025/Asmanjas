from pathlib import Path


class LocalStorageBackend:
    """Local filesystem object storage backend for generated audio assets."""

    def __init__(self, root_dir: Path) -> None:
        self.root_dir = root_dir.resolve()
        self.root_dir.mkdir(parents=True, exist_ok=True)

    def _resolve(self, key: str) -> Path:
        clean = key.lstrip("/\\").replace("..", "")
        target = (self.root_dir / clean).resolve()
        if not str(target).startswith(str(self.root_dir)):
            raise ValueError("Invalid storage key")
        return target

    def put_bytes(self, key: str, data: bytes, _content_type: str = "") -> str:
        target = self._resolve(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        return key

    def get_bytes(self, key: str) -> bytes:
        target = self._resolve(key)
        if not target.is_file():
            raise FileNotFoundError(key)
        return target.read_bytes()


_STORAGE_ROOT = Path(__file__).resolve().parents[2] / "storage"
_backend = LocalStorageBackend(_STORAGE_ROOT)


def get_storage_backend() -> LocalStorageBackend:
    return _backend
