"""Live-PostgreSQL integration tests for asset registry CRUD (module 06, task 2.2).

Covers the issue #84 deliverables: office scope, entitlement quota/soft lock,
auto ``asset_code``/``qr_payload``, filters/pagination, detail with depreciation,
condition/status transitions, soft archive, tenant isolation, and activity logs.

The final section adds the Part A1 acceptance cases from task 4.1 (issue #87):
AC-02 transitions for both ``damaged`` and ``under_repair``, terminal-status
authorisation, ``office_admin`` office scope, and invalid photo uploads.
"""

from __future__ import annotations

from decimal import Decimal
from uuid import UUID

from sqlalchemy import select

from app.db.models import (
    AssetActivityLog,
    AssetCategory,
    Subscription,
    UserRole,
)
from tests.support import (
    API,
    bearer,
    create_office,
    create_user,
    login,
    register_owner,
    unique_email,
)

ASSETS = f"{API}/assets"
CATEGORIES = f"{API}/company/categories"


async def _context(harness, owner: dict) -> tuple[UUID, UUID, UUID]:
    company_id = UUID(owner["user"]["company_id"])
    offices = await harness.client.get(f"{API}/offices", headers=bearer(owner))
    assert offices.status_code == 200, offices.text
    office_id = UUID(offices.json()[0]["id"])
    response = await harness.client.get(CATEGORIES, headers=bearer(owner))
    assert response.status_code == 200, response.text
    category_id = UUID(response.json()[0]["id"])
    return company_id, office_id, category_id


def _payload(
    office_id: UUID,
    category_id: UUID,
    **overrides,
) -> dict:
    body = {
        "home_office_id": str(office_id),
        "category_id": str(category_id),
        "asset_name": "Laptop Uji",
        "is_depreciable": False,
    }
    body.update(overrides)
    return body


async def _create(
    harness,
    owner: dict,
    office_id: UUID,
    category_id: UUID,
    **overrides,
) -> dict:
    response = await harness.client.post(
        ASSETS,
        json=_payload(office_id, category_id, **overrides),
        headers=bearer(owner),
    )
    assert response.status_code == 201, response.text
    return response.json()


# --------------------------------------------------------------------------- #
# Create, auto code, QR payload, activity log
# --------------------------------------------------------------------------- #


async def test_create_generates_asset_code_qr_and_created_log(app_harness) -> None:
    harness = app_harness
    _payload_, owner = await register_owner(harness)
    company_id, office_id, category_id = await _context(harness, owner)

    first = await _create(harness, owner, office_id, category_id)
    second = await _create(harness, owner, office_id, category_id, asset_name="Laptop Kedua")

    assert first["asset_code"] == "AST-MAIN-0001"
    assert second["asset_code"] == "AST-MAIN-0002"
    assert first["qr_payload"] == f"assettrack://assets/{first['id']}"
    assert first["home_office_id"] == first["current_office_id"] == str(office_id)
    assert first["home_office_name"] == "Kantor Pusat"
    assert first["category_name"]
    assert first["archived_at"] is None
    assert first["photos"] == []

    async with harness.maker() as session:
        logs = list(
            await session.scalars(
                select(AssetActivityLog).where(AssetActivityLog.asset_id == UUID(first["id"]))
            )
        )
    assert [log.action for log in logs] == ["ASSET_CREATED"]
    assert logs[0].company_id == company_id
    assert logs[0].actor_user_id == UUID(owner["user"]["id"])
    assert logs[0].new_values["asset_code"] == "AST-MAIN-0001"


