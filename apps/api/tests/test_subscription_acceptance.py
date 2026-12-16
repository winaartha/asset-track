"""End-to-end acceptance tests for AC-06 and AC-07 (module 04, task 4.1).

Live scenarios on the scratch PostgreSQL database (skipped without
``TEST_MIGRATION_DATABASE_URL``). Everything runs through the public HTTP API
(plus the Super Admin testing accelerator for time travel):

- **AC-06** a Free company hits its office quota, upgrades through checkout +
  the simulated success callback, and the quota opens up. A Soft Locked company
  is released by the same upgrade.
- **AC-07** a downgrade beyond the quota Soft Locks the company without deleting
  data; the 7-day ``past_due`` Grace Period keeps entitlements until it expires
  and then downgrades to Free; billing events reach the in-app inbox and, when
  the plan includes ``email_alerts``, the owner's email.
- the ``/super-admin/*`` console rejects tenant roles and admits ``super_admin``.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select

from app.core.entitlements import EntitlementService
from app.db.models import Office, Subscription, UserRole
from tests.support import (
    API,
    AppHarness,
    bearer,
    create_office,
    create_super_admin,
    create_user,
    login,
    register_owner,
)

OFFICES = f"{API}/offices"
SUBSCRIPTIONS = f"{API}/subscriptions"
NOTIFICATIONS = f"{API}/notifications"
SUPER = f"{API}/super-admin"

PAST_DUE_SUBJECT = "Langganan jatuh tempo"
DOWNGRADED_SUBJECT = "Paket langganan diturunkan"


def _company_id(owner: dict) -> uuid.UUID:
    return uuid.UUID(owner["user"]["company_id"])


async def _upgrade(harness: AppHarness, owner: dict, plan_code: str = "pro") -> dict:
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
    assert paid.json()["applied"] is True
    return paid.json()


async def _add_office(harness: AppHarness, owner: dict, code: str):
    return await harness.client.post(
        OFFICES,
        json={"name": f"Kantor {code}", "code": code},
        headers=bearer(owner),
    )


async def _current(harness: AppHarness, owner: dict) -> dict:
    response = await harness.client.get(
        f"{SUBSCRIPTIONS}/current", headers=bearer(owner)
    )
    assert response.status_code == 200, response.text
    return response.json()


async def _simulate(
    harness: AppHarness,
    admin: dict,
    company_id: uuid.UUID,
    action: str,
    *,
    grace_days_offset: int = 0,
) -> dict:
    response = await harness.client.post(
        f"{SUPER}/companies/{company_id}/simulate-billing",
        json={"action": action, "grace_days_offset": grace_days_offset},
        headers=bearer(admin),
    )
    assert response.status_code == 200, response.text
    return response.json()["subscription"]


async def _notification_types(harness: AppHarness, owner: dict) -> list[str]:
    response = await harness.client.get(NOTIFICATIONS, headers=bearer(owner))
    assert response.status_code == 200, response.text
    return [item["type"] for item in response.json()["items"]]


async def _office_count(harness: AppHarness, company_id: uuid.UUID) -> int:
    async with harness.maker() as session:
        rows = await session.scalars(
            select(Office).where(Office.company_id == company_id)
        )
        return len(list(rows))


async def _soft_lock_from_usage(harness: AppHarness, company_id: uuid.UUID) -> bool:
    async with harness.maker() as session:
        locked = await EntitlementService(session).evaluate_soft_lock(company_id)
        await session.commit()
    return locked


def _emails(harness: AppHarness, subject: str, to: str) -> list[dict[str, str]]:
    return [
        mail
        for mail in harness.email.sent
        if mail["subject"] == subject and mail["to"] == to
    ]


async def _super_admin(harness: AppHarness) -> dict:
    admin = await create_super_admin(harness.maker)
    return await login(harness.client, email=admin.email)


# --------------------------------------------------------------------------- #
# AC-06: quota limit -> upgrade -> quota opens up
# --------------------------------------------------------------------------- #


async def test_ac06_free_quota_is_released_by_upgrade(
    app_harness: AppHarness,
) -> None:
    harness = app_harness
    _, owner = await register_owner(harness)

    blocked = await _add_office(harness, owner, "BR1")
    assert blocked.status_code == 403, blocked.text
    error = blocked.json()["error"]
    assert error["code"] == "OFFICE_QUOTA_EXCEEDED"
    assert error["details"]["limit"] == 1
    assert error["details"]["upgrade_required"] is True

    result = await _upgrade(harness, owner, "pro")
    assert result["subscription"]["plan"]["code"] == "pro"
    assert result["subscription"]["soft_locked"] is False

    state = await _current(harness, owner)
    offices = next(item for item in state["usage"] if item["resource"] == "offices")
    assert offices["limit"] == 5
    assert offices["exceeded"] is False

    # Pro opens four more offices; the sixth hits the new ceiling.
    for number in range(2, 6):
        created = await _add_office(harness, owner, f"BR{number}")
        assert created.status_code == 201, created.text
    sixth = await _add_office(harness, owner, "BR6")
    assert sixth.status_code == 403, sixth.text
    assert sixth.json()["error"]["code"] == "OFFICE_QUOTA_EXCEEDED"
    assert sixth.json()["error"]["details"]["limit"] == 5

    assert "payment_succeeded" in await _notification_types(harness, owner)


async def test_ac06_failed_payment_keeps_quota_closed(
    app_harness: AppHarness,
) -> None:
    harness = app_harness
    _, owner = await register_owner(harness)

    checkout = await harness.client.post(
        f"{SUBSCRIPTIONS}/checkout",
        json={"plan_code": "pro"},
        headers=bearer(owner),
    )
    assert checkout.status_code == 201, checkout.text
    failed = await harness.client.post(
        f"{SUBSCRIPTIONS}/simulate-callback",
        json={"invoice_id": checkout.json()["invoice"]["id"], "outcome": "failed"},
        headers=bearer(owner),
    )
    assert failed.status_code == 200, failed.text

    still_blocked = await _add_office(harness, owner, "BR1")
    assert still_blocked.status_code == 403, still_blocked.text
    assert still_blocked.json()["error"]["code"] == "OFFICE_QUOTA_EXCEEDED"
    assert (await _current(harness, owner))["plan"]["code"] == "free"
    assert "payment_failed" in await _notification_types(harness, owner)


async def test_ac06_upgrade_releases_soft_lock(app_harness: AppHarness) -> None:
    harness = app_harness
    _, owner = await register_owner(harness)
    company_id = _company_id(owner)

    # Over the Free office quota (e.g. left over from a previous paid period).
    for number in range(1, 3):
        await create_office(
            harness.maker,
            company_id=company_id,
            name=f"Kantor Lama {number}",
            code=f"OLD{number}",
        )
    assert await _soft_lock_from_usage(harness, company_id) is True

    locked = await _add_office(harness, owner, "NEW1")
    assert locked.status_code == 403, locked.text
    assert locked.json()["error"]["code"] == "SUBSCRIPTION_SOFT_LOCKED"
    assert (await _current(harness, owner))["soft_locked"] is True

    result = await _upgrade(harness, owner, "pro")
    assert result["subscription"]["soft_locked"] is False
    assert (await _current(harness, owner))["soft_locked"] is False

    created = await _add_office(harness, owner, "NEW1")
    assert created.status_code == 201, created.text
    assert await _office_count(harness, company_id) == 4


# --------------------------------------------------------------------------- #
# AC-07: downgrade beyond quota, Soft Lock, Grace Period, notifications
# --------------------------------------------------------------------------- #


async def test_ac07_downgrade_over_quota_soft_locks_without_deleting_data(
    app_harness: AppHarness,
) -> None:
    harness = app_harness
    _, owner = await register_owner(harness)
    company_id = _company_id(owner)
    admin = await _super_admin(harness)
    await _upgrade(harness, owner, "pro")
    for number in range(2, 4):
        created = await _add_office(harness, owner, f"BR{number}")
        assert created.status_code == 201, created.text

    scheduled = await harness.client.post(
        f"{SUBSCRIPTIONS}/downgrade",
        json={"plan_code": "free"},
        headers=bearer(owner),
    )
    assert scheduled.status_code == 200, scheduled.text
    assert scheduled.json()["plan"]["code"] == "pro"
    assert scheduled.json()["soft_locked"] is False

    state = await _simulate(harness, admin, company_id, "apply_pending_downgrade")
    assert state["plan"]["code"] == "free"
    assert state["soft_locked"] is True
    assert state["pending_downgrade_plan"] is None

    # Nothing was deleted; the tenant simply cannot create more.
    assert await _office_count(harness, company_id) == 3
    quota = await harness.client.get(f"{OFFICES}/quota", headers=bearer(owner))
    assert quota.status_code == 200, quota.text
    assert quota.json()["active_offices"] == 3
    assert quota.json()["soft_locked"] is True

    blocked = await _add_office(harness, owner, "BR4")
    assert blocked.status_code == 403, blocked.text
    assert blocked.json()["error"]["code"] == "SUBSCRIPTION_SOFT_LOCKED"

    # Existing data stays readable while locked.
    listing = await harness.client.get(OFFICES, headers=bearer(owner))
    assert listing.status_code == 200, listing.text
    assert len(listing.json()) == 3

    assert "subscription_downgraded" in await _notification_types(harness, owner)

    # Upgrading again lifts the lock and the data is still there.
    await _upgrade(harness, owner, "pro")
    assert (await _current(harness, owner))["soft_locked"] is False
    assert (await _add_office(harness, owner, "BR4")).status_code == 201


async def test_ac07_downgrade_within_quota_does_not_soft_lock(
    app_harness: AppHarness,
) -> None:
    harness = app_harness
    _, owner = await register_owner(harness)
    company_id = _company_id(owner)
    admin = await _super_admin(harness)
    await _upgrade(harness, owner, "pro")

    scheduled = await harness.client.post(
        f"{SUBSCRIPTIONS}/downgrade",
        json={"plan_code": "free"},
        headers=bearer(owner),
    )
    assert scheduled.status_code == 200, scheduled.text

    state = await _simulate(harness, admin, company_id, "apply_pending_downgrade")
    assert state["plan"]["code"] == "free"
    assert state["soft_locked"] is False


async def test_ac07_past_due_grace_period_is_seven_days_and_keeps_entitlements(
    app_harness: AppHarness,
) -> None:
    harness = app_harness
    _, owner = await register_owner(harness)
    company_id = _company_id(owner)
    admin = await _super_admin(harness)
    await _upgrade(harness, owner, "pro")
    owner_email = owner["user"]["email"]

    before = datetime.now(UTC)
    state = await _simulate(harness, admin, company_id, "advance_to_past_due")
    after = datetime.now(UTC)

    assert state["status"] == "past_due"
    assert state["plan"]["code"] == "pro"
    assert state["soft_locked"] is False
    deadline = datetime.fromisoformat(state["grace_period_ends_at"])
    assert (
        before + timedelta(days=7) - timedelta(seconds=1)
        <= deadline
        <= after + timedelta(days=7) + timedelta(seconds=1)
    )

    # Inside the Grace Period every Pro entitlement still works.
    created = await _add_office(harness, owner, "BR2")
    assert created.status_code == 201, created.text

    # A worker run before the deadline is a no-op.
    still_grace = await _simulate(
        harness, admin, company_id, "expire_grace_period", grace_days_offset=1
    )
    assert still_grace["status"] == "past_due"
    assert still_grace["plan"]["code"] == "pro"

    # In-app inbox + email (Pro includes email_alerts).
    assert "subscription_past_due" in await _notification_types(harness, owner)
    assert len(_emails(harness, PAST_DUE_SUBJECT, owner_email)) == 1


async def test_ac07_grace_expiry_downgrades_and_soft_locks_over_quota_company(
    app_harness: AppHarness,
) -> None:
    harness = app_harness
    _, owner = await register_owner(harness)
    company_id = _company_id(owner)
    admin = await _super_admin(harness)
    await _upgrade(harness, owner, "pro")
    for number in range(2, 4):
        created = await _add_office(harness, owner, f"BR{number}")
        assert created.status_code == 201, created.text
    owner_email = owner["user"]["email"]

    await _simulate(harness, admin, company_id, "advance_to_past_due")
    expired = await _simulate(harness, admin, company_id, "expire_grace_period")

    assert expired["status"] == "active"
    assert expired["plan"]["code"] == "free"
    assert expired["grace_period_ends_at"] is None
    assert expired["soft_locked"] is True
    assert await _office_count(harness, company_id) == 3

    blocked = await _add_office(harness, owner, "BR4")
    assert blocked.status_code == 403, blocked.text
    assert blocked.json()["error"]["code"] == "SUBSCRIPTION_SOFT_LOCKED"

    types = await _notification_types(harness, owner)
    assert "subscription_past_due" in types
    assert "subscription_downgraded" in types

    # Email follows the entitlement: sent while on Pro, withheld once on Free.
    assert len(_emails(harness, PAST_DUE_SUBJECT, owner_email)) == 1
    assert _emails(harness, DOWNGRADED_SUBJECT, owner_email) == []

    row = await _subscription_row(harness, company_id)
    assert row.soft_locked is True
    assert row.pending_downgrade_plan_id is None


async def test_ac07_paying_during_grace_period_avoids_downgrade(
    app_harness: AppHarness,
) -> None:
    harness = app_harness
    _, owner = await register_owner(harness)
    company_id = _company_id(owner)
    admin = await _super_admin(harness)
    await _upgrade(harness, owner, "pro")

    await _simulate(harness, admin, company_id, "advance_to_past_due")
    renewed = await _simulate(harness, admin, company_id, "renew_period")

    assert renewed["status"] == "active"
    assert renewed["plan"]["code"] == "pro"
    assert renewed["grace_period_ends_at"] is None
    assert renewed["soft_locked"] is False

    row = await _subscription_row(harness, company_id)
    assert row.status == "active"
    assert row.grace_period_ends_at is None


async def _subscription_row(
    harness: AppHarness, company_id: uuid.UUID
) -> Subscription:
    async with harness.maker() as session:
        subscription = await session.scalar(
            select(Subscription).where(Subscription.company_id == company_id)
        )
    assert subscription is not None
    return subscription


# --------------------------------------------------------------------------- #
# Super Admin RBAC
# --------------------------------------------------------------------------- #


async def test_super_admin_routes_reject_tenant_roles_and_admit_super_admin(
    app_harness: AppHarness,
) -> None:
    harness = app_harness
    _, owner = await register_owner(harness)
    company_id = _company_id(owner)
    company_admin = await create_user(
        harness.maker, company_id=company_id, role=UserRole.COMPANY_ADMIN
    )
    admin_session = await login(harness.client, email=company_admin.email)
    plan_id = uuid.uuid4()

    requests = [
        ("GET", f"{SUPER}/companies", None),
        ("GET", f"{SUPER}/companies/{company_id}", None),
        ("PATCH", f"{SUPER}/companies/{company_id}/status", {"status": "suspended"}),
        (
            "PATCH",
            f"{SUPER}/companies/{company_id}/subscription",
            {"soft_locked": False},
        ),
        (
            "POST",
            f"{SUPER}/companies/{company_id}/simulate-billing",
            {"action": "renew_period"},
        ),
        ("GET", f"{SUPER}/plans", None),
        ("PATCH", f"{SUPER}/plans/{plan_id}", {"max_offices": 3}),
    ]
    for session in (owner, admin_session):
        for method, url, body in requests:
            response = await harness.client.request(
                method, url, json=body, headers=bearer(session)
            )
            assert response.status_code == 403, (method, url, response.text)
            assert response.json()["error"]["code"] == "ROLE_FORBIDDEN"

    unauthenticated = await harness.client.get(f"{SUPER}/companies")
    assert unauthenticated.status_code == 401

    admin = await _super_admin(harness)
    allowed = await harness.client.get(f"{SUPER}/companies", headers=bearer(admin))
    assert allowed.status_code == 200, allowed.text
    assert allowed.json()["total"] == 1
    plans = await harness.client.get(f"{SUPER}/plans", headers=bearer(admin))
    assert plans.status_code == 200, plans.text
    assert {plan["code"] for plan in plans.json()} >= {"free", "pro", "enterprise"}

    # The tenant was untouched by the rejected calls.
    assert (await _current(harness, owner))["plan"]["code"] == "free"
