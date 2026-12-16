"""Super Admin console endpoints and billing notification wiring (task 3.1).

Live scenarios on the scratch PostgreSQL database (skipped without
``TEST_MIGRATION_DATABASE_URL``):

- only ``super_admin`` may read/mutate tenants; tenant roles get ``403``;
- the tenant list supports search plus status/plan filters and pagination;
- detail exposes metadata/subscription/invoices but no operational data;
- suspend/reactivate flips ``companies.status`` and blocks the tenant;
- plan/status/Soft Lock overrides persist and recompute Soft Lock from usage;
- the testing accelerator drives past_due, grace expiry, renewal, and the
  scheduled downgrade through the real billing state machine;
- billing events land in the module 03 inbox through the core dispatcher.
"""

from __future__ import annotations

import uuid

from sqlalchemy import select

from app.db.models import Subscription
from tests.support import (
    API,
    AppHarness,
    bearer,
    create_super_admin,
    login,
    register_owner,
)

SUPER = f"{API}/super-admin"
SUBSCRIPTIONS = f"{API}/subscriptions"
NOTIFICATIONS = f"{API}/notifications"


async def _super_admin_session(harness: AppHarness) -> dict:
    admin = await create_super_admin(harness.maker)
    return await login(harness.client, email=admin.email)


async def _company_id(owner: dict) -> uuid.UUID:
    return uuid.UUID(owner["user"]["company_id"])


async def _upgrade_to_pro(harness: AppHarness, owner: dict) -> dict:
    checkout = await harness.client.post(
        f"{SUBSCRIPTIONS}/checkout",
        json={"plan_code": "pro"},
        headers=bearer(owner),
    )
    assert checkout.status_code == 201, checkout.text
    invoice_id = checkout.json()["invoice"]["id"]
    paid = await harness.client.post(
        f"{SUBSCRIPTIONS}/simulate-callback",
        json={"invoice_id": invoice_id, "outcome": "success"},
        headers=bearer(owner),
    )
    assert paid.status_code == 200, paid.text
    return paid.json()


async def _notification_types(harness: AppHarness, owner: dict) -> list[str]:
    response = await harness.client.get(NOTIFICATIONS, headers=bearer(owner))
    assert response.status_code == 200, response.text
    return [item["type"] for item in response.json()["items"]]


async def _subscription_row(harness: AppHarness, company_id: uuid.UUID) -> Subscription:
    async with harness.maker() as session:
        subscription = await session.scalar(
            select(Subscription).where(Subscription.company_id == company_id)
        )
        assert subscription is not None
        return subscription


async def test_only_super_admin_may_use_the_console(
    app_harness: AppHarness,
) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = await _company_id(owner)

    forbidden = [
        await harness.client.get(f"{SUPER}/companies", headers=bearer(owner)),
        await harness.client.get(f"{SUPER}/companies/{company_id}", headers=bearer(owner)),
        await harness.client.patch(
            f"{SUPER}/companies/{company_id}/status",
            json={"status": "suspended"},
            headers=bearer(owner),
        ),
        await harness.client.get(f"{SUPER}/plans", headers=bearer(owner)),
    ]
    for response in forbidden:
        assert response.status_code == 403, response.text
        assert response.json()["error"]["code"] == "ROLE_FORBIDDEN"

    admin = await _super_admin_session(harness)
    allowed = await harness.client.get(f"{SUPER}/companies", headers=bearer(admin))
    assert allowed.status_code == 200, allowed.text