async def test_manual_asset_code_is_normalised_and_unique(app_harness) -> None:
    harness = app_harness
    _payload_, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)

    created = await _create(
        harness,
        owner,
        office_id,
        category_id,
        asset_code="  lap-001 ",
    )
    assert created["asset_code"] == "LAP-001"

    duplicate = await harness.client.post(
        ASSETS,
        json=_payload(office_id, category_id, asset_code="LAP-001"),
        headers=bearer(owner),
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "ASSET_CODE_TAKEN"

    await harness.client.delete(f"{ASSETS}/{created['id']}", headers=bearer(owner))
    reused = await harness.client.post(
        ASSETS,
        json=_payload(office_id, category_id, asset_code="LAP-001"),
        headers=bearer(owner),
    )
    assert reused.status_code == 201, reused.text
    assert reused.json()["asset_code"] == "LAP-001"


async def test_create_rejects_invalid_condition_status_matrix(app_harness) -> None:
    harness = app_harness
    _payload_, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)

    for condition in ("damaged", "under_repair"):
        response = await harness.client.post(
            ASSETS,
            json=_payload(
                office_id,
                category_id,
                condition=condition,
                operational_status="available",
            ),
            headers=bearer(owner),
        )
        assert response.status_code == 422, response.text
        assert response.json()["error"]["code"] == "ASSET_CONDITION_STATUS_INVALID"

    allowed = await harness.client.post(
        ASSETS,
        json=_payload(
            office_id,
            category_id,
            condition="damaged",
            operational_status="under_maintenance",
        ),
        headers=bearer(owner),
    )
    assert allowed.status_code == 201, allowed.text
    assert allowed.json()["condition"] == "damaged"


async def test_create_validates_depreciation_fields_and_residual(app_harness) -> None:
    harness = app_harness
    _payload_, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)

    missing = await harness.client.post(
        ASSETS,
        json=_payload(office_id, category_id, is_depreciable=True),
        headers=bearer(owner),
    )
    assert missing.status_code == 422
    error = missing.json()["error"]
    assert error["code"] == "ASSET_DEPRECIATION_FIELDS_REQUIRED"
    assert error["details"]["fields"] == [
        "purchase_date",
        "purchase_price",
        "useful_life_months",
    ]

    residual = await harness.client.post(
        ASSETS,
        json=_payload(
            office_id,
            category_id,
            is_depreciable=True,
            purchase_date="2024-01-01",
            purchase_price="1000000.00",
            residual_value="2000000.00",
            useful_life_months=60,
        ),
        headers=bearer(owner),
    )
    assert residual.status_code == 422
    assert residual.json()["error"]["code"] == "ASSET_RESIDUAL_EXCEEDS_PURCHASE"


async def test_create_rejects_category_from_another_tenant(app_harness) -> None:
    harness = app_harness
    _payload_a, owner_a = await register_owner(harness, company_name="Tenant A")
    _payload_b, owner_b = await register_owner(harness, company_name="Tenant B")
    _company_a, office_a, _category_a = await _context(harness, owner_a)
    _company_b, _office_b, category_b = await _context(harness, owner_b)

    response = await harness.client.post(
        ASSETS,
        json=_payload(office_a, category_b),
        headers=bearer(owner_a),
    )
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "CATEGORY_NOT_FOUND"


# --------------------------------------------------------------------------- #
# Entitlement quota and Soft Lock
# --------------------------------------------------------------------------- #


async def test_free_plan_rejects_the_26th_active_asset(app_harness) -> None:
    harness = app_harness
    _payload_, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)

    for number in range(1, 26):
        await _create(
            harness,
            owner,
            office_id,
            category_id,
            asset_name=f"Laptop {number}",
        )

    rejected = await harness.client.post(
        ASSETS,
        json=_payload(office_id, category_id, asset_name="Laptop Ke-26"),
        headers=bearer(owner),
    )
    assert rejected.status_code == 403
    error = rejected.json()["error"]
    assert error["code"] == "ASSET_QUOTA_EXCEEDED"
    assert error["details"] == {"limit": 25, "used": 25, "upgrade_required": True}


async def test_soft_lock_rejects_asset_creation(app_harness) -> None:
    harness = app_harness
    _payload_, owner = await register_owner(harness)
    company_id, office_id, category_id = await _context(harness, owner)

    async with harness.maker() as session:
        subscription = await session.scalar(
            select(Subscription).where(Subscription.company_id == company_id)
        )
        assert subscription is not None
        subscription.soft_locked = True
        await session.commit()

    response = await harness.client.post(
        ASSETS,
        json=_payload(office_id, category_id),
        headers=bearer(owner),
    )
    assert response.status_code == 403
    error = response.json()["error"]
    assert error["code"] == "SUBSCRIPTION_SOFT_LOCKED"
    assert error["details"]["resource"] == "assets"
    assert error["details"]["upgrade_required"] is True


