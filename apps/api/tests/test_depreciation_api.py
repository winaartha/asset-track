"""Live-PostgreSQL tests for depreciation integration (module 07, tasks 1.2 & 1.3).

- ``GET /assets`` / ``GET /assets/{id}`` use ``DepreciationCalculatorService``;
- ``GET /depreciation/summary`` aggregates per company/office with RBAC scope,
  ``office_id``/``as_of_date`` filters, pagination, and the disclaimer;
- ``retired``/``lost`` set ``depreciation_stopped_at`` and reactivation clears it;
- financial parameter edits are audited as ``FINANCIAL_UPDATED``.
"""

from __future__ import annotations

from datetime import date
from uuid import UUID

from sqlalchemy import select

from app.db.models import Asset, AssetActivityLog, UserRole
from app.modules.depreciation.calculator import today_utc
from tests.support import (
    API,
    bearer,
    create_office,
    create_user,
    login,
    register_owner,
)

ASSETS = f"{API}/assets"
SUMMARY = f"{API}/depreciation/summary"
CATEGORIES = f"{API}/company/categories"

# PRD Bagian 14 reference asset; 2025-06-30 is day 180 of 1.826 useful-life days.
REFERENCE_ASSET = {
    "asset_name": "MacBook Pro 14",
    "is_depreciable": True,
    "purchase_date": "2025-01-01",
    "purchase_price": "15000000.00",
    "residual_value": "1000000.00",
    "useful_life_months": 60,
}
DAY_180 = "2025-06-30"


async def _context(harness, owner: dict) -> tuple[UUID, UUID, UUID]:
    company_id = UUID(owner["user"]["company_id"])
    offices = await harness.client.get(f"{API}/offices", headers=bearer(owner))
    assert offices.status_code == 200, offices.text
    office_id = UUID(offices.json()[0]["id"])
    categories = await harness.client.get(CATEGORIES, headers=bearer(owner))
    assert categories.status_code == 200, categories.text
    category_id = UUID(categories.json()[0]["id"])
    return company_id, office_id, category_id


async def _create(harness, actor: dict, office_id: UUID, category_id: UUID, **fields) -> dict:
    body = {
        "home_office_id": str(office_id),
        "category_id": str(category_id),
        "asset_name": "Aset Uji",
        "is_depreciable": False,
        **fields,
    }
    response = await harness.client.post(ASSETS, json=body, headers=bearer(actor))
    assert response.status_code == 201, response.text
    return response.json()


async def _summary(harness, actor: dict, **params) -> dict:
    response = await harness.client.get(SUMMARY, params=params, headers=bearer(actor))
    assert response.status_code == 200, response.text
    return response.json()


async def _logs(harness, asset_id: str, action: str) -> list[AssetActivityLog]:
    async with harness.maker() as session:
        return list(
            await session.scalars(
                select(AssetActivityLog).where(
                    AssetActivityLog.asset_id == UUID(asset_id),
                    AssetActivityLog.action == action,
                )
            )
        )


# --------------------------------------------------------------------------- #
# Task 1.2 — asset responses + summary endpoint
# --------------------------------------------------------------------------- #


async def test_asset_detail_and_list_share_the_calculator_snapshot(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)
    asset = await _create(harness, owner, office_id, category_id, **REFERENCE_ASSET)

    detail = await harness.client.get(f"{ASSETS}/{asset['id']}", headers=bearer(owner))
    assert detail.status_code == 200, detail.text
    depreciation = detail.json()["depreciation"]
    assert depreciation["as_of_date"] == today_utc().isoformat()
    assert depreciation["annual_depreciation"] == "2800000.00"
    assert depreciation["monthly_depreciation"] == "233333.33"
    assert depreciation["depreciation_start_date"] == "2025-01-01"
    assert depreciation["disclaimer"]

    listing = await harness.client.get(ASSETS, headers=bearer(owner))
    assert listing.status_code == 200, listing.text
    row = listing.json()["items"][0]
    assert row["current_book_value"] == depreciation["current_book_value"]
    assert detail.json()["current_book_value"] == depreciation["current_book_value"]


