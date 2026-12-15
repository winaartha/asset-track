"""Idempotent platform bootstrap for module 04, task 1.2.

Two operations live here so the CLI and tests share the same contract:

- :func:`seed_super_admin` creates (or reconciles) the initial platform
  ``super_admin``. The account is tenantless (``company_id``/``office_id`` are
  ``NULL``) and email-verified, matching ``ck_users_role_company_office``. A
  rerun never duplicates the account: it only restores the desired state.
- :func:`verify_subscription_plans` checks the three seeded tiers against
  ``SUBSCRIPTION_PLANS`` (PRD Bagian 18). Missing rows or drifted quotas/flags
  raise :class:`PlanSeedMismatchError` instead of letting the EntitlementGuard
  silently use wrong limits.

Both functions use the caller's session and do not commit, so the CLI can run
them in one transaction and tests can roll back freely.
"""

from __future__ import annotations

import json
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password, password_needs_rehash, verify_password
from app.db.models import SubscriptionPlan, User, UserRole
from app.db.seeds import SUBSCRIPTION_PLANS

# Columns compared between the canonical seeds and the database rows. ``id``
# and timestamps are database-managed; ``code`` identifies the row.
PLAN_SEED_FIELDS: tuple[str, ...] = (
    "name",
    "description",
    "price_monthly",
    "currency",
    "max_offices",
    "max_offices_unlimited",
    "max_assets",
    "max_assets_unlimited",
    "max_users",
    "max_users_unlimited",
    "inter_office_borrowing",
    "company_dashboard",
    "full_reports",
    "export_reports",
    "email_alerts",
    "entitlements_json",
    "sort_order",
    "is_active",
)

# Values supplied by the migration/server defaults rather than the seed dict.
PLAN_SEED_DEFAULTS: dict[str, Any] = {"currency": "IDR", "is_active": True}


@dataclass(frozen=True, slots=True)
class SeedIssue:
    """One missing plan or drifted plan field."""

    plan_code: str
    field: str
    expected: Any
    actual: Any

    def __str__(self) -> str:
        return (
            f"{self.plan_code}.{self.field}: "
            f"diharapkan {self.expected!r}, ditemukan {self.actual!r}"
        )


class PlanSeedMismatchError(RuntimeError):
    """Raised when ``subscription_plans`` does not match the canonical seeds."""

    def __init__(self, issues: list[SeedIssue]) -> None:
        self.issues = issues
        details = "\n".join(f"  - {issue}" for issue in issues)
        super().__init__(
            "Seed subscription_plans tidak sesuai dengan SUBSCRIPTION_PLANS:\n"
            f"{details}"
        )


class SuperAdminSeedConflict(RuntimeError):
    """Raised when the requested email belongs to a non-platform account."""


@dataclass(frozen=True, slots=True)
class SuperAdminSeedResult:
    """Outcome of an idempotent super-admin seed run."""

    user: User
    created: bool
    changed: bool


def _expected_plan(seed: dict[str, Any]) -> dict[str, Any]:
    expected = {field: seed[field] for field in PLAN_SEED_FIELDS if field in seed}
    for field, value in PLAN_SEED_DEFAULTS.items():
        expected.setdefault(field, value)
    return expected


def _comparable(field: str, value: Any) -> Any:
    """Normalize JSONB values that some drivers return as raw text."""
    if field == "entitlements_json" and isinstance(value, str):
        try:
            return json.loads(value)
        except json.JSONDecodeError:
            return value
    return value


