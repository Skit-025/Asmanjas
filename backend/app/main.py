import asyncio
import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import APIRouter, Depends, FastAPI, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import error_payload, register_error_handlers
from app.db.session import get_db
from app.routers import (
    ai,
    audiobooks,
    auth,
    books,
    chapters,
    community,
    dashboard,
    diary,
    exports,
    library,
    music,
    publishing,
    reading,
    recommendations,
    reviews,
    subscriptions,
    users,
)

API_V1_PREFIX = "/api/v1"


def register_routers(app: FastAPI) -> None:
    api_v1 = APIRouter(prefix=API_V1_PREFIX)
    api_v1.include_router(auth.router)
    api_v1.include_router(users.router)
    api_v1.include_router(books.router)
    api_v1.include_router(chapters.router)
    api_v1.include_router(diary.router)
    api_v1.include_router(publishing.router)
    api_v1.include_router(library.router)
    api_v1.include_router(reading.router)
    api_v1.include_router(reviews.router)
    api_v1.include_router(community.router)
    api_v1.include_router(music.router)
    api_v1.include_router(recommendations.router)
    api_v1.include_router(exports.router)
    api_v1.include_router(subscriptions.router)
    api_v1.include_router(audiobooks.router)
    api_v1.include_router(ai.router)
    api_v1.include_router(dashboard.router)
    app.include_router(api_v1)


@asynccontextmanager
async def _lifespan(_app: FastAPI):
    if not os.getenv("PYTEST_CURRENT_TEST"):
        from app.core.tts_provider import _get_pocket_tts, _get_reverb_tts
        from app.services.audiobook_service import pregenerate_missing_public_audiobooks
        from app.services.translation_service import resume_interrupted_translation_jobs

        async def _warmup():
            try:
                resume_interrupted_translation_jobs()
                await asyncio.to_thread(_get_pocket_tts)
                await pregenerate_missing_public_audiobooks()
                await asyncio.to_thread(_get_reverb_tts)
            except Exception:
                import traceback

                traceback.print_exc()

        asyncio.create_task(_warmup())
    yield


def create_app() -> FastAPI:
    app = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        lifespan=_lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    register_error_handlers(app)
    register_routers(app)

    static_dir = Path(__file__).resolve().parents[1] / "static"
    (static_dir / "covers").mkdir(parents=True, exist_ok=True)
    app.mount("/static", StaticFiles(directory=str(static_dir)), name="static")

    @app.get("/health", tags=["health"])
    def health_check(db: Session = Depends(get_db)):
        try:
            db.execute(text("SELECT 1"))
        except Exception:
            return JSONResponse(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                content=error_payload("db_unavailable", "Database connection failed"),
            )
        return {"status": "ok", "db": "ok"}

    return app


app = create_app()