async def test_summary_aggregates_reference_case_on_as_of_date(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)
    depreciable = await _create(harness, owner, office_id, category_id, **REFERENCE_ASSET)
    await _create(
        harness,
        owner,
        office_id,
        category_id,
        asset_name="Meja Rapat",
        purchase_price="100000000.00",
    )
    archived = await _create(harness, owner, office_id, category_id, purchase_price="999.00")
    removed = await harness.client.delete(f"{ASSETS}/{archived['id']}", headers=bearer(owner))
    assert removed.status_code == 200, removed.text

    body = await _summary(harness, owner, as_of_date=DAY_180)

    assert body["as_of_date"] == DAY_180
    assert body["total_assets"] == 2
    assert body["depreciable_assets"] == 1
    assert body["total_acquisition_cost"] == "115000000.00"
    assert body["total_accumulated_depreciation"] == "1380065.72"
    assert body["total_book_value"] == "113619934.28"
    assert "PSAK" in body["disclaimer"]

    [office] = body["by_office"]
    assert office["office_id"] == str(office_id)
    assert office["office_name"] == "Kantor Pusat"
    assert office["office_code"] == "MAIN"
    assert office["asset_count"] == 2
    assert office["total_book_value"] == "113619934.28"

    rows = {row["asset_id"]: row for row in body["assets"]}
    assert archived["id"] not in rows
    assert rows[depreciable["id"]]["accumulated_depreciation"] == "1380065.72"
    assert rows[depreciable["id"]]["current_book_value"] == "13619934.28"
    assert rows[depreciable["id"]]["home_office_name"] == "Kantor Pusat"


async def test_summary_paginates_rows_but_totals_cover_every_asset(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)
    for index in range(3):
        await _create(
            harness,
            owner,
            office_id,
            category_id,
            asset_name=f"Kursi {index}",
            purchase_price="1000000.00",
        )

    first = await _summary(harness, owner, limit=2, offset=0)
    second = await _summary(harness, owner, limit=2, offset=2)

    assert first["total_assets"] == second["total_assets"] == 3
    assert first["total_book_value"] == "3000000.00"
    assert len(first["assets"]) == 2
    assert len(second["assets"]) == 1
    page_ids = {row["asset_id"] for row in first["assets"] + second["assets"]}
    assert len(page_ids) == 3

    too_big = await harness.client.get(SUMMARY, params={"limit": 101}, headers=bearer(owner))
    assert too_big.status_code == 422


async def test_summary_scopes_office_roles_and_office_filter(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id, main_office_id, category_id = await _context(harness, owner)
    branch = await create_office(harness.maker, company_id=company_id, name="Bali", code="BAL")

    await _create(harness, owner, main_office_id, category_id, purchase_price="1000000.00")
    await _create(harness, owner, branch.id, category_id, purchase_price="2000000.00")

    company_wide = await _summary(harness, owner)
    assert company_wide["total_assets"] == 2
    assert [office["office_code"] for office in company_wide["by_office"]] == ["BAL", "MAIN"]

    filtered = await _summary(harness, owner, office_id=str(branch.id))
    assert filtered["total_assets"] == 1
    assert filtered["total_acquisition_cost"] == "2000000.00"

    branch_admin = await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.OFFICE_ADMIN,
        office_id=branch.id,
    )
    admin_login = await login(harness.client, email=branch_admin.email)

    own_office = await _summary(harness, admin_login)
    assert own_office["total_assets"] == 1
    assert [office["office_id"] for office in own_office["by_office"]] == [str(branch.id)]

    other_office = await harness.client.get(
        SUMMARY, params={"office_id": str(main_office_id)}, headers=bearer(admin_login)
    )
    assert other_office.status_code == 403
    assert other_office.json()["error"]["code"] == "OFFICE_ACCESS_DENIED"


