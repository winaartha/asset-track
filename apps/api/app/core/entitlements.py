"""Central Feature Entitlement service and guard (module 04, task 2.1).

Every module that creates a quota-bound resource (offices, assets, users,
borrowing requests) or exposes a paid-only feature (inter-office borrowing,
company dashboard, reports, exports, email alerts) goes through this module
instead of hardcoding plan checks. The plan row is data-driven
(``subscription_plans``, PRD Bagian 18), so changing a tier in the database
changes every guard without a code change.

Two layers are exposed:

- :class:`EntitlementService` reads the active subscription/plan, counts the
  company's actual usage, and applies the **Soft Lock** rule (BR-10). The
  subscription row is locked with ``SELECT ... FOR UPDATE`` while a quota is
  being consumed so concurrent creations cannot both slip past the limit.
- :class:`EntitlementSnapshot` is an immutable view of plan + usage that the
  API (``GET /subscriptions/current``) and the billing jobs reuse, so the
  quota-meter, Soft Lock evaluation, and guards never disagree.

Soft Lock blocks **creating** data only. Reading existing rows and completing
an already-active borrowing return stay allowed (BR-10), which is why this
module never wraps read paths.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any, Literal
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, ForbiddenError
from app.db.base import Base
from app.db.models import (
    Office,
    Subscription,
    SubscriptionPlan,
    User,
    UserInvitation,
)

# Subscription statuses that still grant the plan's entitlements.
ACTIVE_SUBSCRIPTION_STATUSES = ("active", "past_due")

# Paid feature flags from PRD Bagian 18, stored on ``subscription_plans``.
FEATURE_FLAGS: tuple[str, ...] = (
    "inter_office_borrowing",
    "company_dashboard",
    "full_reports",
    "export_reports",
    "email_alerts",
)
FeatureFlag = Literal[
    "inter_office_borrowing",
    "company_dashboard",
    "full_reports",
    "export_reports",
    "email_alerts",
]

QuotaResource = Literal["offices", "assets", "users"]

#: ``(numeric limit column, unlimited flag column)`` per quota resource.
QUOTA_COLUMNS: dict[str, tuple[str, str]] = {
    "offices": ("max_offices", "max_offices_unlimited"),
    "assets": ("max_assets", "max_assets_unlimited"),
    "users": ("max_users", "max_users_unlimited"),
}

#: Error code returned when a quota is exhausted (kept stable for the mobile app).
QUOTA_ERROR_CODES: dict[str, str] = {
    "offices": "OFFICE_QUOTA_EXCEEDED",
    "assets": "ASSET_QUOTA_EXCEEDED",
    "users": "USER_QUOTA_EXCEEDED",
}

QUOTA_MESSAGES: dict[str, str] = {
    "offices": "Kuota kantor paket langganan Anda sudah penuh.",
    "assets": "Kuota aset paket langganan Anda sudah penuh.",
    "users": "Kuota pengguna paket langganan Anda sudah penuh.",
}

SOFT_LOCKED = "SUBSCRIPTION_SOFT_LOCKED"
FEATURE_NOT_AVAILABLE = "FEATURE_NOT_AVAILABLE"

#: ``async (session, company_id) -> count`` hook used to count assets.
AssetCounter = Callable[[AsyncSession, UUID], Awaitable[int]]


class SubscriptionNotConfiguredError(AppError):
    """The company has no active/past-due subscription row."""

    status_code = 500
    code = "SUBSCRIPTION_NOT_CONFIGURED"
    message = "Langganan aktif perusahaan tidak ditemukan."


class SubscriptionPlanNotConfiguredError(AppError):
    """The subscription points at a plan row that no longer exists."""

    status_code = 500
    code = "SUBSCRIPTION_PLAN_NOT_CONFIGURED"
    message = "Paket langganan perusahaan tidak ditemukan."


async def count_offices(session: AsyncSession, company_id: UUID) -> int:
    """Return the number of currently active offices for one company."""
    used = await session.scalar(
        select(func.count())
        .select_from(Office)
        .where(Office.company_id == company_id, Office.is_active.is_(True))
    )
    return used or 0


async def count_active_users(session: AsyncSession, company_id: UUID) -> int:
    """Return the number of active member accounts (seats currently taken)."""
    used = await session.scalar(
        select(func.count())
        .select_from(User)
        .where(User.company_id == company_id, User.is_active.is_(True))
    )
    return used or 0


async def count_pending_invitations(
    session: AsyncSession, *, company_id: UUID, now: datetime
) -> int:
    """Return unexpired pending invitations; each one reserves a seat."""
    used = await session.scalar(
        select(func.count())
        .select_from(UserInvitation)
        .where(
            UserInvitation.company_id == company_id,
            UserInvitation.accepted_at.is_(None),
            UserInvitation.revoked_at.is_(None),
            UserInvitation.expires_at > now,
        )
    )
    return used or 0


async def count_assets(session: AsyncSession, company_id: UUID) -> int:
    """Count non-archived assets, or ``0`` until module 06 creates the table.

    The asset module owns its ORM model. Looking the table up through
    ``Base.metadata`` keeps this guard decoupled: as soon as module 06 imports
    its model (which ``app.db`` does), asset quotas and Soft Lock start counting
    real rows without another change here.
    """
    table = Base.metadata.tables.get("assets")
    if table is None:
        return 0
    statement = select(func.count()).select_from(table).where(
        table.c.company_id == company_id
    )
    if "archived_at" in table.c:
        statement = statement.where(table.c.archived_at.is_(None))
    used = await session.scalar(statement)
    return used or 0


async def _default_asset_counter(session: AsyncSession, company_id: UUID) -> int:
    return await count_assets(session, company_id)


@dataclass(frozen=True, slots=True)
class EntitlementSnapshot:
    """Plan + current usage of one company at a single point in time."""

    company_id: UUID
    plan: SubscriptionPlan
    subscription: Subscription
    usage: dict[str, int]
    active_users: int = 0
    pending_invitations: int = 0
    evaluated_at: datetime = field(default_factory=lambda: datetime.now(UTC))

    @property
    def plan_code(self) -> str:
        return self.plan.code

    @property
    def soft_locked(self) -> bool:
        return self.subscription.soft_locked

    def allows(self, feature: FeatureFlag | str) -> bool:
        """Return the plan's boolean flag for ``feature``."""
        return bool(getattr(self.plan, feature, False))

    def limit(self, resource: QuotaResource) -> int | None:
        """Return the numeric limit, or ``None`` when the tier is unlimited."""
        limit_column, unlimited_column = QUOTA_COLUMNS[resource]
        if getattr(self.plan, unlimited_column):
            return None
        return int(getattr(self.plan, limit_column))

    def used(self, resource: QuotaResource) -> int:
        return int(self.usage.get(resource, 0))

    def remaining(self, resource: QuotaResource) -> int | None:
        limit = self.limit(resource)
        if limit is None:
            return None
        return max(limit - self.used(resource), 0)

    def is_over_quota(self, resource: QuotaResource) -> bool:
        limit = self.limit(resource)
        return limit is not None and self.used(resource) > limit

    def exceeded_resources(self) -> list[str]:
        return [resource for resource in QUOTA_COLUMNS if self.is_over_quota(resource)]


