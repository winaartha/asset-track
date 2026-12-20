"""End-to-end acceptance tests for module 09: AC-09 & office_admin isolation (task 3.1).

Live PostgreSQL scenarios (skipped without ``TEST_MIGRATION_DATABASE_URL``):

- All 10 report types return valid JSON previews with columns, rows, summary,
  and disclaimers where applicable on Paid Tier.
- Exporting all 10 reports as ``?format=csv`` (``text/csv``) and ``?format=pdf``
  (``application/pdf``, ``%PDF-`` magic header) succeeds on Paid Tier.
- Free Tier receives ``403 FEATURE_NOT_AVAILABLE`` for CSV/PDF export and for
  the 6 advanced reports, while basic reports remain readable in JSON.
- ``office_admin`` scope isolation is enforced across both reports (JSON + CSV)
  and dashboards, and ``inventory_manager`` is forbidden from reports and
  company dashboard.
"""

from __future__ import annotations

import csv
import io
from datetime import date, timedelta
from uuid import UUID

from app.core.entitlements import FEATURE_NOT_AVAILABLE
from app.db.models import UserRole
from app.modules.reports.schemas import ReportType
from app.modules.reports.service import BASIC_REPORT_TYPES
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
DASHBOARD = f"{API}/dashboard"
ASSETS = f"{API}/assets"
BORROWINGS = f"{API}/borrowings"

ALL_TEN_REPORTS = tuple(rt.value for rt in ReportType)


