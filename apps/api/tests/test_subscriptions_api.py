"""Subscription endpoints, billing simulator, and RBAC (module 04, task 2.3).

Live scenarios on the scratch PostgreSQL database (skipped without
``TEST_MIGRATION_DATABASE_URL``):

- the three tiers are listed with quotas and paid flags;
- checkout creates a pending invoice without changing the plan;
- a simulated success pays the invoice, activates the plan, and starts a
  30-day period; a failure leaves the plan untouched;
- downgrade/cancel are scheduled for period end and only owner roles mutate;
- invoice history is paginated.
"""

from __future__ import annotations

import uuid
from datetime import timedelta

from sqlalchemy import select

from app.db.models import Subscription, UserRole
from tests.support import (
    API,
    AppHarness,
    bearer,
    create_user,
    login,
    register_owner,
)

SUBSCRIPTIONS = f"{API}/subscriptions"


def _quota(body: dict, resource: str) -> dict:
    return next(item for item in body["usage"] if item["resource"] == resource)


async def _company_id(body: dict) -> uuid.UUID:
    return uuid.UUID(body["user"]["company_id"])


async def _create_admin(harness: AppHarness, *, company_id: uuid.UUID) -> dict:
    admin = await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.COMPANY_ADMIN,
        name="Admin Perusahaan",
    )
    return await login(harness.client, email=admin.email)


async def _upgrade(harness: AppHarness, owner: dict, plan_code: str = "pro") -> dict:
    response = await harness.client.post(
        f"{SUBSCRIPTIONS}/checkout",
        json={"plan_code": plan_code},
        headers=bearer(owner),
    )
    assert response.status_code == 201, response.text
    invoice_id = response.json()["invoice"]["id"]
    paid = await harness.client.post(
        f"{SUBSCRIPTIONS}/simulate-callback",
        json={"invoice_id": invoice_id, "outcome": "success"},
        headers=bearer(owner),
    )
    assert paid.status_code == 200, paid.text
    assert paid.json()["applied"] is True
    return paid.json()


async def test_plans_and_current_subscription_are_readable(
    app_harness: AppHarness,
) -> None:
    _, owner = await register_owner(app_harness)

    plans = await app_harness.client.get(
        f"{SUBSCRIPTIONS}/plans", headers=bearer(owner)
    )
    assert plans.status_code == 200, plans.text
    body = plans.json()
    assert [plan["code"] for plan in body] == ["free", "pro", "enterprise"]
    free, pro, enterprise = body
    assert (free["max_offices"], free["max_assets"], free["max_users"]) == (1, 25, 3)
    assert (pro["max_offices"], pro["max_assets"], pro["max_users"]) == (5, 500, 25)
    assert enterprise["max_offices_unlimited"] is True
    assert free["inter_office_borrowing"] is False
    assert pro["inter_office_borrowing"] is True

    current = await app_harness.client.get(
        f"{SUBSCRIPTIONS}/current", headers=bearer(owner)
    )
    assert current.status_code == 200, current.text
    state = current.json()
    assert state["plan"]["code"] == "free"
    assert state["soft_locked"] is False
    assert state["pending_downgrade_plan"] is None
    assert state["cancel_at_period_end"] is False
    assert _quota(state, "offices") == {
        "resource": "offices",
        "used": 1,
        "limit": 1,
        "remaining": 0,
        "unlimited": False,
        "exceeded": False,
    }
    assert _quota(state, "users")["limit"] == 3
    assert _quota(state, "assets")["used"] == 0


