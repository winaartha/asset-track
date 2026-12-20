"""Integration tests for ReportQueryService Phase 2: 3 borrowing reports (task 1.2-P2)."""

from __future__ import annotations

from datetime import date, timedelta
from uuid import UUID

from app.core.entitlements import FEATURE_NOT_AVAILABLE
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

REPORTS = f"{API}/reports"
ASSETS = f"{API}/assets"
BORROWINGS = f"{API}/borrowings"

PHASE2_REPORTS = ("borrowing_history", "return_history", "physical_movements")


async def test_phase2_borrowing_reports_and_lost_or_damaged_incidents(
    app_harness: AppHarness,
) -> None:
    _, owner = await register_owner(app_harness, office_name="Kantor Bali", office_code="BAL")
    company_id = UUID(owner["user"]["company_id"])
    await set_subscription_plan(app_harness.maker, company_id=company_id, plan_code="pro")
    offices = (await app_harness.client.get(f"{API}/offices", headers=bearer(owner))).json()
    bali = UUID(offices[0]["id"])
    jakarta = (
        await create_office(
            app_harness.maker, company_id=company_id, name="Kantor Jakarta", code="JKT"
        )
    ).id
    surabaya = (
        await create_office(
            app_harness.maker, company_id=company_id, name="Kantor Surabaya", code="SBY"
        )
    ).id
    cat_id = UUID(
        (await app_harness.client.get(f"{API}/company/categories", headers=bearer(owner))).json()[
            0
        ]["id"]
    )
    admin_bali = await create_user(
        app_harness.maker, company_id=company_id, office_id=bali, role=UserRole.OFFICE_ADMIN
    )
    admin_jkt = await create_user(
        app_harness.maker, company_id=company_id, office_id=jakarta, role=UserRole.OFFICE_ADMIN
    )
    admin_sby = await create_user(
        app_harness.maker, company_id=company_id, office_id=surabaya, role=UserRole.OFFICE_ADMIN
    )
    bali_tok = await login(app_harness.client, email=admin_bali.email)
    jkt_tok = await login(app_harness.client, email=admin_jkt.email)
    sby_tok = await login(app_harness.client, email=admin_sby.email)

    a1 = (
        await app_harness.client.post(
            ASSETS,
            json={
                "home_office_id": str(bali),
                "category_id": str(cat_id),
                "asset_name": "Proyektor Bali",
                "is_depreciable": False,
            },
            headers=bearer(owner),
        )
    ).json()

    # Complete a borrowing Bali -> Jakarta returning damaged
    req = (
        await app_harness.client.post(
            BORROWINGS,
            json={
                "source_office_id": str(bali),
                "target_office_id": str(jakarta),
                "asset_ids": [a1["id"]],
                "requested_start_date": date.today().isoformat(),
                "expected_return_date": (date.today() + timedelta(days=3)).isoformat(),
                "reason": "Demo Jakarta",
            },
            headers=bearer(jkt_tok),
        )
    ).json()
    assert (
        await app_harness.client.post(f"{BORROWINGS}/{req['id']}/approve", headers=bearer(bali_tok))
    ).status_code == 200
    assert (
        await app_harness.client.post(
            f"{BORROWINGS}/{req['id']}/mark-ready", headers=bearer(bali_tok)
        )
    ).status_code == 200
    rec = (
        await app_harness.client.post(
            f"{BORROWINGS}/{req['id']}/confirm-receive", headers=bearer(jkt_tok)
        )
    ).json()
    item_id = rec["items"][0]["id"]
    assert (
        await app_harness.client.post(
            f"{BORROWINGS}/{req['id']}/request-return",
            json={"item_ids": [item_id]},
            headers=bearer(jkt_tok),
        )
    ).status_code == 200
    assert (
        await app_harness.client.post(
            f"{BORROWINGS}/{req['id']}/confirm-return",
            json={"items": [{"borrowing_item_id": item_id, "condition": "damaged"}]},
            headers=bearer(bali_tok),
        )
    ).status_code == 200

    # 1. borrowing_history
    bh = await app_harness.client.get(f"{REPORTS}/borrowing_history", headers=bearer(owner))
    assert bh.status_code == 200, bh.text
    assert bh.json()["total"] == 1
    assert bh.json()["rows"][0]["status"] == "completed"

    # 2. return_history
    rh = await app_harness.client.get(f"{REPORTS}/return_history", headers=bearer(owner))
    assert rh.status_code == 200, rh.text
    assert rh.json()["total"] == 1
    assert rh.json()["rows"][0]["return_condition"] == "damaged"

    # 3. physical_movements (outbound + return = 2 movements)
    pm = await app_harness.client.get(f"{REPORTS}/physical_movements", headers=bearer(owner))
    assert pm.status_code == 200, pm.text
    assert pm.json()["total"] == 2
    assert "Fase 2" in (pm.json()["disclaimer"] or "")

    # 4. lost_or_damaged reflects borrowing incident
    ld = await app_harness.client.get(f"{REPORTS}/lost_or_damaged", headers=bearer(owner))
    assert ld.status_code == 200
    assert req["request_code"] in ld.json()["rows"][0]["source"]

    # Surabaya office_admin sees 0 borrowing rows (isolated to own office)
    sby_bh = await app_harness.client.get(f"{REPORTS}/borrowing_history", headers=bearer(sby_tok))
    assert sby_bh.status_code == 200
    assert sby_bh.json()["total"] == 0

    # Free tier blocked on all 3 borrowing reports
    await set_subscription_plan(app_harness.maker, company_id=company_id, plan_code="free")
    for rtype in PHASE2_REPORTS:
        r = await app_harness.client.get(f"{REPORTS}/{rtype}", headers=bearer(owner))
        assert r.status_code == 403
        assert r.json()["error"]["code"] == FEATURE_NOT_AVAILABLE
