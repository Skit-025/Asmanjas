import hashlib
import hmac
import json
import os
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import Forbidden, NotFound, Unauthorized
from app.models.platform import Payment, Subscription, SubscriptionPlan


def ensure_default_plans(db: Session) -> list[SubscriptionPlan]:
    existing = list(
        db.scalars(
            select(SubscriptionPlan)
            .where(SubscriptionPlan.is_active.is_(True))
            .order_by(SubscriptionPlan.price_cents.asc())
        ).all()
    )
    existing_codes = {p.code for p in existing}

    default_specs = [
        SubscriptionPlan(
            code="free",
            name="Free",
            price_cents=0,
            ai_monthly_limit=50,
            audiobook_monthly_limit=1,
            max_books=10,
        ),
        SubscriptionPlan(
            code="pro",
            name="Creator Pro",
            price_cents=900,
            ai_monthly_limit=1000,
            audiobook_monthly_limit=20,
            max_books=200,
        ),
        SubscriptionPlan(
            code="studio",
            name="Studio Plus",
            price_cents=2400,
            ai_monthly_limit=5000,
            audiobook_monthly_limit=100,
            max_books=1000,
        ),
    ]

    missing = [p for p in default_specs if p.code not in existing_codes]
    if missing:
        db.add_all(missing)
        db.commit()
        return list(
            db.scalars(
                select(SubscriptionPlan)
                .where(SubscriptionPlan.is_active.is_(True))
                .order_by(SubscriptionPlan.price_cents.asc())
            ).all()
        )
    return existing


def get_active_subscription(
    db: Session, user_id: uuid.UUID
) -> tuple[Subscription | None, SubscriptionPlan]:
    plans = ensure_default_plans(db)
    free_plan = next((p for p in plans if p.code == "free"), plans[0])
    sub = db.scalar(
        select(Subscription)
        .where(Subscription.user_id == user_id, Subscription.status == "active")
        .order_by(Subscription.created_at.desc())
        .limit(1)
    )
    if sub is None:
        return None, free_plan
    plan = db.get(SubscriptionPlan, sub.plan_id) or free_plan
    return sub, plan


def is_pro_or_admin(db: Session, user: object) -> bool:
    if getattr(user, "role", None) == "admin":
        return True
    _, plan = get_active_subscription(db, getattr(user, "id"))
    return plan.code in ("pro", "studio") or int(plan.price_cents or 0) >= 900


def require_pro_or_admin(db: Session, user: object) -> None:
    if not is_pro_or_admin(db, user):
        raise Forbidden(
            "Translation and Hindi audiobook publishing require Asmanjas Pro (or higher) or Admin access."
        )


def require_audiobook_entitlement(db: Session, user_id: uuid.UUID) -> SubscriptionPlan:
    _, plan = get_active_subscription(db, user_id)
    if plan.audiobook_monthly_limit <= 0:
        raise Forbidden("Upgrade your subscription to generate audiobooks")
    return plan


def create_checkout(
    db: Session, user_id: uuid.UUID, plan_code: str, provider: str = "stripe"
) -> dict[str, str]:
    ensure_default_plans(db)
    plan = db.scalar(
        select(SubscriptionPlan).where(
            SubscriptionPlan.code == plan_code,
            SubscriptionPlan.is_active.is_(True),
        )
    )
    if plan is None:
        raise NotFound("Subscription plan not found")

    sub = Subscription(
        user_id=user_id,
        plan_id=plan.id,
        status="pending" if plan.price_cents > 0 else "active",
        provider=provider,
        external_id=f"chk_{uuid.uuid4().hex[:16]}",
        current_period_end=datetime.now(UTC) + timedelta(days=30),
    )
    db.add(sub)
    db.commit()
    db.refresh(sub)
    return {
        "subscription_id": str(sub.id),
        "external_id": sub.external_id,
        "status": sub.status,
        "provider": provider,
    }


def verify_and_apply_webhook(
    db: Session, raw_body: bytes, signature: str | None
) -> dict[str, str]:
    secret = os.getenv("PAYMENT_WEBHOOK_SECRET", "").strip()
    if not secret:
        raise Unauthorized("Payment webhook secret is not configured")
    if not signature:
        raise Unauthorized("Missing webhook signature")

    expected = hmac.new(
        secret.encode("utf-8"), raw_body, hashlib.sha256
    ).hexdigest()
    if not hmac.compare_digest(expected, signature.strip()):
        raise Unauthorized("Invalid webhook signature")

    event = json.loads(raw_body.decode("utf-8"))
    ext_id = str(event.get("external_id", ""))
    sub = db.scalar(
        select(Subscription).where(Subscription.external_id == ext_id)
    )
    if sub is None:
        raise NotFound("Subscription not found")

    sub.status = "active"
    sub.current_period_end = datetime.now(UTC) + timedelta(days=30)
    db.add(
        Payment(
            user_id=sub.user_id,
            subscription_id=sub.id,
            amount_cents=int(event.get("amount_cents", 0)),
            currency=str(event.get("currency", "USD")),
            status="succeeded",
            provider=sub.provider,
            external_payment_id=str(event.get("payment_id", ext_id)),
        )
    )
    db.commit()
    return {"status": "processed"}


def cancel_subscription(db: Session, user_id: uuid.UUID) -> None:
    sub = db.scalar(
        select(Subscription).where(
            Subscription.user_id == user_id,
            Subscription.status == "active",
        )
    )
    if sub is not None:
        sub.status = "cancelled"
        db.commit()
