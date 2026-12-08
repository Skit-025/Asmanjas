import os
from functools import lru_cache

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",  # ignore unknown variables in .env
    )

    # ---------- App ----------
    app_name: str = "Asmanjas"
    environment: str = "development"

    # ---------- Database ----------
    database_url: str

    # ---------- Auth ----------
    jwt_secret_key: str
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 1440

    # ---------- CORS & Frontend ----------
    cors_origins: str = "http://localhost:5173"
    frontend_url: str = "http://localhost:5173"

    # ---------- Google OAuth ----------
    google_client_id: str = ""
    google_client_secret: str = ""
    google_redirect_uri: str = "http://localhost:8000/api/v1/auth/google/callback"

    # ---------- AI (Primary: Google Gemini, Secondary: OpenAI-compatible gateway) ----------
    google_api_key: str = ""
    google_model: str = "gemini-3.5-flash-lite"
    ai_api_key: str = ""
    ai_base_url: str = "https://openrouter.ai/api/v1"
    ai_model: str = ""
    ai_timeout_seconds: int = 60
    ai_max_input_chars: int = 5000
    ai_requests_per_minute: int = 10

    # ---------- Cloudinary (Book Covers) ----------
    cloudinary_cloud_name: str = ""
    cloudinary_api_key: str = ""
    cloudinary_api_secret: str = ""
    cloudinary_folder: str = "asmanjas/covers"

    # ---------- Studio Music & External OAuth ----------
    music_storage_dir: str = "storage/music"
    music_max_upload_mb: int = 25
    music_user_quota_mb: int = 500
    music_curated_unlock_password: str = "ASMANJAS OPEN THE REALMS OF MUSIC 025"
    spotify_client_id: str = ""
    spotify_client_secret: str = ""
    spotify_redirect_uri: str = "http://localhost:8000/api/v1/music/callback/spotify"

    # ---------- Hugging Face (Voice Cloning) ----------
    hf_token: str = ""

    # ---------- Translation & Speechify (Hindi Books / Audiobooks) ----------
    translate_key: str = ""
    spichyfy_key: str = ""
    speechify_key: str = ""

    @property
    def speechify_api_token(self) -> str:
        return (
            self.speechify_key.strip()
            or self.spichyfy_key.strip()
            or os.getenv("SPEECHiFY_KEY", "").strip()
        )

    # ---------- Validators ----------
    @field_validator("database_url")
    @classmethod
    def use_psycopg_driver(cls, value: str) -> str:
        """Hosting providers give 'postgres://' or 'postgresql://'.
        SQLAlchemy needs the driver name to use psycopg v3."""
        if value.startswith("postgres://"):
            value = value.replace("postgres://", "postgresql+psycopg://", 1)
        elif value.startswith("postgresql://"):
            value = value.replace("postgresql://", "postgresql+psycopg://", 1)
        return value

    @model_validator(mode="after")
    def check_production_safety(self):
        if self.environment == "production" and len(self.jwt_secret_key) < 32:
            raise ValueError("JWT_SECRET_KEY must be at least 32 characters in production")
        return self

    # ---------- Helpers ----------
    @property
    def cors_origins_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def is_production(self) -> bool:
        return self.environment == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()