# --------------------------------------------------------------------------- #
# List, search, filter, pagination, archive
# --------------------------------------------------------------------------- #


async def test_list_supports_search_filters_pagination_and_archived(app_harness) -> None:
    harness = app_harness
    _payload_, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)

    laptop = await _create(harness, owner, office_id, category_id, asset_name="Laptop Alpha")
    await _create(
        harness,
        owner,
        office_id,
        category_id,
        asset_name="Printer Beta",
        condition="damaged",
        operational_status="under_maintenance",
    )
    gamma = await _create(harness, owner, office_id, category_id, asset_name="Kursi Gamma")

    search = await harness.client.get(ASSETS, params={"search": "laptop"}, headers=bearer(owner))
    assert search.status_code == 200, search.text
    assert search.json()["total"] == 1
    assert search.json()["items"][0]["id"] == laptop["id"]

    damaged = await harness.client.get(
        ASSETS, params={"condition": "damaged"}, headers=bearer(owner)
    )
    assert damaged.json()["total"] == 1
    assert damaged.json()["items"][0]["condition"] == "damaged"

    available = await harness.client.get(
        ASSETS, params={"operational_status": "available"}, headers=bearer(owner)
    )
    assert available.json()["total"] == 2

    page = await harness.client.get(ASSETS, params={"limit": 1, "offset": 1}, headers=bearer(owner))
    assert page.status_code == 200, page.text
    assert page.json()["total"] == 3
    assert len(page.json()["items"]) == 1
    assert page.json()["limit"] == 1
    assert page.json()["offset"] == 1

    archived = await harness.client.delete(f"{ASSETS}/{gamma['id']}", headers=bearer(owner))
    assert archived.status_code == 200, archived.text
    assert archived.json()["archived_at"] is not None

    active_only = await harness.client.get(ASSETS, headers=bearer(owner))
    assert active_only.json()["total"] == 2

    with_archived = await harness.client.get(
        ASSETS, params={"include_archived": "true"}, headers=bearer(owner)
    )
    assert with_archived.json()["total"] == 3


# --------------------------------------------------------------------------- #
# Detail, depreciation, update transitions
# --------------------------------------------------------------------------- #


async def test_detail_returns_depreciation_snapshot(app_harness) -> None:
    harness = app_harness
    _payload_, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)

    created = await _create(
        harness,
        owner,
        office_id,
        category_id,
        is_depreciable=True,
        purchase_date="2024-01-01",
        purchase_price="15000000.00",
        residual_value="1000000.00",
        useful_life_months=60,
    )
    detail = await harness.client.get(f"{ASSETS}/{created['id']}", headers=bearer(owner))
    assert detail.status_code == 200, detail.text
    body = detail.json()
    depreciation = body["depreciation"]

    assert depreciation["method"] == "straight_line"
    assert depreciation["purchase_date"] == "2024-01-01"
    assert depreciation["residual_value"] == "1000000.00"
    assert depreciation["annual_depreciation"] == "2800000.00"
    assert depreciation["monthly_depreciation"] == "233333.33"
    assert Decimal(depreciation["current_book_value"]) >= Decimal("1000000.00")
    assert Decimal(depreciation["accumulated_depreciation"]) > 0
    assert body["current_book_value"] == depreciation["current_book_value"]

    listing = await harness.client.get(
        ASSETS, params={"search": created["asset_code"]}, headers=bearer(owner)
    )
    assert listing.status_code == 200, listing.text
    assert listing.json()["items"][0]["current_book_value"] == body["current_book_value"]

    updated = await harness.client.patch(
        f"{ASSETS}/{created['id']}",
        json={"residual_value": "2500000.00"},
        headers=bearer(owner),
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["depreciation"]["residual_value"] == "2500000.00"


async def test_condition_change_auto_moves_available_asset_to_maintenance(
    app_harness,
) -> None:
    harness = app_harness
    _payload_, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)
    asset = await _create(harness, owner, office_id, category_id)

    damaged = await harness.client.patch(
        f"{ASSETS}/{asset['id']}",
        json={"condition": "damaged"},
        headers=bearer(owner),
    )
    assert damaged.status_code == 200, damaged.text
    assert damaged.json()["condition"] == "damaged"
    assert damaged.json()["operational_status"] == "under_maintenance"

    invalid = await harness.client.patch(
        f"{ASSETS}/{asset['id']}",
        json={"operational_status": "available"},
        headers=bearer(owner),
    )
    assert invalid.status_code == 422
    assert invalid.json()["error"]["code"] == "ASSET_CONDITION_STATUS_INVALID"

    repaired = await harness.client.patch(
        f"{ASSETS}/{asset['id']}",
        json={"condition": "good"},
        headers=bearer(owner),
    )
    assert repaired.status_code == 200, repaired.text
    assert repaired.json()["operational_status"] == "under_maintenance"

    available = await harness.client.patch(
        f"{ASSETS}/{asset['id']}",
        json={"operational_status": "available"},
        headers=bearer(owner),
    )
    assert available.status_code == 200, available.text


