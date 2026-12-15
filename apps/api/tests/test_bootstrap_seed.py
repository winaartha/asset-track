"""Bootstrap CLI contracts for module 04, task 1.2.

The live scenarios run against the scratch PostgreSQL database provisioned by
``tests.conftest.app_harness`` (skipped without
``TEST_MIGRATION_DATABASE_URL``):

- the three plan seeds match ``SUBSCRIPTION_PLANS``, and drift is rejected with
  the exact plan/field;
- ``seed_super_admin`` is idempotent, keeps the account tenantless and verified,
  repairs a deactivated/unverified password-reset account, and never touches a
  duplicate row;
- an email already owned by a tenant account is rejected instead of escalated.
"""

from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime

import pytest
from sqlalchemy import func, select

from app.core.security import hash_password, verify_password
from app.db.bootstrap import (
    PlanSeedMismatchError,
    SuperAdminSeedConflict,
    seed_super_admin,
    verify_subscription_plans,
)
from app.db.models import Company, SubscriptionPlan, User, UserRole
from tests.support import AppHarness, unique_email

PASSWORD = "Rahasia123"


async def test_plan_seeds_are_verified_against_the_canonical_matrix(
    app_harness: AppHarness,
) -> None:
    async with app_harness.maker() as session:
        plans = await verify_subscription_plans(session)

    assert [plan.code for plan in plans] == ["free", "pro", "enterprise"]
    assert [plan.max_users for plan in plans] == [3, 25, 0]
    assert plans[0].inter_office_borrowing is False
    assert plans[-1].max_assets_unlimited is True
    entitlements = plans[-1].entitlements_json
    if isinstance(entitlements, str):
        entitlements = json.loads(entitlements)
    assert entitlements["max_assets"] is None


async def test_plan_seed_drift_reports_the_exact_field(
    app_harness: AppHarness,
) -> None:
    async with app_harness.maker() as session:
        free = await session.scalar(
            select(SubscriptionPlan).where(SubscriptionPlan.code == "free")
        )
        assert free is not None
        free.max_users = 999
        await session.commit()

    async with app_harness.maker() as session:
        with pytest.raises(PlanSeedMismatchError) as raised:
            await verify_subscription_plans(session)

    issue = next(
        issue
        for issue in raised.value.issues
        if issue.plan_code == "free" and issue.field == "max_users"
    )
    assert issue.expected == 3
    assert issue.actual == 999


async def test_seed_super_admin_is_idempotent_and_repairs_state(
    app_harness: AppHarness,
) -> None:
    email = unique_email("superadmin")

    async with app_harness.maker() as session:
        async with session.begin():
            first = await seed_super_admin(
                session, email=email, password=PASSWORD, name="Super Admin"
            )

    assert first.created is True
    assert first.changed is True
    assert first.user.company_id is None
    assert first.user.office_id is None
    assert first.user.role is UserRole.SUPER_ADMIN
    assert first.user.is_email_verified is True
    assert first.user.is_active is True
    assert first.user.email_verified_at is not None
    assert verify_password(PASSWORD, first.user.password_hash)
    user_id = first.user.id

    # Simulate a deactivated/unverified account with an unknown password.
    async with app_harness.maker() as session:
        user = await session.get(User, user_id)
        assert user is not None
        user.is_active = False
        user.is_email_verified = False
        user.email_verified_at = None
        user.password_hash = hash_password("PasswordLama123")
        user.name = "Nama Lama"
        await session.commit()

    async with app_harness.maker() as session:
        async with session.begin():
            repaired = await seed_super_admin(
                session, email=email.upper(), password=PASSWORD, name="Super Admin"
            )

    assert repaired.created is False
    assert repaired.changed is True
    assert repaired.user.id == user_id
    assert repaired.user.email == email
    assert repaired.user.name == "Super Admin"
    assert repaired.user.is_active is True
    assert repaired.user.is_email_verified is True
    assert repaired.user.email_verified_at is not None
    assert verify_password(PASSWORD, repaired.user.password_hash)

    async with app_harness.maker() as session:
        async with session.begin():
            unchanged = await seed_super_admin(
                session, email=email, password=PASSWORD, name="Super Admin"
            )
        count = await session.scalar(
            select(func.count())
            .select_from(User)
            .where(func.lower(User.email) == email)
        )

    assert unchanged.created is False
    assert unchanged.changed is False
    assert unchanged.user.id == user_id
    assert count == 1


async def test_seed_super_admin_rejects_a_tenant_email(
    app_harness: AppHarness,
) -> None:
    email = unique_email("owner")
    tenant_password = "PasswordTenant123"
    company_id = uuid.uuid4()

    async with app_harness.maker() as session:
        session.add(
            Company(
                id=company_id,
                name="PT Tenant",
                email=unique_email("company"),
                status="active",
            )
        )
        session.add(
            User(
                id=uuid.uuid4(),
                company_id=company_id,
                office_id=None,
                name="Owner Tenant",
                email=email,
                password_hash=hash_password(tenant_password),
                role=UserRole.COMPANY_OWNER,
                is_email_verified=True,
                is_active=True,
                email_verified_at=datetime.now(UTC),
            )
        )
        await session.commit()

    async with app_harness.maker() as session:
        with pytest.raises(SuperAdminSeedConflict):
            async with session.begin():
                await seed_super_admin(session, email=email, password=PASSWORD)

    async with app_harness.maker() as session:
        user = await session.scalar(
            select(User).where(func.lower(User.email) == email)
        )

    assert user is not None
    assert user.role is UserRole.COMPANY_OWNER
    assert user.company_id == company_id
    # The tenant password must not be replaced by the bootstrap secret.
    assert verify_password(tenant_password, user.password_hash)