class EntitlementService:
    """Read entitlements, enforce features/quotas, and evaluate Soft Lock."""

    def __init__(
        self,
        session: AsyncSession,
        *,
        asset_counter: AssetCounter | None = None,
    ) -> None:
        self.session = session
        self._asset_counter = asset_counter or _default_asset_counter

    async def snapshot(
        self,
        company_id: UUID,
        *,
        lock: bool = False,
        now: datetime | None = None,
        active_only: bool = True,
    ) -> EntitlementSnapshot:
        """Load the active subscription, its plan, and the company's usage.

        ``lock=True`` serializes quota-consuming operations for the company by
        taking ``SELECT ... FOR UPDATE`` on the subscription row.
        ``active_only=False`` also accepts ``cancelled``/``expired`` rows; the
        Super Admin console needs it to render a lapsed tenant.
        """
        timestamp = now or datetime.now(UTC)
        statement = select(Subscription).where(
            Subscription.company_id == company_id
        )
        if active_only:
            statement = statement.where(
                Subscription.status.in_(ACTIVE_SUBSCRIPTION_STATUSES)
            )
        statement = statement.order_by(Subscription.created_at.desc()).limit(1)
        if lock:
            statement = statement.with_for_update()

        subscription = await self.session.scalar(statement)
        if subscription is None:
            raise SubscriptionNotConfiguredError()

        plan = await self.session.get(SubscriptionPlan, subscription.plan_id)
        if plan is None:
            raise SubscriptionPlanNotConfiguredError()

        active_users = await count_active_users(self.session, company_id)
        pending_invitations = await count_pending_invitations(
            self.session, company_id=company_id, now=timestamp
        )
        snapshot = EntitlementSnapshot(
            company_id=company_id,
            plan=plan,
            subscription=subscription,
            usage={
                "offices": await count_offices(self.session, company_id),
                "assets": await self._asset_counter(self.session, company_id),
                "users": active_users + pending_invitations,
            },
            active_users=active_users,
            pending_invitations=pending_invitations,
            evaluated_at=timestamp,
        )
        return snapshot

    async def ensure_feature(
        self,
        company_id: UUID,
        feature: FeatureFlag | str,
        *,
        snapshot: EntitlementSnapshot | None = None,
    ) -> EntitlementSnapshot:
        """Reject a paid-only feature when the active plan does not include it."""
        if feature not in FEATURE_FLAGS:
            raise ValueError(f"Fitur tidak dikenal: {feature}")
        state = snapshot or await self.snapshot(company_id)
        if not state.allows(feature):
            raise ForbiddenError(
                "Fitur ini tidak tersedia pada paket langganan Anda.",
                code=FEATURE_NOT_AVAILABLE,
                details={
                    "feature": feature,
                    "plan_code": state.plan.code,
                    "upgrade_required": True,
                },
            )
        return state

    async def ensure_quota(
        self,
        company_id: UUID,
        resource: QuotaResource,
        *,
        adding: int = 1,
        snapshot: EntitlementSnapshot | None = None,
    ) -> EntitlementSnapshot:
        """Reject the operation when ``used + adding`` exceeds the plan quota.

        ``adding=0`` is used by flows that do not increase the total (accepting
        an invitation) but must still fail when the company is already over the
        limit after a downgrade.
        """
        state = snapshot or await self.snapshot(company_id, lock=True)
        limit = state.limit(resource)
        if limit is None:
            return state

        used = state.used(resource)
        if used + adding <= limit:
            return state

        details: dict[str, Any] = {
            "limit": limit,
            "used": used,
            "upgrade_required": True,
        }
        if resource == "users":
            # Preserve the shape the module 02 clients already consume.
            details = {
                "limit": limit,
                "used": used,
                "active_users": state.active_users,
                "pending_invitations": state.pending_invitations,
            }
        raise ForbiddenError(
            QUOTA_MESSAGES[resource],
            code=QUOTA_ERROR_CODES[resource],
            details=details,
        )

    async def ensure_can_create(
        self,
        company_id: UUID,
        resource: QuotaResource,
        *,
        adding: int = 1,
    ) -> EntitlementSnapshot:
        """Enforce Soft Lock and quota for a creation path.

        Soft Lock is checked before the quota so an over-quota company always
        receives the actionable ``SUBSCRIPTION_SOFT_LOCKED`` code (the client
        shows the upgrade banner), even when the specific resource is full too.
        """
        state = await self.snapshot(company_id, lock=True)
        if state.soft_locked:
            raise ForbiddenError(
                "Perusahaan sedang dalam status Soft Lock.",
                code=SOFT_LOCKED,
                details={
                    "upgrade_required": True,
                    "resource": resource,
                    "exceeded": state.exceeded_resources(),
                },
            )
        return await self.ensure_quota(
            company_id, resource, adding=adding, snapshot=state
        )

    async def evaluate_soft_lock(
        self,
        company_id: UUID,
        *,
        now: datetime | None = None,
    ) -> bool:
        """Recompute and persist ``subscriptions.soft_locked``.

        Called after a plan change (upgrade/downgrade/cancel/grace expiry) and
        after usage drops, so the stored flag always matches BR-10. Returns the
        new value; the caller owns the transaction.
        """
        timestamp = now or datetime.now(UTC)
        state = await self.snapshot(company_id, lock=True, now=timestamp)
        soft_locked = bool(state.exceeded_resources())
        subscription = state.subscription

        if subscription.soft_locked != soft_locked:
            subscription.soft_locked = soft_locked
            subscription.updated_at = timestamp
            await self.session.flush()
        return soft_locked


__all__ = [
    "ACTIVE_SUBSCRIPTION_STATUSES",
    "AssetCounter",
    "EntitlementService",
    "EntitlementSnapshot",
    "FEATURE_FLAGS",
    "FEATURE_NOT_AVAILABLE",
    "FeatureFlag",
    "QUOTA_COLUMNS",
    "QUOTA_ERROR_CODES",
    "QuotaResource",
    "SOFT_LOCKED",
    "SubscriptionNotConfiguredError",
    "SubscriptionPlanNotConfiguredError",
    "count_active_users",
    "count_assets",
    "count_offices",
    "count_pending_invitations",
]
