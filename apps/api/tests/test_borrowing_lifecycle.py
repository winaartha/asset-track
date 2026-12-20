"""Integration tests for borrowing lifecycle job and dev trigger (module 08, task 2.6)."""

from __future__ import annotations

from datetime import date, timedelta
from uuid import UUID

import pytest

from app.core.config import get_settings
from app.db.models import UserRole
from tests.support import (
    API,
    AppHarness,
    bearer,
    create_office,
    create_user,
    login,
    register_owner,
    set_subscription_plan,
)

BORROWINGS = f"{API}/borrowings"
ASSETS = f"{API}/assets"
NOTIFICATIONS = f"{API}/notifications"


async def _setup(harness: AppHarness):
    _, owner = await register_owner(harness, office_name="Kantor Bali", office_code="BAL")
    company_id = UUID(owner["user"]["company_id"])
    await set_subscription_plan(harness.maker, company_id=company_id, plan_code="pro")
    offices = (await harness.client.get(f"{API}/offices", headers=bearer(owner))).json()
    bali = UUID(offices[0]["id"])
    jakarta = (
        await create_office(harness.maker, company_id=company_id, name="Kantor Jakarta", code="JKT")
    ).id
    cat_id = UUID(
        (await harness.client.get(f"{API}/company/categories", headers=bearer(owner))).json()[0][
            "id"
        ]
    )
    admin_bali = await create_user(
        harness.maker, company_id=company_id, office_id=bali, role=UserRole.OFFICE_ADMIN
    )
    admin_jkt = await create_user(
        harness.maker, company_id=company_id, office_id=jakarta, role=UserRole.OFFICE_ADMIN
    )
    bali_tok = await login(harness.client, email=admin_bali.email)
    jkt_tok = await login(harness.client, email=admin_jkt.email)
    return owner, bali, jakarta, cat_id, bali_tok, jkt_tok


async def _make_asset(harness: AppHarness, owner: dict, office_id: UUID, cat_id: UUID, name: str):
    resp = await harness.client.post(
        ASSETS,
        json={
            "home_office_id": str(office_id),
            "category_id": str(cat_id),
            "asset_name": name,
            "is_depreciable": False,
        },
        headers=bearer(owner),
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


async def test_lifecycle_expires_pending_marks_overdue_and_sends_idempotent_reminders(
    app_harness: AppHarness,
) -> None:
    owner, bali, jakarta, cat_id, bali_tok, jkt_tok = await _setup(app_harness)
    a_pending = await _make_asset(app_harness, owner, bali, cat_id, "Laptop Pending")
    a_active = await _make_asset(app_harness, owner, bali, cat_id, "Laptop Aktif")

    base_day = date.today()

    # Pending request starting base_day + 1
    req_pending = (
        await app_harness.client.post(
            BORROWINGS,
            json={
                "source_office_id": str(bali),
                "target_office_id": str(jakarta),
                "asset_ids": [a_pending["id"]],
                "requested_start_date": (base_day + timedelta(days=1)).isoformat(),
                "expected_return_date": (base_day + timedelta(days=4)).isoformat(),
                "reason": "Akan kedaluwarsa",
            },
            headers=bearer(jkt_tok),
        )
    ).json()

    # Active loan due on base_day + 5
    due_day = base_day + timedelta(days=5)
    req_active = (
        await app_harness.client.post(
            BORROWINGS,
            json={
                "source_office_id": str(bali),
                "target_office_id": str(jakarta),
                "asset_ids": [a_active["id"]],
                "requested_start_date": base_day.isoformat(),
                "expected_return_date": due_day.isoformat(),
                "reason": "Pinjam aktif",
            },
            headers=bearer(jkt_tok),
        )
    ).json()
    assert (
        await app_harness.client.post(
            f"{BORROWINGS}/{req_active['id']}/approve", headers=bearer(bali_tok)
        )
    ).status_code == 200
    assert (
        await app_harness.client.post(
            f"{BORROWINGS}/{req_active['id']}/mark-ready", headers=bearer(bali_tok)
        )
    ).status_code == 200
    assert (
        await app_harness.client.post(
            f"{BORROWINGS}/{req_active['id']}/confirm-receive", headers=bearer(jkt_tok)
        )
    ).status_code == 200

    # Run at H-1 (due_day - 1): pending is expired, active gets H-1 reminder.
    h_minus_1 = due_day - timedelta(days=1)
    run1 = await app_harness.client.post(
        f"{BORROWINGS}/run-lifecycle",
        params={"as_of_date": h_minus_1.isoformat()},
        headers=bearer(owner),
    )
    assert run1.status_code == 200, run1.text
    assert run1.json() == {
        "as_of_date": h_minus_1.isoformat(),
        "expired_count": 1,
        "overdue_count": 0,
        "reminded_count": 1,
    }

    # Running again on the same day is idempotent (no duplicate notifications).
    run1_repeat = await app_harness.client.post(
        f"{BORROWINGS}/run-lifecycle",
        params={"as_of_date": h_minus_1.isoformat()},
        headers=bearer(owner),
    )
    assert run1_repeat.status_code == 200
    assert run1_repeat.json()["reminded_count"] == 0
    assert run1_repeat.json()["expired_count"] == 0

    # Pending request and its item are now expired.
    pending_detail = (
        await app_harness.client.get(f"{BORROWINGS}/{req_pending['id']}", headers=bearer(owner))
    ).json()
    assert pending_detail["status"] == "expired"
    assert pending_detail["items"][0]["status"] == "expired"

    # Run at H-0 (due_day): H-0 reminder fires once.
    run_h0 = await app_harness.client.post(
        f"{BORROWINGS}/run-lifecycle",
        params={"as_of_date": due_day.isoformat()},
        headers=bearer(owner),
    )
    assert run_h0.status_code == 200
    assert run_h0.json()["reminded_count"] == 1
    assert run_h0.json()["overdue_count"] == 0

    # Run at H+1 (due_day + 1): loan becomes overdue.
    run_overdue = await app_harness.client.post(
        f"{BORROWINGS}/run-lifecycle",
        params={"as_of_date": (due_day + timedelta(days=1)).isoformat()},
        headers=bearer(owner),
    )
    assert run_overdue.status_code == 200
    assert run_overdue.json()["overdue_count"] == 1

    active_detail = (
        await app_harness.client.get(f"{BORROWINGS}/{req_active['id']}", headers=bearer(owner))
    ).json()
    assert active_detail["status"] == "overdue"

    # Borrower received H-1, H-0, and overdue notifications (and email alerts on Pro).
    notifs = (await app_harness.client.get(NOTIFICATIONS, headers=bearer(jkt_tok))).json()["items"]
    types = [n["type"] for n in notifs]
    assert types.count("borrowing_due_tomorrow") == 1
    assert types.count("borrowing_due_today") == 1
    assert "borrowing_overdue" in types
    assert any("Jatuh tempo hari ini" in mail["subject"] for mail in app_harness.email.sent)


async def test_run_lifecycle_endpoint_is_disabled_in_production(
    app_harness: AppHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    owner, _bali, _jkt, _cat, _bali_tok, _jkt_tok = await _setup(app_harness)
    settings = get_settings()
    monkeypatch.setattr(settings, "environment", "production")

    resp = await app_harness.client.post(
        f"{BORROWINGS}/run-lifecycle",
        headers=bearer(owner),
    )
    assert resp.status_code == 403, resp.text
    assert resp.json()["error"]["code"] == "LIFECYCLE_TRIGGER_DISABLED"