async def test_list_supports_search_status_and_plan_filters(
    app_harness: AppHarness,
) -> None:
    harness = app_harness
    _payload, pro_owner = await register_owner(
        harness, company_name="PT Sinar Pro", office_code="SINAR"
    )
    _payload, free_owner = await register_owner(
        harness, company_name="PT Bumi Free", office_code="BUMI"
    )
    await _upgrade_to_pro(harness, pro_owner)
    admin = await _super_admin_session(harness)

    listing = await harness.client.get(f"{SUPER}/companies", headers=bearer(admin))
    assert listing.status_code == 200, listing.text
    body = listing.json()
    assert body["total"] == 2
    assert body["limit"] == 20 and body["offset"] == 0
    by_name = {item["name"]: item for item in body["items"]}
    assert by_name["PT Sinar Pro"]["plan_code"] == "pro"
    assert by_name["PT Sinar Pro"]["subscription_status"] == "active"
    assert by_name["PT Sinar Pro"]["soft_locked"] is False
    assert by_name["PT Bumi Free"]["plan_code"] == "free"

    searched = await harness.client.get(
        f"{SUPER}/companies", params={"search": "sinar"}, headers=bearer(admin)
    )
    assert searched.status_code == 200, searched.text
    assert [item["name"] for item in searched.json()["items"]] == ["PT Sinar Pro"]

    pro_only = await harness.client.get(
        f"{SUPER}/companies", params={"plan_code": "pro"}, headers=bearer(admin)
    )
    assert [item["email"] for item in pro_only.json()["items"]] == [pro_owner["user"]["email"]]

    page = await harness.client.get(
        f"{SUPER}/companies",
        params={"limit": 1, "offset": 0},
        headers=bearer(admin),
    )
    assert page.status_code == 200, page.text
    assert page.json()["total"] == 2
    assert len(page.json()["items"]) == 1


async def test_detail_returns_metadata_and_invoices_only(
    app_harness: AppHarness,
) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = await _company_id(owner)
    await _upgrade_to_pro(harness, owner)
    admin = await _super_admin_session(harness)

    response = await harness.client.get(f"{SUPER}/companies/{company_id}", headers=bearer(admin))
    assert response.status_code == 200, response.text
    body = response.json()
    assert set(body) == {"company", "subscription", "recent_invoices"}
    assert body["company"]["id"] == str(company_id)
    assert set(body["company"]) == {"id", "name", "email", "phone", "address", "status"}
    assert body["subscription"]["plan"]["code"] == "pro"
    assert body["subscription"]["usage"][0]["resource"] == "offices"
    assert len(body["recent_invoices"]) == 1
    assert body["recent_invoices"][0]["status"] == "paid"

    missing = await harness.client.get(f"{SUPER}/companies/{uuid.uuid4()}", headers=bearer(admin))
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "COMPANY_NOT_FOUND"


async def test_suspend_blocks_tenant_and_reactivate_restores_access(
    app_harness: AppHarness,
) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = await _company_id(owner)
    admin = await _super_admin_session(harness)

    suspended = await harness.client.patch(
        f"{SUPER}/companies/{company_id}/status",
        json={"status": "suspended"},
        headers=bearer(admin),
    )
    assert suspended.status_code == 200, suspended.text
    assert suspended.json()["status"] == "suspended"

    blocked = await harness.client.get(f"{API}/company", headers=bearer(owner))
    assert blocked.status_code == 401
    assert blocked.json()["error"]["code"] == "COMPANY_INACTIVE"

    active = await harness.client.patch(
        f"{SUPER}/companies/{company_id}/status",
        json={"status": "active"},
        headers=bearer(admin),
    )
    assert active.status_code == 200, active.text
    restored = await harness.client.get(f"{API}/company", headers=bearer(owner))
    assert restored.status_code == 200, restored.text


async def test_subscription_override_updates_plan_status_and_soft_lock(
    app_harness: AppHarness,
) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = await _company_id(owner)
    admin = await _super_admin_session(harness)

    overridden = await harness.client.patch(
        f"{SUPER}/companies/{company_id}/subscription",
        json={
            "plan_code": "enterprise",
            "status": "past_due",
            "extend_days": 10,
            "soft_locked": True,
        },
        headers=bearer(admin),
    )
    assert overridden.status_code == 200, overridden.text
    state = overridden.json()["subscription"]
    assert state["plan"]["code"] == "enterprise"
    assert state["status"] == "past_due"
    assert state["soft_locked"] is True
    assert state["current_period_end"] is not None

    cleared = await harness.client.patch(
        f"{SUPER}/companies/{company_id}/subscription",
        json={"soft_locked": False},
        headers=bearer(admin),
    )
    assert cleared.status_code == 200, cleared.text
    assert cleared.json()["subscription"]["soft_locked"] is False

    row = await _subscription_row(harness, company_id)
    assert row.status == "past_due"
    assert row.soft_locked is False