async def test_summary_rejects_offices_of_other_tenants(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    _other_payload, other_owner = await register_owner(harness, company_name="PT Lain")
    _company_id, other_office_id, _category_id = await _context(harness, other_owner)

    response = await harness.client.get(
        SUMMARY, params={"office_id": str(other_office_id)}, headers=bearer(owner)
    )

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "OFFICE_NOT_FOUND"


# --------------------------------------------------------------------------- #
# Task 1.3 — depreciation_stopped_at hook + FINANCIAL_UPDATED audit
# --------------------------------------------------------------------------- #


async def test_retiring_freezes_depreciation_and_reactivation_resumes(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)
    asset = await _create(harness, owner, office_id, category_id, **REFERENCE_ASSET)
    today = today_utc().isoformat()

    retired = await harness.client.patch(
        f"{ASSETS}/{asset['id']}",
        json={"operational_status": "retired"},
        headers=bearer(owner),
    )
    assert retired.status_code == 200, retired.text
    assert retired.json()["depreciation"]["depreciation_stopped_at"] == today

    [status_log] = await _logs(harness, asset["id"], "ASSET_CONDITION_STATUS_CHANGED")
    assert status_log.old_values == {
        "operational_status": "available",
        "depreciation_stopped_at": None,
    }
    assert status_log.new_values == {
        "operational_status": "retired",
        "depreciation_stopped_at": today,
    }

    lost = await harness.client.patch(
        f"{ASSETS}/{asset['id']}",
        json={"operational_status": "lost"},
        headers=bearer(owner),
    )
    assert lost.status_code == 200, lost.text
    assert lost.json()["depreciation"]["depreciation_stopped_at"] == today

    reactivated = await harness.client.patch(
        f"{ASSETS}/{asset['id']}",
        json={"operational_status": "available"},
        headers=bearer(owner),
    )
    assert reactivated.status_code == 200, reactivated.text
    assert reactivated.json()["depreciation"]["depreciation_stopped_at"] is None


async def test_summary_freezes_book_value_after_stop_date(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)
    asset = await _create(harness, owner, office_id, category_id, **REFERENCE_ASSET)
    async with harness.maker() as session:
        row = await session.get(Asset, UUID(asset["id"]))
        assert row is not None
        row.depreciation_stopped_at = date(2025, 6, 30)
        await session.commit()

    at_stop = await _summary(harness, owner, as_of_date=DAY_180)
    thirty_days_later = await _summary(harness, owner, as_of_date="2025-07-30")

    assert at_stop["total_book_value"] == "13619934.28"
    assert thirty_days_later["total_book_value"] == "13619934.28"


async def test_asset_created_as_retired_is_frozen_on_creation(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)

    asset = await _create(
        harness,
        owner,
        office_id,
        category_id,
        operational_status="retired",
        **REFERENCE_ASSET,
    )

    assert asset["depreciation"]["depreciation_stopped_at"] == today_utc().isoformat()


async def test_financial_edits_are_logged_as_financial_updated(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)
    asset = await _create(harness, owner, office_id, category_id, **REFERENCE_ASSET)

    updated = await harness.client.patch(
        f"{ASSETS}/{asset['id']}",
        json={
            "asset_name": "MacBook Pro 16",
            "purchase_price": "20000000.00",
            "useful_life_months": 48,
        },
        headers=bearer(owner),
    )
    assert updated.status_code == 200, updated.text
    depreciation = updated.json()["depreciation"]
    # Retroactive recalculation: (20.000.000 - 1.000.000) / 48 months.
    assert depreciation["monthly_depreciation"] == "395833.33"

    [financial] = await _logs(harness, asset["id"], "FINANCIAL_UPDATED")
    assert financial.old_values == {"purchase_price": "15000000.00", "useful_life_months": 60}
    assert financial.new_values == {"purchase_price": "20000000.00", "useful_life_months": 48}
    assert financial.actor_user_id == UUID(owner["user"]["id"])

    [attributes] = await _logs(harness, asset["id"], "ASSET_UPDATED")
    assert attributes.old_values == {"asset_name": "MacBook Pro 14"}
    assert attributes.new_values == {"asset_name": "MacBook Pro 16"}


async def test_each_financial_parameter_triggers_financial_updated(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)
    asset = await _create(harness, owner, office_id, category_id, **REFERENCE_ASSET)

    changes = [
        {"residual_value": "500000.00"},
        {"depreciation_start_date": "2025-02-01"},
        {"is_depreciable": False},
    ]
    for change in changes:
        response = await harness.client.patch(
            f"{ASSETS}/{asset['id']}", json=change, headers=bearer(owner)
        )
        assert response.status_code == 200, response.text

    logs = await _logs(harness, asset["id"], "FINANCIAL_UPDATED")
    logged_fields = sorted(field for log in logs for field in log.new_values)
    assert logged_fields == ["depreciation_start_date", "is_depreciable", "residual_value"]
    assert await _logs(harness, asset["id"], "ASSET_UPDATED") == []

    unchanged = await harness.client.patch(
        f"{ASSETS}/{asset['id']}",
        json={"residual_value": "500000.00"},
        headers=bearer(owner),
    )
    assert unchanged.status_code == 200, unchanged.text
    assert len(await _logs(harness, asset["id"], "FINANCIAL_UPDATED")) == 3
