"""Billing-cycle evaluator: Grace Period, downgrades, and Soft Lock (task 2.4).

The evaluator is a reusable service so the same code can be called by a
scheduled worker (daily cron) and by the Part B "testing accelerator" that
simulates time. It is deliberately time-injected (``now``) and never commits:
the caller owns the transaction and the clock.

State transitions (PRD Bagian 17 / BR-10/BR-11):

``active`` (paid) -- renewal fails --> ``past_due`` with
``grace_period_ends_at = now + 7 days``; entitlements stay unchanged.

``past_due`` -- grace expired --> ``free``; ``soft_locked`` is recomputed from
actual usage (downgrade never deletes data).

``active`` -- ``current_period_end`` reached --> apply
``pending_downgrade_plan_id`` (downgrade or cancellation) and recompute
``soft_locked`` for the new plan.

Rows are locked with ``FOR UPDATE SKIP LOCKED`` so two workers cannot apply the
same transition twice. Scheduled callers must use the cross-tenant
``bypass_rls_session()`` because a job has no single company context.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Literal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.entitlements import EntitlementService
from app.core.errors import ConflictError, NotFoundError, ValidationFailedError
from app.db.models import Subscription, SubscriptionPlan
from app.modules.subscriptions.notifications import (
    CoreNotificationDispatcher,
    NotificationDispatcher,
)
from app.modules.subscriptions.service import BILLING_PERIOD_DAYS, FREE_PLAN_CODE

#: BR-11: a failed paid renewal keeps its entitlements for exactly 7 days.
GRACE_PERIOD_DAYS = 7

DowngradeReason = Literal["grace_period_expired", "scheduled_downgrade"]

PLAN_HAS_NO_RENEWAL = "PLAN_HAS_NO_RENEWAL"
SUBSCRIPTION_NOT_ACTIVE = "SUBSCRIPTION_NOT_ACTIVE"


@dataclass(frozen=True, slots=True)
class PlanChange:
    """One applied downgrade; useful for worker logs and tests."""

    subscription_id: uuid.UUID
    company_id: uuid.UUID
    from_plan_code: str
    to_plan_code: str
    reason: DowngradeReason


@dataclass(frozen=True, slots=True)
class BillingCycleReport:
    """Outcome of one evaluator run."""

    evaluated_at: datetime
    changes: list[PlanChange] = field(default_factory=list)
    soft_locked_subscription_ids: list[uuid.UUID] = field(default_factory=list)

    @property
    def changed(self) -> bool:
        return bool(self.changes)

    @property
    def downgraded_count(self) -> int:
        return len(self.changes)


async def _locked_subscription(
    session: AsyncSession, *, company_id: uuid.UUID
) -> Subscription:
    subscription = await session.scalar(
        select(Subscription)
        .where(Subscription.company_id == company_id)
        .order_by(Subscription.created_at.desc())
        .limit(1)
        .with_for_update()
    )
    if subscription is None:
        raise NotFoundError(
            "Langganan perusahaan tidak ditemukan.",
            code="SUBSCRIPTION_NOT_FOUND",
        )
    return subscription


async def _plan_code(session: AsyncSession, plan_id: uuid.UUID) -> str:
    code = await session.scalar(
        select(SubscriptionPlan.code).where(SubscriptionPlan.id == plan_id)
    )
    return code or "unknown"


async def begin_past_due(
    session: AsyncSession,
    *,
    company_id: uuid.UUID,
    dispatcher: NotificationDispatcher | None = None,
    now: datetime | None = None,
) -> Subscription:
    """Move a paid subscription to ``past_due`` and start the 7-day window.

    Used when an automatic renewal payment fails. Calling it again while the
    subscription is already ``past_due`` is idempotent (the deadline is kept).
    """
    timestamp = now or datetime.now(UTC)
    notifier = dispatcher or CoreNotificationDispatcher(session)
    subscription = await _locked_subscription(session, company_id=company_id)

    plan = await session.get(SubscriptionPlan, subscription.plan_id)
    if plan is None:
        raise ConflictError(
            "Paket langganan aktif tidak ditemukan.",
            code="SUBSCRIPTION_PLAN_NOT_CONFIGURED",
        )
    if plan.price_monthly <= 0:
        raise ValidationFailedError(
            "Paket Free tidak memiliki perpanjangan berbayar.",
            code=PLAN_HAS_NO_RENEWAL,
            details={"plan_code": plan.code},
        )
    if subscription.status == "past_due":
        return subscription
    if subscription.status != "active":
        raise ConflictError(
            "Langganan tidak berada pada status aktif.",
            code=SUBSCRIPTION_NOT_ACTIVE,
            details={"status": subscription.status},
        )

    grace_ends = timestamp + timedelta(days=GRACE_PERIOD_DAYS)
    subscription.status = "past_due"
    subscription.grace_period_ends_at = grace_ends
    subscription.updated_at = timestamp
    await session.flush()

    await notifier.subscription_past_due(
        company_id=company_id,
        subscription_id=subscription.id,
        grace_period_ends_at=grace_ends.isoformat(),
    )
    return subscription


async def _apply_plan(
    session: AsyncSession,
    *,
    subscription: Subscription,
    plan: SubscriptionPlan,
    now: datetime,
) -> None:
    """Activate ``plan`` and start a fresh period when the tier is paid."""
    subscription.plan_id = plan.id
    subscription.status = "active"
    subscription.pending_downgrade_plan_id = None
    subscription.grace_period_ends_at = None
    subscription.current_period_start = now
    subscription.current_period_end = (
        now + timedelta(days=BILLING_PERIOD_DAYS)
        if plan.price_monthly > 0
        else None
    )
    subscription.updated_at = now
    await session.flush()


async def _due_for_grace_expiry(
    session: AsyncSession, *, now: datetime
) -> list[Subscription]:
    rows = await session.scalars(
        select(Subscription)
        .where(
            Subscription.status == "past_due",
            Subscription.grace_period_ends_at.is_not(None),
            Subscription.grace_period_ends_at <= now,
        )
        .order_by(Subscription.created_at)
        .with_for_update(skip_locked=True)
    )
    return list(rows)


async def _due_for_downgrade(
    session: AsyncSession, *, now: datetime
) -> list[Subscription]:
    rows = await session.scalars(
        select(Subscription)
        .where(
            Subscription.status == "active",
            Subscription.pending_downgrade_plan_id.is_not(None),
            Subscription.current_period_end.is_not(None),
            Subscription.current_period_end <= now,
        )
        .order_by(Subscription.created_at)
        .with_for_update(skip_locked=True)
    )
    return list(rows)


async def run_billing_cycle(
    session: AsyncSession,
    *,
    dispatcher: NotificationDispatcher | None = None,
    now: datetime | None = None,
) -> BillingCycleReport:
    """Apply every due billing transition for all tenants.

    ``now`` is injectable so tests (and the Part B testing accelerator) can move
    the clock without waiting seven days.
    """
    timestamp = now or datetime.now(UTC)
    notifier = dispatcher or CoreNotificationDispatcher(session)
    report = BillingCycleReport(evaluated_at=timestamp)

    free_plan = await session.scalar(
        select(SubscriptionPlan).where(SubscriptionPlan.code == FREE_PLAN_CODE)
    )
    if free_plan is None:
        raise ConflictError(
            "Paket Free tidak ditemukan.",
            code="SUBSCRIPTION_PLAN_NOT_CONFIGURED",
        )

    # Grace expiry wins over a same-day scheduled downgrade: the company already
    # failed to renew, so it lands on Free (BR-11).
    for subscription in await _due_for_grace_expiry(session, now=timestamp):
        previous_code = await _plan_code(session, subscription.plan_id)
        await _apply_plan(
            session,
            subscription=subscription,
            plan=free_plan,
            now=timestamp,
        )
        soft_locked = await EntitlementService(session).evaluate_soft_lock(
            subscription.company_id, now=timestamp
        )
        report.changes.append(
            PlanChange(
                subscription_id=subscription.id,
                company_id=subscription.company_id,
                from_plan_code=previous_code,
                to_plan_code=free_plan.code,
                reason="grace_period_expired",
            )
        )
        if soft_locked:
            report.soft_locked_subscription_ids.append(subscription.id)
        await notifier.subscription_downgraded(
            company_id=subscription.company_id,
            subscription_id=subscription.id,
            plan_code=free_plan.code,
        )

    for subscription in await _due_for_downgrade(session, now=timestamp):
        target = await session.get(
            SubscriptionPlan, subscription.pending_downgrade_plan_id
        )
        if target is None:
            # The plan row disappeared; leave the schedule for an operator
            # instead of silently charging ahead with an unknown tier.
            continue
        previous_code = await _plan_code(session, subscription.plan_id)
        await _apply_plan(
            session,
            subscription=subscription,
            plan=target,
            now=timestamp,
        )
        soft_locked = await EntitlementService(session).evaluate_soft_lock(
            subscription.company_id, now=timestamp
        )
        report.changes.append(
            PlanChange(
                subscription_id=subscription.id,
                company_id=subscription.company_id,
                from_plan_code=previous_code,
                to_plan_code=target.code,
                reason="scheduled_downgrade",
            )
        )
        if soft_locked:
            report.soft_locked_subscription_ids.append(subscription.id)
        await notifier.subscription_downgraded(
            company_id=subscription.company_id,
            subscription_id=subscription.id,
            plan_code=target.code,
        )

    return report


__all__ = [
    "BillingCycleReport",
    "GRACE_PERIOD_DAYS",
    "PLAN_HAS_NO_RENEWAL",
    "SUBSCRIPTION_NOT_ACTIVE",
    "DowngradeReason",
    "PlanChange",
    "begin_past_due",
    "run_billing_cycle",
]