async def test_borrowed_asset_cannot_be_marked_available_manually(app_harness) -> None:
    harness = app_harness
    _payload_, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)
    asset = await _create(harness, owner, office_id, category_id)

    borrowed = await harness.client.patch(
        f"{ASSETS}/{asset['id']}",
        json={"operational_status": "borrowed"},
        headers=bearer(owner),
    )
    assert borrowed.status_code == 200, borrowed.text

    conflict = await harness.client.patch(
        f"{ASSETS}/{asset['id']}",
        json={"operational_status": "available"},
        headers=bearer(owner),
    )
    assert conflict.status_code == 409
    assert conflict.json()["error"]["code"] == "ASSET_BORROWED_RETURN_REQUIRED"

    blocked_archive = await harness.client.delete(f"{ASSETS}/{asset['id']}", headers=bearer(owner))
    assert blocked_archive.status_code == 409
    assert blocked_archive.json()["error"]["code"] == "ASSET_BORROWED_CANNOT_ARCHIVE"


async def test_terminal_status_is_restricted_to_admin_roles(app_harness) -> None:
    harness = app_harness
    _payload_, owner = await register_owner(harness)
    company_id, office_id, category_id = await _context(harness, owner)
    asset = await _create(harness, owner, office_id, category_id)

    manager_email = unique_email("manager")
    await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.INVENTORY_MANAGER,
        office_id=office_id,
        email=manager_email,
    )
    manager = await login(harness.client, email=manager_email)

    forbidden = await harness.client.patch(
        f"{ASSETS}/{asset['id']}",
        json={"operational_status": "retired"},
        headers=bearer(manager),
    )
    assert forbidden.status_code == 403
    assert forbidden.json()["error"]["code"] == "ASSET_TERMINAL_STATUS_FORBIDDEN"

    retired = await harness.client.patch(
        f"{ASSETS}/{asset['id']}",
        json={"operational_status": "retired"},
        headers=bearer(owner),
    )
    assert retired.status_code == 200, retired.text
    assert retired.json()["operational_status"] == "retired"

    reactivated = await harness.client.patch(
        f"{ASSETS}/{asset['id']}",
        json={"operational_status": "available"},
        headers=bearer(owner),
    )
    assert reactivated.status_code == 200, reactivated.text
    assert reactivated.json()["operational_status"] == "available"


