"""Entitlement guard and Soft Lock contracts (module 04, task 2.1).

The scenarios run against the scratch PostgreSQL database provisioned by
``tests.conftest.app_harness`` (skipped without
``TEST_MIGRATION_DATABASE_URL``). They cover the three contract points the
module 05/06/08/09 work depends on:

- paid feature flags come from the plan row, not hardcoded branches;
- quota checks count the real offices/users (and the asset counter hook);
- Soft Lock is persisted when usage exceeds the plan, blocks creation, and is
  cleared again when usage drops or the company upgrades.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.entitlements import (
    FEATURE_NOT_AVAILABLE,
    SOFT_LOCKED,
    EntitlementService,
)
from app.core.errors import ForbiddenError
from app.db.models import Office, Subscription, SubscriptionPlan, User
from tests.support import AppHarness, register_owner


async def _company_id(harness: AppHarness, login_body: dict) -> uuid.UUID:
    company_id = login_body["user"]["company_id"]
    assert company_id is not None
    return uuid.UUID(company_id)


async def _set_plan(
    harness: AppHarness, *, company_id: uuid.UUID, plan_code: str
) -> None:
    async with harness.maker() as session:
        plan = await session.scalar(
            select(SubscriptionPlan).where(SubscriptionPlan.code == plan_code)
        )
        assert plan is not None, plan_code
        subscription = await session.scalar(
            select(Subscription).where(Subscription.company_id == company_id)
        )
        assert subscription is not None
        subscription.plan_id = plan.id
        await session.commit()


async def _deactivate_extra_offices(
    harness: AppHarness, *, company_id: uuid.UUID, keep_primary: bool = True
) -> None:
    async with harness.maker() as session:
        offices = (
            await session.scalars(select(Office).where(Office.company_id == company_id))
        ).all()
        for office in offices:
            office.is_active = office.is_primary if keep_primary else False
        await session.commit()


async def test_feature_flags_follow_the_active_plan(app_harness: AppHarness) -> None:
    _, login_body = await register_owner(app_harness)
    company_id = await _company_id(app_harness, login_body)

    async with app_harness.maker() as session:
        service = EntitlementService(session)
        free_state = await service.snapshot(company_id)
        assert free_state.plan_code == "free"
        assert free_state.allows("inter_office_borrowing") is False
        with pytest.raises(ForbiddenError) as blocked:
            await service.ensure_feature(company_id, "inter_office_borrowing")
        assert blocked.value.code == FEATURE_NOT_AVAILABLE
        assert blocked.value.details["plan_code"] == "free"

    await _set_plan(app_harness, company_id=company_id, plan_code="pro")

    async with app_harness.maker() as session:
        service = EntitlementService(session)
        pro_state = await service.snapshot(company_id)
        assert pro_state.plan_code == "pro"
        for feature in ("inter_office_borrowing", "company_dashboard", "full_reports"):
            await service.ensure_feature(company_id, feature)
            assert pro_state.allows(feature) is True


async def test_quota_checks_use_real_usage_and_the_asset_counter(
    app_harness: AppHarness,
) -> None:
    _, login_body = await register_owner(app_harness)
    company_id = await _company_id(app_harness, login_body)

    async def thirty_assets(_session: AsyncSession, _company_id: uuid.UUID) -> int:
        return 30

    async with app_harness.maker() as session:
        service = EntitlementService(session, asset_counter=thirty_assets)
        state = await service.snapshot(company_id)
        assert state.usage == {"offices": 1, "assets": 30, "users": 1}
        assert state.limit("offices") == 1
        assert state.limit("assets") == 25
        assert state.remaining("users") == 2

        # Free tier already owns its single office.
        with pytest.raises(ForbiddenError) as office_quota:
            await service.ensure_quota(company_id, "offices")
        assert office_quota.value.code == "OFFICE_QUOTA_EXCEEDED"
        assert office_quota.value.details == {
            "limit": 1,
            "used": 1,
            "upgrade_required": True,
        }

        # The injected counter proves the asset quota reads the hook.
        with pytest.raises(ForbiddenError) as asset_quota:
            await service.ensure_quota(company_id, "assets")
        assert asset_quota.value.code == "ASSET_QUOTA_EXCEEDED"
        assert asset_quota.value.details["limit"] == 25
        assert asset_quota.value.details["used"] == 30

        # Users have one seat left on Free (owner only).
        await service.ensure_quota(company_id, "users", adding=2)
        with pytest.raises(ForbiddenError) as user_quota:
            await service.ensure_quota(company_id, "users", adding=3)
        assert user_quota.value.code == "USER_QUOTA_EXCEEDED"
        assert user_quota.value.details == {
            "limit": 3,
            "used": 1,
            "active_users": 1,
            "pending_invitations": 0,
        }


async def test_soft_lock_blocks_creation_and_clears_when_usage_drops(
    app_harness: AppHarness,
) -> None:
    _, login_body = await register_owner(app_harness)
    company_id = await _company_id(app_harness, login_body)
    owner_id = uuid.UUID(login_body["user"]["id"])

    # Simulate a downgrade that leaves two active offices (Free allows one).
    async with app_harness.maker() as session:
        session.add(
            Office(
                id=uuid.uuid4(),
                company_id=company_id,
                name="Kantor Cabang",
                code="BRANCH",
                is_primary=False,
                is_active=True,
                created_at=datetime.now(UTC),
                updated_at=datetime.now(UTC),
            )
        )
        await session.commit()

    async with app_harness.maker() as session:
        service = EntitlementService(session)
        assert await service.evaluate_soft_lock(company_id) is True
        await session.commit()

    async with app_harness.maker() as session:
        service = EntitlementService(session)
        state = await service.snapshot(company_id)
        assert state.soft_locked is True
        assert state.exceeded_resources() == ["offices"]

        # Soft Lock rejects every creation path, including a resource whose
        # own quota is still free (assets), and tells the client why.
        for resource in ("offices", "assets", "users"):
            with pytest.raises(ForbiddenError) as blocked:
                await service.ensure_can_create(company_id, resource)
            assert blocked.value.code == SOFT_LOCKED
            assert blocked.value.details["upgrade_required"] is True
            assert blocked.value.details["exceeded"] == ["offices"]

        # Reading the snapshot (the "read old data" path) is never blocked.
        assert state.used("offices") == 2

    # Upgrading lifts the lock without touching the data.
    await _set_plan(app_harness, company_id=company_id, plan_code="pro")
    async with app_harness.maker() as session:
        service = EntitlementService(session)
        assert await service.evaluate_soft_lock(company_id) is False
        await session.commit()

    async with app_harness.maker() as session:
        assert await EntitlementService(session).snapshot(
            company_id
        ) is not None
        owner = await session.get(User, owner_id)
        assert owner is not None and owner.is_active is True

    # Downgrading again and shrinking usage (2 -> 1 active office) clears it.
    await _set_plan(app_harness, company_id=company_id, plan_code="free")
    await _deactivate_extra_offices(app_harness, company_id=company_id)

    async with app_harness.maker() as session:
        service = EntitlementService(session)
        assert await service.evaluate_soft_lock(company_id) is False
        await session.commit()

    async with app_harness.maker() as session:
        state = await EntitlementService(session).snapshot(company_id)
        assert state.soft_locked is False
        # The office quota is still full, but the error is now actionable
        # quota advice instead of the Soft Lock banner.
        with pytest.raises(ForbiddenError) as quota:
            await EntitlementService(session).ensure_can_create(company_id, "offices")
        assert quota.value.code == "OFFICE_QUOTA_EXCEEDED"


async def test_enterprise_unlimited_quotas_never_lock(app_harness: AppHarness) -> None:
    _, login_body = await register_owner(app_harness)
    company_id = await _company_id(app_harness, login_body)
    await _set_plan(app_harness, company_id=company_id, plan_code="enterprise")

    async def huge_usage(_session: AsyncSession, _company_id: uuid.UUID) -> int:
        return 10_000

    async with app_harness.maker() as session:
        service = EntitlementService(session, asset_counter=huge_usage)
        state = await service.snapshot(company_id)
        assert state.limit("offices") is None
        assert state.limit("assets") is None
        assert state.limit("users") is None
        assert state.remaining("offices") is None
        assert state.is_over_quota("assets") is False

        await service.ensure_can_create(company_id, "offices")
        await service.ensure_can_create(company_id, "assets")
        await service.ensure_feature(company_id, "export_reports")
        assert await service.evaluate_soft_lock(company_id) is False
        await session.commit()
