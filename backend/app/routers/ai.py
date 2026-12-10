from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.ai import AiTextRequest, AiTextResponse
from app.services import entitlement_service
from app.services.ai_service import process_ai_text

router = APIRouter(prefix="/ai", tags=["ai"])


@router.post("/grammar", response_model=AiTextResponse)
async def fix_grammar(
    payload: AiTextRequest,
    current_user: User = Depends(get_current_user),
) -> AiTextResponse:
    return await process_ai_text(current_user, "grammar", payload)


@router.post("/improve", response_model=AiTextResponse)
async def improve_text(
    payload: AiTextRequest,
    current_user: User = Depends(get_current_user),
) -> AiTextResponse:
    return await process_ai_text(current_user, "improve", payload)


@router.post("/fix-transcript", response_model=AiTextResponse)
async def fix_transcript(
    payload: AiTextRequest,
    current_user: User = Depends(get_current_user),
) -> AiTextResponse:
    return await process_ai_text(current_user, "fix_transcript", payload)


@router.post("/hindi-translate", response_model=AiTextResponse)
async def hindi_translate(
    payload: AiTextRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> AiTextResponse:
    entitlement_service.require_pro_or_admin(db, current_user)
    return await process_ai_text(current_user, "hindi_translate", payload)


@router.post("/hindi-enhance", response_model=AiTextResponse)
async def hindi_enhance(
    payload: AiTextRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> AiTextResponse:
    entitlement_service.require_pro_or_admin(db, current_user)
    return await process_ai_text(current_user, "hindi_enhance", payload)