async def test_update_rejects_duplicate_asset_code_and_archived_asset(
    app_harness,
) -> None:
    harness = app_harness
    _payload_, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)
    first = await _create(harness, owner, office_id, category_id)
    second = await _create(harness, owner, office_id, category_id, asset_name="Laptop Kedua")

    duplicate = await harness.client.patch(
        f"{ASSETS}/{second['id']}",
        json={"asset_code": first["asset_code"]},
        headers=bearer(owner),
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "ASSET_CODE_TAKEN"

    await harness.client.delete(f"{ASSETS}/{second['id']}", headers=bearer(owner))
    blocked = await harness.client.patch(
        f"{ASSETS}/{second['id']}",
        json={"asset_name": "Tidak Boleh"},
        headers=bearer(owner),
    )
    assert blocked.status_code == 409
    assert blocked.json()["error"]["code"] == "ASSET_ARCHIVED"


# --------------------------------------------------------------------------- #
# Office scope and tenant isolation
# --------------------------------------------------------------------------- #


async def test_office_scoped_roles_are_limited_to_their_office(app_harness) -> None:
    harness = app_harness
    _payload_, owner = await register_owner(harness)
    company_id, office_a, category_id = await _context(harness, owner)
    office_b = await create_office(
        harness.maker,
        company_id=company_id,
        name="Kantor Cabang",
        code="BRANCH",
    )

    manager_email = unique_email("manager")
    await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.INVENTORY_MANAGER,
        office_id=office_a,
        email=manager_email,
    )
    manager = await login(harness.client, email=manager_email)

    cross_office_create = await harness.client.post(
        ASSETS,
        json=_payload(office_b.id, category_id),
        headers=bearer(manager),
    )
    assert cross_office_create.status_code == 403
    assert cross_office_create.json()["error"]["code"] == "OFFICE_ACCESS_DENIED"

    own_asset = await _create(harness, manager, office_a, category_id)
    foreign_asset = await _create(
        harness,
        owner,
        office_b.id,
        category_id,
        asset_name="Aset Kantor Cabang",
    )

    listing = await harness.client.get(ASSETS, headers=bearer(manager))
    assert listing.status_code == 200, listing.text
    assert {item["id"] for item in listing.json()["items"]} == {own_asset["id"]}

    foreign_detail = await harness.client.get(
        f"{ASSETS}/{foreign_asset['id']}", headers=bearer(manager)
    )
    assert foreign_detail.status_code == 403
    assert foreign_detail.json()["error"]["code"] == "OFFICE_ACCESS_DENIED"

    foreign_update = await harness.client.patch(
        f"{ASSETS}/{foreign_asset['id']}",
        json={"asset_name": "Diubah"},
        headers=bearer(manager),
    )
    assert foreign_update.status_code == 403

    foreign_delete = await harness.client.delete(
        f"{ASSETS}/{foreign_asset['id']}", headers=bearer(manager)
    )
    assert foreign_delete.status_code == 403

    own_detail = await harness.client.get(f"{ASSETS}/{own_asset['id']}", headers=bearer(manager))
    assert own_detail.status_code == 200, own_detail.text


async def test_assets_are_isolated_between_tenants(app_harness) -> None:
    harness = app_harness
    _payload_a, owner_a = await register_owner(harness, company_name="Tenant A")
    _payload_b, owner_b = await register_owner(harness, company_name="Tenant B")
    _company_a, office_a, category_a = await _context(harness, owner_a)

    asset = await _create(harness, owner_a, office_a, category_a)

    detail = await harness.client.get(f"{ASSETS}/{asset['id']}", headers=bearer(owner_b))
    assert detail.status_code == 404
    assert detail.json()["error"]["code"] == "ASSET_NOT_FOUND"

    listing = await harness.client.get(ASSETS, headers=bearer(owner_b))
    assert listing.status_code == 200, listing.text
    assert listing.json()["total"] == 0

    update = await harness.client.patch(
        f"{ASSETS}/{asset['id']}",
        json={"asset_name": "Diubah tenant lain"},
        headers=bearer(owner_b),
    )
    assert update.status_code == 404

    delete = await harness.client.delete(f"{ASSETS}/{asset['id']}", headers=bearer(owner_b))
    assert delete.status_code == 404


# --------------------------------------------------------------------------- #
# Category and office reference validation
# --------------------------------------------------------------------------- #


async def test_create_rejects_inactive_category(app_harness) -> None:
    harness = app_harness
    _payload_, owner = await register_owner(harness)
    company_id, office_id, category_id = await _context(harness, owner)

    async with harness.maker() as session:
        category = await session.get(AssetCategory, category_id)
        assert category is not None
        category.is_active = False
        await session.commit()

    response = await harness.client.post(
        ASSETS,
        json=_payload(office_id, category_id),
        headers=bearer(owner),
    )
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "CATEGORY_NOT_FOUND"


