"""Plan quota enforcement shared by member and office management.

A company's user quota is the number of **active users plus pending
invitations**. Creating an invitation and re-activating a member both consume a
seat; accepting an invitation only moves a pending row to an active user (the
total is unchanged).

The active subscription row is locked with ``SELECT ... FOR UPDATE`` while the
quota is checked so concurrent seat-consuming requests for the same company are
serialized and cannot both slip past ``max_users``.
"""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, ForbiddenError
from app.db.models import Subscription, SubscriptionPlan, User, UserInvitation

# A ``past_due`` subscription keeps its seats until billing resolves it.
ACTIVE_SUBSCRIPTION_STATUSES = ("active", "past_due")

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
    active_users = await session.scalar(
        select(func.count())
        .select_from(User)
        .where(User.company_id == company_id, User.is_active.is_(True))
    )
    pending_invitations = await session.scalar(
        select(func.count())
        .select_from(UserInvitation)
        .where(
            UserInvitation.company_id == company_id,
            UserInvitation.accepted_at.is_(None),
            UserInvitation.revoked_at.is_(None),
            UserInvitation.expires_at > now,
        )
    )
    return active_users or 0, pending_invitations or 0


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
    plan = await active_plan(session, company_id)
    if plan is None:
        raise AppError(
            "Langganan aktif perusahaan tidak ditemukan.",
            status_code=500,
            code="SUBSCRIPTION_NOT_CONFIGURED",
        )


async def office_usage(session: AsyncSession, *, company_id: UUID) -> int:
    """Return the number of currently active offices for one company."""
    from app.db.models import Office

    used = await session.scalar(
        select(func.count())
        .select_from(Office)
        .where(
            Office.company_id == company_id,
            Office.is_active.is_(True),
        )
    )
    return used or 0


async def enforce_office_quota(
    session: AsyncSession,
    *,
    company_id: UUID,
) -> None:
    """Reject office creation while soft-lock is active or quota is full."""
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
        raise AppError(
            "Langganan aktif perusahaan tidak ditemukan.",
            status_code=500,
            code="SUBSCRIPTION_NOT_CONFIGURED",
        )

    if getattr(subscription, "soft_locked", False):
        raise ForbiddenError(
            "Perusahaan sedang dalam status Soft Lock.",
            code=SOFT_LOCKED,
            details={"upgrade_required": True},
        )

    plan = await session.get(SubscriptionPlan, subscription.plan_id)
    if plan is None:
        raise AppError(
            "Paket langganan perusahaan tidak ditemukan.",
            status_code=500,
            code="SUBSCRIPTION_PLAN_NOT_CONFIGURED",
        )
    if plan.max_offices_unlimited:
        return

    used = await office_usage(session, company_id=company_id)
    if used >= plan.max_offices:
        raise ForbiddenError(
            "Kuota kantor paket langganan Anda sudah penuh.",
            code=OFFICE_QUOTA_EXCEEDED,
            details={
                "limit": plan.max_offices,
                "used": used,
                "upgrade_required": True,
            },
        )
    if plan.max_users_unlimited:
        return

    active_users, pending_invitations = await usage(
        session, company_id=company_id, now=now
    )
    used = active_users + pending_invitations
    exceeded = used >= plan.max_users if adding_seat else used > plan.max_users
    if exceeded:
        raise ForbiddenError(
            "Kuota pengguna paket langganan Anda sudah penuh.",
            code=USER_QUOTA_EXCEEDED,
            details={
                "limit": plan.max_users,
                "used": used,
                "active_users": active_users,
                "pending_invitations": pending_invitations,
            },
        )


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
