"""Backward-compatible quota helpers built on the central entitlement guard.

Module 02 introduced seat/office checks before module 04 existed. The policy now
lives in :mod:`app.core.entitlements` (data-driven plan flags, Soft Lock, asset
quotas); these wrappers keep the module 02 call sites and their error payloads
stable while delegating every decision to that single source of truth.

A company's user quota is the number of **active users plus pending
invitations**. Creating an invitation and re-activating a member both consume a
seat; accepting an invitation only moves a pending row to an active user (the
total is unchanged). Quota-consuming operations lock the active subscription
row so concurrent requests for the same company are serialized.
"""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.entitlements import (
    ACTIVE_SUBSCRIPTION_STATUSES,
    EntitlementService,
    count_active_users,
    count_offices,
    count_pending_invitations,
)
from app.db.models import Subscription, SubscriptionPlan

USER_QUOTA_EXCEEDED = "USER_QUOTA_EXCEEDED"
OFFICE_QUOTA_EXCEEDED = "OFFICE_QUOTA_EXCEEDED"
SOFT_LOCKED = "SUBSCRIPTION_SOFT_LOCKED"


async def active_plan(
    session: AsyncSession, company_id: UUID
) -> SubscriptionPlan | None:
    """Lock the active subscription row and return its plan."""
    subscription = await session.scalar(
        select(Subscription)
        .where(
            Subscription.company_id == company_id,
            Subscription.status.in_(ACTIVE_SUBSCRIPTION_STATUSES),
        )
        .order_by(Subscription.created_at.desc())
        .limit(1)
        .with_for_update()
    )
    if subscription is None:
        return None
    return await session.get(SubscriptionPlan, subscription.plan_id)


async def usage(
    session: AsyncSession, *, company_id: UUID, now: datetime
) -> tuple[int, int]:
    """Return ``(active_users, pending_invitations)`` for ``company_id``."""
    return (
        await count_active_users(session, company_id),
        await count_pending_invitations(session, company_id=company_id, now=now),
    )


async def enforce_user_quota(
    session: AsyncSession,
    *,
    company_id: UUID,
    now: datetime,
    adding_seat: bool,
) -> None:
    """Reject when the company has no free user seat left.

    ``adding_seat`` is true when the operation increases the total (creating an
    invitation or re-activating a member) and is rejected at ``used >= limit``.
    Accepting an invitation keeps the total unchanged and is only rejected when
    the company is already over the limit (``used > limit``).
    """
    service = EntitlementService(session)
    state = await service.snapshot(company_id, lock=True, now=now)
    await service.ensure_quota(
        company_id,
        "users",
        adding=1 if adding_seat else 0,
        snapshot=state,
    )


async def office_usage(session: AsyncSession, *, company_id: UUID) -> int:
    """Return the number of currently active offices for one company."""
    return await count_offices(session, company_id)


async def enforce_office_quota(
    session: AsyncSession,
    *,
    company_id: UUID,
) -> None:
    """Reject office creation while Soft Lock is active or the quota is full."""
    await EntitlementService(session).ensure_can_create(company_id, "offices")


__all__ = [
    "ACTIVE_SUBSCRIPTION_STATUSES",
    "OFFICE_QUOTA_EXCEEDED",
    "SOFT_LOCKED",
    "USER_QUOTA_EXCEEDED",
    "active_plan",
    "enforce_user_quota",
    "enforce_office_quota",
    "office_usage",
    "usage",
]