async def test_create_rejects_inactive_home_office(app_harness) -> None:
    harness = app_harness
    _payload_, owner = await register_owner(harness)
    company_id, _office_id, category_id = await _context(harness, owner)
    inactive_office = await create_office(
        harness.maker,
        company_id=company_id,
        name="Kantor Tutup",
        code="CLOSED",
        is_active=False,
    )

    response = await harness.client.post(
        ASSETS,
        json=_payload(inactive_office.id, category_id),
        headers=bearer(owner),
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "OFFICE_INACTIVE"


async def test_activity_log_records_attribute_and_status_changes(app_harness) -> None:
    harness = app_harness
    _payload_, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)
    asset = await _create(harness, owner, office_id, category_id)

    renamed = await harness.client.patch(
        f"{ASSETS}/{asset['id']}",
        json={"asset_name": "Laptop Produksi"},
        headers=bearer(owner),
    )
    assert renamed.status_code == 200, renamed.text

    damaged = await harness.client.patch(
        f"{ASSETS}/{asset['id']}",
        json={"condition": "damaged"},
        headers=bearer(owner),
    )
    assert damaged.status_code == 200, damaged.text

    async with harness.maker() as session:
        logs = list(
            await session.scalars(
                select(AssetActivityLog)
                .where(AssetActivityLog.asset_id == UUID(asset["id"]))
                .order_by(AssetActivityLog.created_at)
            )
        )
    actions = [log.action for log in logs]
    assert actions == [
        "ASSET_CREATED",
        "ASSET_UPDATED",
        "ASSET_CONDITION_STATUS_CHANGED",
    ]
    assert logs[1].old_values == {"asset_name": "Laptop Uji"}
    assert logs[1].new_values == {"asset_name": "Laptop Produksi"}
    assert logs[2].new_values == {
        "condition": "damaged",
        "operational_status": "under_maintenance",
    }


# --------------------------------------------------------------------------- #
# Module 06 acceptance (task 4.1, Part A1)
# --------------------------------------------------------------------------- #

ACCEPTANCE_JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 32 + b"\xff\xd9"
MAX_PHOTO_BYTES = 5 * 1024 * 1024


async def test_ac02_impaired_assets_cannot_be_available_and_move_to_maintenance(
    app_harness,
) -> None:
    """AC-02: ``damaged``/``under_repair`` never become ``available``."""
    harness = app_harness
    _payload_, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)

    for condition in ("damaged", "under_repair"):
        asset = await _create(harness, owner, office_id, category_id)
        endpoint = f"{ASSETS}/{asset['id']}"

        impaired = await harness.client.patch(
            endpoint,
            json={"condition": condition},
            headers=bearer(owner),
        )
        assert impaired.status_code == 200, impaired.text
        assert impaired.json()["condition"] == condition
        assert impaired.json()["operational_status"] == "under_maintenance"

        rejected = await harness.client.patch(
            endpoint,
            json={"operational_status": "available"},
            headers=bearer(owner),
        )
        assert rejected.status_code == 422, rejected.text
        error = rejected.json()["error"]
        assert error["code"] == "ASSET_CONDITION_STATUS_INVALID"
        assert error["details"]["condition"] == condition
        assert error["details"]["reason"] == "impaired_asset_cannot_be_available"

        detail = await harness.client.get(endpoint, headers=bearer(owner))
        assert detail.status_code == 200, detail.text
        assert detail.json()["operational_status"] == "under_maintenance"


async def test_ac02_inventory_manager_cannot_set_retired_or_lost(app_harness) -> None:
    """AC-02: terminal statuses are reserved for admin roles."""
    harness = app_harness
    _payload_, owner = await register_owner(harness)
    company_id, office_id, category_id = await _context(harness, owner)

    manager_email = unique_email("manager")
    await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.INVENTORY_MANAGER,
        office_id=office_id,
        email=manager_email,
    )
    manager = await login(harness.client, email=manager_email)

    for status in ("retired", "lost"):
        asset = await _create(harness, owner, office_id, category_id)
        response = await harness.client.patch(
            f"{ASSETS}/{asset['id']}",
            json={"operational_status": status},
            headers=bearer(manager),
        )
        assert response.status_code == 403, response.text
        error = response.json()["error"]
        assert error["code"] == "ASSET_TERMINAL_STATUS_FORBIDDEN"
        assert error["details"]["current_role"] == "inventory_manager"

        detail = await harness.client.get(f"{ASSETS}/{asset['id']}", headers=bearer(manager))
        assert detail.status_code == 200, detail.text
        assert detail.json()["operational_status"] == "available"


