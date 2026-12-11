import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, Header, Request, Response, status
from pydantic import BaseModel, ConfigDict
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.services import entitlement_service

router = APIRouter(prefix="/subscriptions", tags=["subscriptions"])


class PlanOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    code: str
    name: str
    price_cents: int
    ai_monthly_limit: int
    audiobook_monthly_limit: int
    max_books: int


class MySubscriptionOut(BaseModel):
    status: str
    plan: PlanOut
    current_period_end: datetime | None = None


class CheckoutRequest(BaseModel):
    plan_code: str
    provider: str = "stripe"


@router.get("/plans", response_model=list[PlanOut])
def list_plans(db: Session = Depends(get_db)) -> list[PlanOut]:
    plans = entitlement_service.ensure_default_plans(db)
    return [PlanOut.model_validate(p) for p in plans]


@router.get("/me", response_model=MySubscriptionOut)
def my_subscription(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MySubscriptionOut:
    sub, plan = entitlement_service.get_active_subscription(db, current_user.id)
    return MySubscriptionOut(
        status=sub.status if sub else "active",
        plan=PlanOut.model_validate(plan),
        current_period_end=sub.current_period_end if sub else None,
    )


@router.post("/checkout")
def checkout(
    payload: CheckoutRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    return entitlement_service.create_checkout(
        db, current_user.id, payload.plan_code, payload.provider
    )


@router.post("/cancel", status_code=status.HTTP_204_NO_CONTENT)
def cancel(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    entitlement_service.cancel_subscription(db, current_user.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/webhook")
async def webhook(
    request: Request,
    x_webhook_signature: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    raw_body = await request.body()
    return entitlement_service.verify_and_apply_webhook(
        db, raw_body, x_webhook_signature
    )