async def test_checkout_success_activates_plan_and_records_invoice(
    app_harness: AppHarness,
) -> None:
    _, owner = await register_owner(app_harness)
    company_id = await _company_id(owner)

    checkout = await app_harness.client.post(
        f"{SUBSCRIPTIONS}/checkout",
        json={"plan_code": "pro"},
        headers=bearer(owner),
    )
    assert checkout.status_code == 201, checkout.text
    payload = checkout.json()
    invoice = payload["invoice"]
    assert invoice["status"] == "pending"
    assert invoice["plan_code"] == "pro"
    assert invoice["amount"] == "149000.00"
    assert invoice["external_reference"] == f"SIM-{uuid.UUID(invoice['id']).hex.upper()}"
    assert payload["checkout"]["provider"] == "internal_simulator"

    # The plan is not activated by checkout alone.
    still_free = await app_harness.client.get(
        f"{SUBSCRIPTIONS}/current", headers=bearer(owner)
    )
    assert still_free.json()["plan"]["code"] == "free"

    paid = await app_harness.client.post(
        f"{SUBSCRIPTIONS}/simulate-callback",
        json={"invoice_id": invoice["id"], "outcome": "success"},
        headers=bearer(owner),
    )
    assert paid.status_code == 200, paid.text
    paid_body = paid.json()
    assert paid_body["applied"] is True
    assert paid_body["invoice"]["status"] == "paid"
    assert paid_body["invoice"]["paid_at"] is not None
    assert paid_body["subscription"]["plan"]["code"] == "pro"
    assert paid_body["subscription"]["status"] == "active"
    assert paid_body["subscription"]["soft_locked"] is False
    assert paid_body["subscription"]["pending_downgrade_plan"] is None

    async with app_harness.maker() as session:
        subscription = await session.scalar(
            select(Subscription).where(Subscription.company_id == company_id)
        )
    assert subscription is not None
    assert subscription.current_period_start is not None
    assert subscription.current_period_end is not None
    period = subscription.current_period_end - subscription.current_period_start
    assert period == timedelta(days=30)

    history = await app_harness.client.get(
        f"{SUBSCRIPTIONS}/invoices", headers=bearer(owner)
    )
    assert history.status_code == 200, history.text
    assert history.json()["total"] == 1
    assert history.json()["items"][0]["status"] == "paid"


async def test_failed_callback_keeps_plan_and_is_idempotent(
    app_harness: AppHarness,
) -> None:
    _, owner = await register_owner(app_harness)

    checkout = await app_harness.client.post(
        f"{SUBSCRIPTIONS}/checkout",
        json={"plan_code": "pro"},
        headers=bearer(owner),
    )
    assert checkout.status_code == 201, checkout.text
    invoice_id = checkout.json()["invoice"]["id"]

    failed = await app_harness.client.post(
        f"{SUBSCRIPTIONS}/simulate-callback",
        json={"invoice_id": invoice_id, "outcome": "failed"},
        headers=bearer(owner),
    )
    assert failed.status_code == 200, failed.text
    assert failed.json()["applied"] is True
    assert failed.json()["invoice"]["status"] == "failed"
    assert failed.json()["subscription"]["plan"]["code"] == "free"

    replay = await app_harness.client.post(
        f"{SUBSCRIPTIONS}/simulate-callback",
        json={"invoice_id": invoice_id, "outcome": "failed"},
        headers=bearer(owner),
    )
    assert replay.status_code == 200, replay.text
    assert replay.json()["applied"] is False
    assert replay.json()["invoice"]["status"] == "failed"

    conflict = await app_harness.client.post(
        f"{SUBSCRIPTIONS}/simulate-callback",
        json={"invoice_id": invoice_id, "outcome": "success"},
        headers=bearer(owner),
    )
    assert conflict.status_code == 409, conflict.text
    assert conflict.json()["error"]["code"] == "INVOICE_NOT_PENDING"


async def test_downgrade_and_cancel_are_scheduled_for_period_end(
    app_harness: AppHarness,
) -> None:
    _, owner = await register_owner(app_harness)
    await _upgrade(app_harness, owner, "enterprise")

    downgrade = await app_harness.client.post(
        f"{SUBSCRIPTIONS}/downgrade",
        json={"plan_code": "pro"},
        headers=bearer(owner),
    )
    assert downgrade.status_code == 200, downgrade.text
    state = downgrade.json()
    assert state["plan"]["code"] == "enterprise"
    assert state["pending_downgrade_plan"]["code"] == "pro"
    assert state["cancel_at_period_end"] is False

    cancel = await app_harness.client.post(
        f"{SUBSCRIPTIONS}/cancel", headers=bearer(owner)
    )
    assert cancel.status_code == 200, cancel.text
    cancelled = cancel.json()
    assert cancelled["plan"]["code"] == "enterprise"
    assert cancelled["pending_downgrade_plan"]["code"] == "free"
    assert cancelled["cancel_at_period_end"] is True

    # The paid entitlements stay until the job in task 2.4 applies the change.
    current = await app_harness.client.get(
        f"{SUBSCRIPTIONS}/current", headers=bearer(owner)
    )
    assert current.json()["plan"]["code"] == "enterprise"