async def test_office_admin_is_limited_to_its_office(app_harness) -> None:
    """The ``office_admin`` role shares the same office boundary as a manager."""
    harness = app_harness
    _payload_, owner = await register_owner(harness)
    company_id, office_a, category_id = await _context(harness, owner)
    office_b = await create_office(
        harness.maker,
        company_id=company_id,
        name="Kantor Cabang",
        code="BRANCH",
    )

    admin_email = unique_email("office-admin")
    await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.OFFICE_ADMIN,
        office_id=office_a,
        email=admin_email,
    )
    office_admin = await login(harness.client, email=admin_email)

    cross_office_create = await harness.client.post(
        ASSETS,
        json=_payload(office_b.id, category_id),
        headers=bearer(office_admin),
    )
    assert cross_office_create.status_code == 403
    assert cross_office_create.json()["error"]["code"] == "OFFICE_ACCESS_DENIED"

    own_asset = await _create(harness, office_admin, office_a, category_id)
    foreign_asset = await _create(
        harness,
        owner,
        office_b.id,
        category_id,
        asset_name="Aset Kantor Cabang",
    )

    listing = await harness.client.get(ASSETS, headers=bearer(office_admin))
    assert listing.status_code == 200, listing.text
    assert {item["id"] for item in listing.json()["items"]} == {own_asset["id"]}

    foreign = f"{ASSETS}/{foreign_asset['id']}"
    calls = [
        ("GET", foreign, None),
        ("PATCH", foreign, {"asset_name": "Diubah"}),
        ("DELETE", foreign, None),
    ]
    for method, url, body in calls:
        response = await harness.client.request(
            method, url, json=body, headers=bearer(office_admin)
        )
        assert response.status_code == 403, (method, response.text)
        assert response.json()["error"]["code"] == "OFFICE_ACCESS_DENIED"

    detail = await harness.client.get(f"{ASSETS}/{own_asset['id']}", headers=bearer(office_admin))
    assert detail.status_code == 200, detail.text


async def test_photo_upload_rejects_invalid_files_and_the_sixth_photo(
    app_harness,
) -> None:
    """Task 4.1 acceptance: non-images, >5 MB, and the 5-photo cap are refused."""
    harness = app_harness
    _payload_, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)
    asset = await _create(harness, owner, office_id, category_id)
    endpoint = f"{ASSETS}/{asset['id']}/photos"

    async def upload(data: bytes) -> dict:
        response = await harness.client.post(
            endpoint,
            files={"file": ("gambar.jpg", data, "image/jpeg")},
            headers=bearer(owner),
        )
        return response

    fake_image = await upload(b"MZ\x90\x00executable")
    assert fake_image.status_code == 422, fake_image.text
    assert fake_image.json()["error"]["code"] == "ASSET_PHOTO_INVALID_TYPE"

    empty = await upload(b"")
    assert empty.status_code == 422, empty.text
    assert empty.json()["error"]["code"] == "ASSET_PHOTO_EMPTY"

    oversized = await upload(b"\xff\xd8\xff" + b"0" * MAX_PHOTO_BYTES)
    assert oversized.status_code == 413, oversized.text
    assert oversized.json()["error"]["code"] == "ASSET_PHOTO_TOO_LARGE"

    assert harness.storage.objects == {}

    for _ in range(5):
        saved = await upload(ACCEPTANCE_JPEG)
        assert saved.status_code == 201, saved.text

    sixth = await upload(ACCEPTANCE_JPEG)
    assert sixth.status_code == 409, sixth.text
    assert sixth.json()["error"]["code"] == "ASSET_PHOTO_LIMIT_REACHED"
    assert len(harness.storage.objects) == 5
