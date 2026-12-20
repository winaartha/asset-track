"""Integration tests for GET /api/v1/dashboard/office and /company (module 09, task 1.1)."""

from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal
from uuid import UUID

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

DASHBOARD = f"{API}/dashboard"
ASSETS = f"{API}/assets"
BORROWINGS = f"{API}/borrowings"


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
    return owner, company_id, bali, jakarta, cat_id


async def _make_asset(
    harness: AppHarness, owner: dict, office_id: UUID, cat_id: UUID, name: str, price: str
) -> dict:
    resp = await harness.client.post(
        ASSETS,
        json={
            "home_office_id": str(office_id),
            "category_id": str(cat_id),
            "asset_name": name,
            "is_depreciable": True,
            "purchase_date": "2026-01-01",
            "purchase_price": price,
            "residual_value": "0.00",
            "useful_life_months": 36,
        },
        headers=bearer(owner),
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


async def test_office_and_company_dashboard_aggregate_assets_borrowings_and_quota(
    app_harness: AppHarness,
) -> None:
    owner, company_id, bali, jakarta, cat_id = await _setup(app_harness)
    admin_bali = await create_user(
        app_harness.maker, company_id=company_id, office_id=bali, role=UserRole.OFFICE_ADMIN
    )
    admin_jkt = await create_user(
        app_harness.maker, company_id=company_id, office_id=jakarta, role=UserRole.OFFICE_ADMIN
    )
    bali_tok = await login(app_harness.client, email=admin_bali.email)
    jkt_tok = await login(app_harness.client, email=admin_jkt.email)

    a_bali_1 = await _make_asset(app_harness, owner, bali, cat_id, "Laptop Bali 1", "12000000.00")
    a_bali_2 = await _make_asset(app_harness, owner, bali, cat_id, "Laptop Bali 2", "6000000.00")
    await _make_asset(app_harness, owner, jakarta, cat_id, "Monitor JKT", "3000000.00")

    # Active loan: Bali -> Jakarta (Laptop Bali 1)
    loan = (
        await app_harness.client.post(
            BORROWINGS,
            json={
                "source_office_id": str(bali),
                "target_office_id": str(jakarta),
                "asset_ids": [a_bali_1["id"]],
                "requested_start_date": date.today().isoformat(),
                "expected_return_date": (date.today() + timedelta(days=5)).isoformat(),
                "reason": "Operasional",
            },
            headers=bearer(jkt_tok),
        )
    ).json()
    assert (
        await app_harness.client.post(
            f"{BORROWINGS}/{loan['id']}/approve", headers=bearer(bali_tok)
        )
    ).status_code == 200
    assert (
        await app_harness.client.post(
            f"{BORROWINGS}/{loan['id']}/mark-ready", headers=bearer(bali_tok)
        )
    ).status_code == 200
    assert (
        await app_harness.client.post(
            f"{BORROWINGS}/{loan['id']}/confirm-receive", headers=bearer(jkt_tok)
        )
    ).status_code == 200

    # Pending loan: Bali -> Jakarta (Laptop Bali 2)
    assert (
        await app_harness.client.post(
            BORROWINGS,
            json={
                "source_office_id": str(bali),
                "target_office_id": str(jakarta),
                "asset_ids": [a_bali_2["id"]],
                "requested_start_date": date.today().isoformat(),
                "expected_return_date": (date.today() + timedelta(days=5)).isoformat(),
                "reason": "Cadangan",
            },
            headers=bearer(jkt_tok),
        )
    ).status_code == 201

    # Office dashboard for Bali
    bali_dash = await app_harness.client.get(f"{DASHBOARD}/office", headers=bearer(bali_tok))
    assert bali_dash.status_code == 200, bali_dash.text
    b = bali_dash.json()
    assert b["office_id"] == str(bali)
    assert b["total_assets"] == 2
    assert b["active_borrowed_out"] == 1
    assert b["active_borrowed_in"] == 0
    assert b["pending_incoming_borrowings"] == 1
    assert b["pending_outgoing_borrowings"] == 0
    assert Decimal(b["total_book_value"]) > Decimal("0")
    assert len(b["recent_activities"]) >= 2

    # Office dashboard for Jakarta
    jkt_dash = await app_harness.client.get(f"{DASHBOARD}/office", headers=bearer(jkt_tok))
    assert jkt_dash.status_code == 200
    j = jkt_dash.json()
    assert j["total_assets"] == 1
    assert j["active_borrowed_in"] == 1
    assert j["pending_outgoing_borrowings"] == 1

    # Office admin cannot view another office's dashboard or company dashboard.
    assert (
        await app_harness.client.get(
            f"{DASHBOARD}/office", params={"office_id": str(jakarta)}, headers=bearer(bali_tok)
        )
    ).status_code == 403
    assert (
        await app_harness.client.get(f"{DASHBOARD}/company", headers=bearer(bali_tok))
    ).status_code == 403

    # Company dashboard for owner
    comp_dash = await app_harness.client.get(f"{DASHBOARD}/company", headers=bearer(owner))
    assert comp_dash.status_code == 200, comp_dash.text
    c = comp_dash.json()
    assert c["total_offices"] == 2
    assert c["total_assets"] == 3
    assert c["pending_approvals"] == 1
    assert c["active_borrowings"] == 1
    assert Decimal(c["total_acquisition_cost"]) == Decimal("21000000.00")
    assert Decimal(c["total_book_value"]) > Decimal("0")
    assert c["disclaimer"]
    assert len(c["offices"]) == 2
    assert c["quota"]["plan_code"] == "pro"
    assert c["quota"]["offices_used"] == 2
    assert c["quota"]["assets_used"] == 3