async def test_only_owner_can_mutate_billing_and_reads_are_allowed(
    app_harness: AppHarness,
) -> None:
    _, owner = await register_owner(app_harness)
    company_id = await _company_id(owner)
    admin = await _create_admin(app_harness, company_id=company_id)

    # company_admin reads plans, current state, and invoices.
    for path in ("/plans", "/current", "/invoices"):
        response = await app_harness.client.get(
            f"{SUBSCRIPTIONS}{path}", headers=bearer(admin)
        )
        assert response.status_code == 200, (path, response.text)

    # ... but cannot start checkout, simulate, downgrade, or cancel.
    for path, body in (
        ("/checkout", {"plan_code": "pro"}),
        ("/downgrade", {"plan_code": "free"}),
        (
            "/simulate-callback",
            {"invoice_id": str(uuid.uuid4()), "outcome": "success"},
        ),
        ("/cancel", None),
    ):
        response = await app_harness.client.post(
            f"{SUBSCRIPTIONS}{path}", json=body, headers=bearer(admin)
        )
        assert response.status_code == 403, (path, response.text)
        assert response.json()["error"]["code"] == "ROLE_FORBIDDEN"

    # A non-owner cannot see another tenant's invoice either.
    hidden = await app_harness.client.post(
        f"{SUBSCRIPTIONS}/simulate-callback",
        json={"invoice_id": str(uuid.uuid4()), "outcome": "success"},
        headers=bearer(admin),
    )
    assert hidden.status_code == 403


async def test_checkout_and_downgrade_validation(app_harness: AppHarness) -> None:
    _, owner = await register_owner(app_harness)

    same_plan = await app_harness.client.post(
        f"{SUBSCRIPTIONS}/checkout",
        json={"plan_code": "free"},
        headers=bearer(owner),
    )
    assert same_plan.status_code == 409, same_plan.text
    assert same_plan.json()["error"]["code"] == "PLAN_UNCHANGED"

    # Free has no period end yet, so a downgrade is nonsensical.
    downgrade = await app_harness.client.post(
        f"{SUBSCRIPTIONS}/downgrade",
        json={"plan_code": "pro"},
        headers=bearer(owner),
    )
    assert downgrade.status_code == 422, downgrade.text
    assert downgrade.json()["error"]["code"] == "NOT_A_DOWNGRADE"

    invalid = await app_harness.client.post(
        f"{SUBSCRIPTIONS}/checkout",
        json={"plan_code": "platinum"},
        headers=bearer(owner),
    )
    assert invalid.status_code == 422, invalid.text


async def test_invoice_history_is_paginated(app_harness: AppHarness) -> None:
    _, owner = await register_owner(app_harness)
    await _upgrade(app_harness, owner, "pro")

    second = await app_harness.client.post(
        f"{SUBSCRIPTIONS}/checkout",
        json={"plan_code": "enterprise"},
        headers=bearer(owner),
    )
    assert second.status_code == 201, second.text
    await app_harness.client.post(
        f"{SUBSCRIPTIONS}/simulate-callback",
        json={"invoice_id": second.json()["invoice"]["id"], "outcome": "success"},
        headers=bearer(owner),
    )

    first_page = await app_harness.client.get(
        f"{SUBSCRIPTIONS}/invoices?limit=1&offset=0", headers=bearer(owner)
    )
    second_page = await app_harness.client.get(
        f"{SUBSCRIPTIONS}/invoices?limit=1&offset=1", headers=bearer(owner)
    )
    assert first_page.status_code == 200, first_page.text
    assert first_page.json()["total"] == 2
    assert first_page.json()["limit"] == 1
    assert len(first_page.json()["items"]) == 1
    assert first_page.json()["items"][0]["plan_code"] == "enterprise"
    assert len(second_page.json()["items"]) == 1
    assert second_page.json()["items"][0]["plan_code"] == "pro"

    too_large = await app_harness.client.get(
        f"{SUBSCRIPTIONS}/invoices?limit=101", headers=bearer(owner)
    )
    assert too_large.status_code == 422
