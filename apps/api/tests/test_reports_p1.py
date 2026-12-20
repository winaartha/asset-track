"""Integration tests for ReportQueryService Phase 1: 7 non-borrowing reports (task 1.2-P1)."""

from __future__ import annotations

from uuid import UUID

from app.core.entitlements import FEATURE_NOT_AVAILABLE
from app.db.models import Asset, AssetCondition, AssetOperationalStatus, UserRole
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

PHASE1_BASIC = ("all_assets", "assets_by_office", "asset_conditions", "activity_logs")
PHASE1_PAID = ("lost_or_damaged", "depreciation", "book_value")


async def _setup(harness: AppHarness, *, plan: str = "pro"):
    _, owner = await register_owner(harness, office_name="Kantor Bali", office_code="BAL")
    company_id = UUID(owner["user"]["company_id"])
    await set_subscription_plan(harness.maker, company_id=company_id, plan_code=plan)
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
    harness: AppHarness, owner: dict, office_id: UUID, cat_id: UUID, name: str
) -> dict:
    resp = await harness.client.post(
        ASSETS,
        json={
            "home_office_id": str(office_id),
            "category_id": str(cat_id),
            "asset_name": name,
            "is_depreciable": True,
            "purchase_date": "2026-01-01",
            "purchase_price": "12000000.00",
            "residual_value": "0.00",
            "useful_life_months": 36,
        },
        headers=bearer(owner),
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


async def test_phase1_seven_reports_return_valid_preview_and_disclaimer(
    app_harness: AppHarness,
) -> None:
    owner, _company_id, bali, jakarta, cat_id = await _setup(app_harness, plan="pro")
    await _make_asset(app_harness, owner, bali, cat_id, "Laptop Bali")
    dmg = await _make_asset(app_harness, owner, jakarta, cat_id, "Printer Rusak")

    async with app_harness.maker() as session:
        row = await session.get(Asset, UUID(dmg["id"]))
        assert row is not None
        row.condition = AssetCondition.DAMAGED
        row.operational_status = AssetOperationalStatus.UNDER_MAINTENANCE
        await session.commit()

    for rtype in PHASE1_BASIC + PHASE1_PAID:
        resp = await app_harness.client.get(f"{REPORTS}/{rtype}", headers=bearer(owner))
        assert resp.status_code == 200, (rtype, resp.text)
        body = resp.json()
        assert body["report_type"] == rtype
        assert body["columns"]
        assert body["total"] >= 1
        assert body["summary"]
        if rtype in ("depreciation", "book_value"):
            assert body["disclaimer"]


async def test_phase1_free_tier_and_office_admin_scope(app_harness: AppHarness) -> None:
    owner, company_id, bali, jakarta, cat_id = await _setup(app_harness, plan="free")
    await _make_asset(app_harness, owner, bali, cat_id, "Aset Bali")
    await _make_asset(app_harness, owner, jakarta, cat_id, "Aset Jakarta")

    # Free tier can view basic reports, but advanced reports return 403.
    for rtype in PHASE1_BASIC:
        r = await app_harness.client.get(f"{REPORTS}/{rtype}", headers=bearer(owner))
        assert r.status_code == 200, (rtype, r.text)
    for rtype in PHASE1_PAID:
        r = await app_harness.client.get(f"{REPORTS}/{rtype}", headers=bearer(owner))
        assert r.status_code == 403, (rtype, r.text)
        assert r.json()["error"]["code"] == FEATURE_NOT_AVAILABLE

    # Office admin at Bali only sees Bali assets.
    admin_bali = await create_user(
        app_harness.maker, company_id=company_id, office_id=bali, role=UserRole.OFFICE_ADMIN
    )
    bali_tok = await login(app_harness.client, email=admin_bali.email)
    scoped = await app_harness.client.get(f"{REPORTS}/all_assets", headers=bearer(bali_tok))
    assert scoped.status_code == 200
    assert scoped.json()["total"] == 1
    assert scoped.json()["rows"][0]["asset_name"] == "Aset Bali"

    # Requesting another office returns 403.
    denied = await app_harness.client.get(
        f"{REPORTS}/all_assets",
        params={"office_id": str(jakarta)},
        headers=bearer(bali_tok),
    )
    assert denied.status_code == 403
