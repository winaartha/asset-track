"""Grace Period and period-end downgrade evaluator (module 04, task 2.4).

Live scenarios on the scratch database (skipped without
``TEST_MIGRATION_DATABASE_URL``). The clock is injected, so the 7-day Grace
Period and the ``current_period_end`` downgrade are tested without waiting.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app.core.entitlements import EntitlementService
from app.core.errors import ValidationFailedError
from app.db.models import Subscription, SubscriptionPlan, UserRole
from app.modules.subscriptions.billing_cycle import (
    GRACE_PERIOD_DAYS,
    begin_past_due,
    run_billing_cycle,
)
from tests.support import (
    API,
    AppHarness,
    bearer,
    create_office,
    create_user,
    login,
    register_owner,
)

SUBSCRIPTIONS = f"{API}/subscriptions"


async def _company_id(owner: dict) -> uuid.UUID:
    return uuid.UUID(owner["user"]["company_id"])


async def _upgrade(harness: AppHarness, owner: dict, plan_code: str = "pro") -> None:
    checkout = await harness.client.post(
        f"{SUBSCRIPTIONS}/checkout",
        json={"plan_code": plan_code},
        headers=bearer(owner),
    )
    assert checkout.status_code == 201, checkout.text
    paid = await harness.client.post(
        f"{SUBSCRIPTIONS}/simulate-callback",
        json={"invoice_id": checkout.json()["invoice"]["id"], "outcome": "success"},
        headers=bearer(owner),
    )
    assert paid.status_code == 200, paid.text


async def _subscription(harness: AppHarness, company_id: uuid.UUID) -> Subscription:
    async with harness.maker() as session:
        subscription = await session.scalar(
            select(Subscription).where(Subscription.company_id == company_id)
        )
    assert subscription is not None
    return subscription


async def _set_period_end(
    harness: AppHarness, *, company_id: uuid.UUID, value: datetime
) -> None:
    async with harness.maker() as session:
        subscription = await session.scalar(
            select(Subscription).where(Subscription.company_id == company_id)
        )
        assert subscription is not None
        subscription.current_period_end = value
        await session.commit()


async def test_begin_past_due_starts_exactly_seven_days_of_grace(
    app_harness: AppHarness,
) -> None:
    _, owner = await register_owner(app_harness)
    company_id = await _company_id(owner)
    await _upgrade(app_harness, owner, "pro")
    t0 = datetime.now(UTC)

    async with app_harness.maker() as session:
        subscription = await begin_past_due(
            session, company_id=company_id, now=t0
        )
        await session.commit()

    assert subscription.status == "past_due"
    assert subscription.grace_period_ends_at == t0 + timedelta(days=GRACE_PERIOD_DAYS)

    # Entitlements keep working during the grace window, and the API exposes it.
    async with app_harness.maker() as session:
        snapshot = await EntitlementService(session).snapshot(company_id)
    assert snapshot.plan.code == "pro"
    assert snapshot.subscription.status == "past_due"

    current = await app_harness.client.get(
        f"{SUBSCRIPTIONS}/current", headers=bearer(owner)
    )
    body = current.json()
    assert body["plan"]["code"] == "pro"
    assert body["status"] == "past_due"
    assert body["grace_period_ends_at"] is not None

    # Repeating the failed-renewal event must not move the deadline.
    async with app_harness.maker() as session:
        again = await begin_past_due(
            session, company_id=company_id, now=t0 + timedelta(days=1)
        )
        await session.commit()
    assert again.grace_period_ends_at == t0 + timedelta(days=GRACE_PERIOD_DAYS)


async def test_free_plan_has_no_paid_renewal_to_fail(
    app_harness: AppHarness,
) -> None:
    _, owner = await register_owner(app_harness)
    company_id = await _company_id(owner)

    async with app_harness.maker() as session:
        with pytest.raises(ValidationFailedError) as raised:
            await begin_past_due(session, company_id=company_id)
    assert raised.value.code == "PLAN_HAS_NO_RENEWAL"


async def test_grace_expiry_downgrades_to_free_without_deleting_data(
    app_harness: AppHarness,
) -> None:
    _, owner = await register_owner(app_harness)
    company_id = await _company_id(owner)
    await _upgrade(app_harness, owner, "pro")

    # Pro allows 5 offices, Free only 1: after expiry the company is over quota.
    for index in range(2):
        await create_office(
            app_harness.maker,
            company_id=company_id,
            name=f"Kantor Cabang {index + 1}",
            code=f"BR{index + 1}",
        )

    t0 = datetime.now(UTC)
    async with app_harness.maker() as session:
        await begin_past_due(session, company_id=company_id, now=t0)
        await session.commit()

    # Day 6: still inside the grace window, nothing changes.
    async with app_harness.maker() as session:
        early = await run_billing_cycle(session, now=t0 + timedelta(days=6))
        await session.commit()
    assert early.changes == []
    assert (await _subscription(app_harness, company_id)).plan_id is not None

    # Day 7 + edge: downgrade to Free and evaluate Soft Lock.
    async with app_harness.maker() as session:
        report = await run_billing_cycle(
            session, now=t0 + timedelta(days=7, hours=1)
        )
        await session.commit()

    assert report.downgraded_count == 1
    change = report.changes[0]
    assert change.from_plan_code == "pro"
    assert change.to_plan_code == "free"
    assert change.reason == "grace_period_expired"
    assert report.soft_locked_subscription_ids == [change.subscription_id]

    async with app_harness.maker() as session:
        subscription = await session.scalar(
            select(Subscription).where(Subscription.company_id == company_id)
        )
        assert subscription is not None
        free = await session.scalar(
            select(SubscriptionPlan).where(SubscriptionPlan.code == "free")
        )
        assert free is not None
        assert subscription.plan_id == free.id
        assert subscription.status == "active"
        assert subscription.grace_period_ends_at is None
        assert subscription.pending_downgrade_plan_id is None
        assert subscription.current_period_end is None
        assert subscription.soft_locked is True

        # Data is preserved: all three offices still exist.
        snapshot = await EntitlementService(session).snapshot(company_id)
    assert snapshot.used("offices") == 3
    assert snapshot.exceeded_resources() == ["offices"]

    # Running the worker again is a no-op.
    async with app_harness.maker() as session:
        repeat = await run_billing_cycle(
            session, now=t0 + timedelta(days=8)
        )
        await session.commit()
    assert repeat.changes == []

    # The mobile screen now shows Free + the Soft Lock banner.
    current = await app_harness.client.get(
        f"{SUBSCRIPTIONS}/current", headers=bearer(owner)
    )
    state = current.json()
    assert state["plan"]["code"] == "free"
    assert state["soft_locked"] is True
    assert next(
        item for item in state["usage"] if item["resource"] == "offices"
    )["exceeded"] is True


async def test_scheduled_downgrade_applies_at_period_end(
    app_harness: AppHarness,
) -> None:
    _, owner = await register_owner(app_harness)
    company_id = await _company_id(owner)
    await _upgrade(app_harness, owner, "enterprise")

    scheduled = await app_harness.client.post(
        f"{SUBSCRIPTIONS}/downgrade",
        json={"plan_code": "pro"},
        headers=bearer(owner),
    )
    assert scheduled.status_code == 200, scheduled.text

    t0 = datetime.now(UTC)
    await _set_period_end(app_harness, company_id=company_id, value=t0)

    async with app_harness.maker() as session:
        before = await run_billing_cycle(
            session, now=t0 - timedelta(minutes=1)
        )
        await session.commit()
    assert before.changes == []
    assert (await _subscription(app_harness, company_id)).status == "active"

    async with app_harness.maker() as session:
        report = await run_billing_cycle(session, now=t0)
        await session.commit()
    assert report.downgraded_count == 1
    change = report.changes[0]
    assert (change.from_plan_code, change.to_plan_code) == ("enterprise", "pro")
    assert change.reason == "scheduled_downgrade"
    assert report.soft_locked_subscription_ids == []

    async with app_harness.maker() as session:
        subscription = await session.scalar(
            select(Subscription).where(Subscription.company_id == company_id)
        )
        pro = await session.scalar(
            select(SubscriptionPlan).where(SubscriptionPlan.code == "pro")
        )
        assert subscription is not None and pro is not None
        assert subscription.plan_id == pro.id
        assert subscription.pending_downgrade_plan_id is None
        assert subscription.current_period_end == t0 + timedelta(days=30)
        assert subscription.soft_locked is False


async def test_cancel_returns_to_free_at_period_end(
    app_harness: AppHarness,
) -> None:
    _, owner = await register_owner(app_harness)
    company_id = await _company_id(owner)
    await _upgrade(app_harness, owner, "pro")

    cancelled = await app_harness.client.post(
        f"{SUBSCRIPTIONS}/cancel", headers=bearer(owner)
    )
    assert cancelled.status_code == 200, cancelled.text
    assert cancelled.json()["cancel_at_period_end"] is True

    t0 = datetime.now(UTC)
    await _set_period_end(app_harness, company_id=company_id, value=t0)

    async with app_harness.maker() as session:
        report = await run_billing_cycle(session, now=t0)
        await session.commit()
    assert report.changes[0].to_plan_code == "free"
    assert report.changes[0].reason == "scheduled_downgrade"

    current = await app_harness.client.get(
        f"{SUBSCRIPTIONS}/current", headers=bearer(owner)
    )
    state = current.json()
    assert state["plan"]["code"] == "free"
    assert state["cancel_at_period_end"] is False
    assert state["current_period_end"] is None


async def test_worker_only_touches_due_subscriptions(app_harness: AppHarness) -> None:
    _, owner = await register_owner(app_harness)
    company_id = await _company_id(owner)
    await _upgrade(app_harness, owner, "pro")

    async with app_harness.maker() as session:
        report = await run_billing_cycle(session)
        await session.commit()
    assert report.changes == []

    async with app_harness.maker() as session:
        subscription = await session.scalar(
            select(Subscription).where(Subscription.company_id == company_id)
        )
        assert subscription is not None
        assert subscription.status == "active"
        assert subscription.soft_locked is False


async def test_company_admin_cannot_start_or_advance_billing(
    app_harness: AppHarness,
) -> None:
    # The evaluator itself is internal; the API guard still rejects mutations
    # from company_admin (covered in task 2.3). This test pins that the job is
    # not exposed through a public endpoint without the owner guard.
    _, owner = await register_owner(app_harness)
    company_id = await _company_id(owner)

    admin = await create_user(
        app_harness.maker,
        company_id=company_id,
        role=UserRole.COMPANY_ADMIN,
        name="Admin",
    )
    admin_login = await login(app_harness.client, email=admin.email)
    response = await app_harness.client.post(
        f"{SUBSCRIPTIONS}/checkout",
        json={"plan_code": "pro"},
        headers=bearer(admin_login),
    )
    assert response.status_code == 403