async def _seed_rich_company(harness: AppHarness):
    _, owner = await register_owner(harness, office_name="Kantor Bali", office_code="BAL")
    company_id = UUID(owner["user"]["company_id"])
    await set_subscription_plan(harness.maker, company_id=company_id, plan_code="pro")
    offices = (await harness.client.get(f"{API}/offices", headers=bearer(owner))).json()
    bali = UUID(offices[0]["id"])
    jakarta = (
        await create_office(harness.maker, company_id=company_id, name="Kantor Jakarta", code="JKT")
    ).id
    surabaya = (
        await create_office(
            harness.maker, company_id=company_id, name="Kantor Surabaya", code="SBY"
        )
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
    admin_sby = await create_user(
        harness.maker, company_id=company_id, office_id=surabaya, role=UserRole.OFFICE_ADMIN
    )
    inv_bali = await create_user(
        harness.maker, company_id=company_id, office_id=bali, role=UserRole.INVENTORY_MANAGER
    )
    bali_tok = await login(harness.client, email=admin_bali.email)
    jkt_tok = await login(harness.client, email=admin_jkt.email)
    sby_tok = await login(harness.client, email=admin_sby.email)
    inv_tok = await login(harness.client, email=inv_bali.email)

    async def _asset(office_id: UUID, name: str) -> dict:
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

    a_bali = await _asset(bali, "Laptop Bali AC09")
    await _asset(jakarta, "Monitor Jakarta AC09")
    await _asset(surabaya, "Printer Surabaya AC09")

    # Complete a borrowing Bali -> Jakarta returning damaged so every borrowing report has rows.
    req = (
        await harness.client.post(
            BORROWINGS,
            json={
                "source_office_id": str(bali),
                "target_office_id": str(jakarta),
                "asset_ids": [a_bali["id"]],
                "requested_start_date": date.today().isoformat(),
                "expected_return_date": (date.today() + timedelta(days=3)).isoformat(),
                "reason": "AC-09 E2E",
            },
            headers=bearer(jkt_tok),
        )
    ).json()
    assert (
        await harness.client.post(f"{BORROWINGS}/{req['id']}/approve", headers=bearer(bali_tok))
    ).status_code == 200
    assert (
        await harness.client.post(f"{BORROWINGS}/{req['id']}/mark-ready", headers=bearer(bali_tok))
    ).status_code == 200
    rec = (
        await harness.client.post(
            f"{BORROWINGS}/{req['id']}/confirm-receive", headers=bearer(jkt_tok)
        )
    ).json()
    item_id = rec["items"][0]["id"]
    assert (
        await harness.client.post(
            f"{BORROWINGS}/{req['id']}/request-return",
            json={"item_ids": [item_id]},
            headers=bearer(jkt_tok),
        )
    ).status_code == 200
    assert (
        await harness.client.post(
            f"{BORROWINGS}/{req['id']}/confirm-return",
            json={"items": [{"borrowing_item_id": item_id, "condition": "damaged"}]},
            headers=bearer(bali_tok),
        )
    ).status_code == 200

    return owner, company_id, bali, jakarta, surabaya, bali_tok, jkt_tok, sby_tok, inv_tok


async def test_ac09_all_ten_reports_json_csv_and_pdf_on_paid_tier(
    app_harness: AppHarness,
) -> None:
    owner, *_rest = await _seed_rich_company(app_harness)
    assert len(ALL_TEN_REPORTS) == 10

    for rtype in ALL_TEN_REPORTS:
        # 1. JSON preview
        json_resp = await app_harness.client.get(f"{REPORTS}/{rtype}", headers=bearer(owner))
        assert json_resp.status_code == 200, (rtype, json_resp.text)
        body = json_resp.json()
        assert body["report_type"] == rtype
        assert body["columns"]
        assert body["summary"]
        assert body["total"] >= 1, rtype
        if rtype in ("depreciation", "book_value", "physical_movements"):
            assert body["disclaimer"]

        # 2. CSV export
        csv_resp = await app_harness.client.get(
            f"{REPORTS}/{rtype}", params={"format": "csv"}, headers=bearer(owner)
        )
        assert csv_resp.status_code == 200, (rtype, csv_resp.text)
        assert csv_resp.headers["content-type"].startswith("text/csv")
        rows = list(csv.reader(io.StringIO(csv_resp.text)))
        assert len(rows) >= 2, rtype

        # 3. PDF export
        pdf_resp = await app_harness.client.get(
            f"{REPORTS}/{rtype}", params={"format": "pdf"}, headers=bearer(owner)
        )
        assert pdf_resp.status_code == 200, (rtype, pdf_resp.text)
        assert pdf_resp.headers["content-type"].startswith("application/pdf")
        assert pdf_resp.content.startswith(b"%PDF-"), rtype


async def test_ac09_free_tier_blocks_export_and_advanced_reports(
    app_harness: AppHarness,
) -> None:
    owner, company_id, *_rest = await _seed_rich_company(app_harness)
    await set_subscription_plan(app_harness.maker, company_id=company_id, plan_code="free")

    for rt in ReportType:
        # Export CSV/PDF is always 403 on Free Tier.
        for fmt in ("csv", "pdf"):
            resp = await app_harness.client.get(
                f"{REPORTS}/{rt.value}", params={"format": fmt}, headers=bearer(owner)
            )
            assert resp.status_code == 403, (rt, fmt, resp.text)
            assert resp.json()["error"]["code"] == FEATURE_NOT_AVAILABLE

        # JSON preview: basic allowed, advanced 403.
        preview = await app_harness.client.get(f"{REPORTS}/{rt.value}", headers=bearer(owner))
        if rt in BASIC_REPORT_TYPES:
            assert preview.status_code == 200, (rt, preview.text)
        else:
            assert preview.status_code == 403, (rt, preview.text)
            assert preview.json()["error"]["code"] == FEATURE_NOT_AVAILABLE


async def test_ac09_office_admin_and_inventory_manager_isolation_on_reports_and_dashboard(
    app_harness: AppHarness,
) -> None:
    (
        _owner,
        _company_id,
        bali,
        jakarta,
        surabaya,
        bali_tok,
        _jkt_tok,
        sby_tok,
        inv_tok,
    ) = await _seed_rich_company(app_harness)

    # Surabaya office_admin only sees Surabaya's 1 asset in JSON and CSV, never Bali/Jakarta.
    sby_json = await app_harness.client.get(f"{REPORTS}/all_assets", headers=bearer(sby_tok))
    assert sby_json.status_code == 200
    assert sby_json.json()["total"] == 1
    assert sby_json.json()["rows"][0]["asset_name"] == "Printer Surabaya AC09"

    sby_csv = await app_harness.client.get(
        f"{REPORTS}/all_assets", params={"format": "csv"}, headers=bearer(sby_tok)
    )
    assert sby_csv.status_code == 200
    assert "Printer Surabaya AC09" in sby_csv.text
    assert "Laptop Bali AC09" not in sby_csv.text
    assert "Monitor Jakarta AC09" not in sby_csv.text

    # Surabaya office_admin sees 0 borrowing rows (Bali <-> Jakarta loan excluded).
    sby_borr = await app_harness.client.get(f"{REPORTS}/borrowing_history", headers=bearer(sby_tok))
    assert sby_borr.status_code == 200
    assert sby_borr.json()["total"] == 0

    # Surabaya office_admin cannot filter another office on reports or dashboard, nor view company.
    assert (
        await app_harness.client.get(
            f"{REPORTS}/all_assets", params={"office_id": str(bali)}, headers=bearer(sby_tok)
        )
    ).status_code == 403
    assert (
        await app_harness.client.get(
            f"{DASHBOARD}/office", params={"office_id": str(jakarta)}, headers=bearer(sby_tok)
        )
    ).status_code == 403
    assert (
        await app_harness.client.get(f"{DASHBOARD}/company", headers=bearer(sby_tok))
    ).status_code == 403

    # Surabaya office dashboard only reports Surabaya's 1 asset.
    sby_dash = await app_harness.client.get(f"{DASHBOARD}/office", headers=bearer(sby_tok))
    assert sby_dash.status_code == 200
    assert sby_dash.json()["office_id"] == str(surabaya)
    assert sby_dash.json()["total_assets"] == 1

    # inventory_manager: allowed on own office dashboard, 403 on reports & company dashboard.
    assert (
        await app_harness.client.get(f"{DASHBOARD}/office", headers=bearer(inv_tok))
    ).status_code == 200
    assert (
        await app_harness.client.get(f"{DASHBOARD}/company", headers=bearer(inv_tok))
    ).status_code == 403
    assert (
        await app_harness.client.get(f"{REPORTS}/all_assets", headers=bearer(inv_tok))
    ).status_code == 403

    # Bali office_admin sees Bali dashboard & Bali-involved borrowing.
    bali_borr = await app_harness.client.get(
        f"{REPORTS}/borrowing_history", headers=bearer(bali_tok)
    )
    assert bali_borr.status_code == 200
    assert bali_borr.json()["total"] == 1
