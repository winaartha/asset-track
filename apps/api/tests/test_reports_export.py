"""Integration tests for CSV and ReportLab PDF export (module 09, task 1.3)."""

from __future__ import annotations

import csv
import io
from uuid import UUID

from app.core.entitlements import FEATURE_NOT_AVAILABLE
from tests.support import (
    API,
    AppHarness,
    bearer,
    register_owner,
    set_subscription_plan,
)

REPORTS = f"{API}/reports"
ASSETS = f"{API}/assets"


async def test_csv_and_pdf_export_work_on_paid_tier_and_reject_free_tier(
    app_harness: AppHarness,
) -> None:
    _, owner = await register_owner(app_harness, office_name="Kantor Pusat", office_code="HQ")
    company_id = UUID(owner["user"]["company_id"])
    offices = (await app_harness.client.get(f"{API}/offices", headers=bearer(owner))).json()
    office_id = offices[0]["id"]
    cat_id = (
        await app_harness.client.get(f"{API}/company/categories", headers=bearer(owner))
    ).json()[0]["id"]

    created = await app_harness.client.post(
        ASSETS,
        json={
            "home_office_id": office_id,
            "category_id": cat_id,
            "asset_name": "MacBook Pro 14",
            "is_depreciable": True,
            "purchase_date": "2026-01-01",
            "purchase_price": "24000000.00",
            "residual_value": "0.00",
            "useful_life_months": 36,
        },
        headers=bearer(owner),
    )
    assert created.status_code == 201, created.text

    # Free Tier: even basic reports cannot be exported to CSV or PDF.
    for fmt in ("csv", "pdf"):
        denied = await app_harness.client.get(
            f"{REPORTS}/all_assets", params={"format": fmt}, headers=bearer(owner)
        )
        assert denied.status_code == 403, (fmt, denied.text)
        assert denied.json()["error"]["code"] == FEATURE_NOT_AVAILABLE

    # Upgrade to Pro: CSV and PDF succeed.
    await set_subscription_plan(app_harness.maker, company_id=company_id, plan_code="pro")

    csv_resp = await app_harness.client.get(
        f"{REPORTS}/depreciation", params={"format": "csv"}, headers=bearer(owner)
    )
    assert csv_resp.status_code == 200, csv_resp.text
    assert csv_resp.headers["content-type"].startswith("text/csv")
    assert ".csv" in csv_resp.headers["content-disposition"]
    parsed = list(csv.reader(io.StringIO(csv_resp.text)))
    assert parsed[0][0] == "Kode Aset"
    assert any("MacBook Pro 14" in row for row in parsed)
    assert any("Catatan" in row for row in parsed)

    pdf_resp = await app_harness.client.get(
        f"{REPORTS}/depreciation", params={"format": "pdf"}, headers=bearer(owner)
    )
    assert pdf_resp.status_code == 200, pdf_resp.text
    assert pdf_resp.headers["content-type"].startswith("application/pdf")
    assert ".pdf" in pdf_resp.headers["content-disposition"]
    assert pdf_resp.content.startswith(b"%PDF-")
    assert len(pdf_resp.content) > 1000
