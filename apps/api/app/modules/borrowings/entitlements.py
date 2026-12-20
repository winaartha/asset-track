"""Entitlement guard for inter-office borrowing creation (module 08, task 2.1).

Rules (PRD §20 / AC-07):
- Only plans with ``inter_office_borrowing=True`` (Pro, Enterprise) may create
  new borrowing requests; Free Tier receives ``403 FEATURE_NOT_AVAILABLE``.
- A company in ``soft_locked`` state cannot create new borrowing requests and
  receives ``403 QUOTA_EXCEEDED_SOFT_LOCK``.
- Returning an already active loan (``request-return`` / ``confirm-return``) is
  deliberately NOT gated by this guard so active borrowings can always finish.
"""

from __future__ import annotations

from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.entitlements import (
    FEATURE_NOT_AVAILABLE,
    EntitlementService,
    EntitlementSnapshot,
)
from app.core.errors import ForbiddenError

QUOTA_EXCEEDED_SOFT_LOCK = "QUOTA_EXCEEDED_SOFT_LOCK"


async def ensure_can_create_borrowing(
    session: AsyncSession,
    company_id: UUID,
) -> EntitlementSnapshot:
    """Enforce ``soft_locked`` and ``inter_office_borrowing`` before creating a loan."""
    state = await EntitlementService(session).snapshot(company_id)
    if state.soft_locked:
        raise ForbiddenError(
            "Perusahaan sedang dalam status Soft Lock. Silakan upgrade paket untuk mengajukan "
            "peminjaman antarkantor baru.",
            code=QUOTA_EXCEEDED_SOFT_LOCK,
            details={
                "upgrade_required": True,
                "exceeded": state.exceeded_resources(),
            },
        )
    if not state.allows("inter_office_borrowing"):
        raise ForbiddenError(
            "Fitur peminjaman antarkantor memerlukan paket Pro atau Enterprise.",
            code=FEATURE_NOT_AVAILABLE,
            details={
                "feature": "inter_office_borrowing",
                "plan_code": state.plan.code,
                "upgrade_required": True,
            },
        )
    return state


__all__ = ["QUOTA_EXCEEDED_SOFT_LOCK", "ensure_can_create_borrowing"]