async def verify_subscription_plans(
    session: AsyncSession,
) -> list[SubscriptionPlan]:
    """Return the three seeded plans, or raise on missing/drifted rows."""
    codes = [seed["code"] for seed in SUBSCRIPTION_PLANS]
    rows = (
        await session.scalars(
            select(SubscriptionPlan).where(SubscriptionPlan.code.in_(codes))
        )
    ).all()
    by_code = {row.code: row for row in rows}

    issues: list[SeedIssue] = []
    for seed in SUBSCRIPTION_PLANS:
        code = seed["code"]
        plan = by_code.get(code)
        if plan is None:
            issues.append(SeedIssue(code, "<baris>", "ada", "tidak ditemukan"))
            continue
        expected = _expected_plan(seed)
        for field in PLAN_SEED_FIELDS:
            actual = getattr(plan, field, "<kolom hilang>")
            if _comparable(field, actual) != _comparable(field, expected[field]):
                issues.append(
                    SeedIssue(
                        code,
                        field,
                        _comparable(field, expected[field]),
                        _comparable(field, actual),
                    )
                )

    if issues:
        raise PlanSeedMismatchError(issues)

    return [by_code[seed["code"]] for seed in SUBSCRIPTION_PLANS]


async def seed_super_admin(
    session: AsyncSession,
    *,
    email: str,
    password: str,
    name: str = "Super Admin",
    now: datetime | None = None,
) -> SuperAdminSeedResult:
    """Create or reconcile the platform ``super_admin`` account.

    Idempotency is by normalized email. An existing platform account is
    re-activated/verified and its password only re-hashed when it does not
    match the requested one (including outdated Argon2 parameters). An email
    owned by a tenant account is rejected: the CLI must never escalate a
    company user to platform admin.

    Raises:
        ValueError: when ``email``/``password``/``name`` is empty.
        SuperAdminSeedConflict: when the email is not a platform ``super_admin``.
    """
    normalized_email = email.strip().lower()
    normalized_name = name.strip()
    if not normalized_email:
        raise ValueError("email tidak boleh kosong")
    if not password:
        raise ValueError("password tidak boleh kosong")
    if not normalized_name:
        raise ValueError("name tidak boleh kosong")

    timestamp = now or datetime.now(UTC)
    user = await session.scalar(
        select(User)
        .where(func.lower(User.email) == normalized_email)
        .with_for_update()
    )

    if user is None:
        user = User(
            id=uuid.uuid4(),
            company_id=None,
            office_id=None,
            name=normalized_name,
            email=normalized_email,
            password_hash=hash_password(password),
            role=UserRole.SUPER_ADMIN,
            is_email_verified=True,
            is_active=True,
            email_verified_at=timestamp,
            created_at=timestamp,
            updated_at=timestamp,
        )
        session.add(user)
        await session.flush()
        return SuperAdminSeedResult(user=user, created=True, changed=True)

    if (
        user.role != UserRole.SUPER_ADMIN
        or user.company_id is not None
        or user.office_id is not None
    ):
        raise SuperAdminSeedConflict(
            f"Email {normalized_email} sudah dipakai akun non-platform "
            f"(role={user.role.value}, company_id={user.company_id}, "
            f"office_id={user.office_id}); akun tidak diubah."
        )

    changed = False
    if user.email != normalized_email:
        user.email = normalized_email
        changed = True
    if user.name != normalized_name:
        user.name = normalized_name
        changed = True
    if not user.is_email_verified:
        user.is_email_verified = True
        changed = True
    if user.email_verified_at is None:
        user.email_verified_at = timestamp
        changed = True
    if not user.is_active:
        user.is_active = True
        changed = True
    if password_needs_rehash(user.password_hash) or not verify_password(
        password, user.password_hash
    ):
        user.password_hash = hash_password(password)
        changed = True
    if changed:
        user.updated_at = timestamp

    await session.flush()
    return SuperAdminSeedResult(user=user, created=False, changed=changed)


__all__ = [
    "PLAN_SEED_DEFAULTS",
    "PLAN_SEED_FIELDS",
    "PlanSeedMismatchError",
    "SeedIssue",
    "SuperAdminSeedConflict",
    "SuperAdminSeedResult",
    "seed_super_admin",
    "verify_subscription_plans",
]