async def test_simulation_accelerates_grace_period_and_downgrade(
    app_harness: AppHarness,
) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = await _company_id(owner)
    admin = await _super_admin_session(harness)
    await _upgrade_to_pro(harness, owner)

    past_due = await harness.client.post(
        f"{SUPER}/companies/{company_id}/simulate-billing",
        json={"action": "advance_to_past_due", "grace_days_offset": 0},
        headers=bearer(admin),
    )
    assert past_due.status_code == 200, past_due.text
    state = past_due.json()["subscription"]
    assert state["status"] == "past_due"
    assert state["plan"]["code"] == "pro"
    assert state["grace_period_ends_at"] is not None
    assert "subscription_past_due" in await _notification_types(harness, owner)

    expired = await harness.client.post(
        f"{SUPER}/companies/{company_id}/simulate-billing",
        json={"action": "expire_grace_period", "grace_days_offset": 0},
        headers=bearer(admin),
    )
    assert expired.status_code == 200, expired.text
    state = expired.json()["subscription"]
    assert state["status"] == "active"
    assert state["plan"]["code"] == "free"
    assert state["grace_period_ends_at"] is None
    assert "subscription_downgraded" in await _notification_types(harness, owner)


async def test_simulation_renews_and_applies_pending_downgrade(
    app_harness: AppHarness,
) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = await _company_id(owner)
    admin = await _super_admin_session(harness)
    await _upgrade_to_pro(harness, owner)

    renewed = await harness.client.post(
        f"{SUPER}/companies/{company_id}/simulate-billing",
        json={"action": "renew_period"},
        headers=bearer(admin),
    )
    assert renewed.status_code == 200, renewed.text
    state = renewed.json()["subscription"]
    assert state["status"] == "active"
    assert state["plan"]["code"] == "pro"
    assert state["current_period_end"] is not None

    scheduled = await harness.client.post(
        f"{SUBSCRIPTIONS}/downgrade",
        json={"plan_code": "free"},
        headers=bearer(owner),
    )
    assert scheduled.status_code == 200, scheduled.text
    assert scheduled.json()["pending_downgrade_plan"]["code"] == "free"

    applied = await harness.client.post(
        f"{SUPER}/companies/{company_id}/simulate-billing",
        json={"action": "apply_pending_downgrade"},
        headers=bearer(admin),
    )
    assert applied.status_code == 200, applied.text
    assert applied.json()["subscription"]["plan"]["code"] == "free"
    assert applied.json()["subscription"]["pending_downgrade_plan"] is None

    no_pending = await harness.client.post(
        f"{SUPER}/companies/{company_id}/simulate-billing",
        json={"action": "apply_pending_downgrade"},
        headers=bearer(admin),
    )
    assert no_pending.status_code == 409
    assert no_pending.json()["error"]["code"] == "NO_PENDING_DOWNGRADE"


async def test_payment_callback_emits_billing_notification(
    app_harness: AppHarness,
) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)

    await _upgrade_to_pro(harness, owner)

    assert "payment_succeeded" in await _notification_types(harness, owner)


async def test_plan_update_changes_limits_and_flags(
    app_harness: AppHarness,
) -> None:
    harness = app_harness
    admin = await _super_admin_session(harness)

    plans = await harness.client.get(f"{SUPER}/plans", headers=bearer(admin))
    assert plans.status_code == 200, plans.text
    pro = next(plan for plan in plans.json() if plan["code"] == "pro")

    updated = await harness.client.patch(
        f"{SUPER}/plans/{pro['id']}",
        json={
            "max_offices": 7,
            "max_assets": 750,
            "price_monthly": "179000.00",
            "inter_office_borrowing": False,
            "is_active": True,
        },
        headers=bearer(admin),
    )
    assert updated.status_code == 200, updated.text
    body = updated.json()
    assert body["max_offices"] == 7
    assert body["max_assets"] == 750
    assert body["price_monthly"] == "179000.00"
    assert body["inter_office_borrowing"] is False

    missing = await harness.client.patch(
        f"{SUPER}/plans/{uuid.uuid4()}",
        json={"max_offices": 3},
        headers=bearer(admin),
    )
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "PLAN_NOT_FOUND"
