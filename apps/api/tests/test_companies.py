"""Live-PostgreSQL integration tests for company and category management."""

from __future__ import annotations

from uuid import UUID, uuid4

from sqlalchemy import select, text

from app.db.models import Asset, Office, UserRole
from tests.support import (
    API,
    bearer,
    create_user,
    login,
    register_owner,
    unique_email,
)

COMPANY = f"{API}/company"
CATEGORIES = f"{COMPANY}/categories"


async def test_owner_reads_and_updates_company_profile(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)

    before = await harness.client.get(COMPANY, headers=bearer(owner))
    updated = await harness.client.patch(
        COMPANY,
        json={
            "name": "PT AssetTrack Indonesia",
            "phone": "021-555-0101",
            "address": "Jl. Merdeka No. 10, Jakarta",
        },
        headers=bearer(owner),
    )

    assert before.status_code == 200, before.text
    assert before.json()["name"] == "PT Acme Indonesia"
    assert updated.status_code == 200, updated.text
    assert updated.json()["name"] == "PT AssetTrack Indonesia"
    assert updated.json()["phone"] == "021-555-0101"
    assert updated.json()["address"] == "Jl. Merdeka No. 10, Jakarta"
    assert updated.json()["email"] == owner["user"]["email"]


async def test_owner_manages_categories_and_duplicate_names_are_case_insensitive(
    app_harness,
) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)

    created = await harness.client.post(
        CATEGORIES,
        json={"name": "Peralatan Lab", "description": "Instrumen laboratorium"},
        headers=bearer(owner),
    )
    duplicate = await harness.client.post(
        CATEGORIES,
        json={"name": "peralatan lab"},
        headers=bearer(owner),
    )

    assert created.status_code == 201, created.text
    assert created.json()["name"] == "Peralatan Lab"
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "CATEGORY_NAME_TAKEN"

    category_id = created.json()["id"]
    duplicate_update = await harness.client.patch(
        f"{CATEGORIES}/{category_id}",
        json={"name": "Furnitur"},
        headers=bearer(owner),
    )
    assert duplicate_update.status_code == 409
    assert duplicate_update.json()["error"]["code"] == "CATEGORY_NAME_TAKEN"

    listing = await harness.client.get(CATEGORIES, headers=bearer(owner))
    assert listing.status_code == 200, listing.text
    assert category_id in {category["id"] for category in listing.json()}

    updated = await harness.client.patch(
        f"{CATEGORIES}/{category_id}",
        json={"name": "Peralatan Laboratorium", "description": "Peralatan riset"},
        headers=bearer(owner),
    )
    deactivated = await harness.client.delete(
        f"{CATEGORIES}/{category_id}",
        headers=bearer(owner),
    )

    assert updated.status_code == 200, updated.text
    assert updated.json()["name"] == "Peralatan Laboratorium"
    assert updated.json()["description"] == "Peralatan riset"
    assert deactivated.status_code == 200, deactivated.text
    assert deactivated.json()["is_active"] is False


async def test_company_and_categories_are_isolated_between_tenants(app_harness) -> None:
    harness = app_harness
    _payload_a, owner_a = await register_owner(harness, company_name="Perusahaan A")
    _payload_b, owner_b = await register_owner(harness, company_name="Perusahaan B")

    category_a = await harness.client.post(
        CATEGORIES,
        json={"name": "Kategori Bersama"},
        headers=bearer(owner_a),
    )
    category_b = await harness.client.post(
        CATEGORIES,
        json={"name": "kategori bersama"},
        headers=bearer(owner_b),
    )
    update_profile_a = await harness.client.patch(
        COMPANY,
        json={"name": "Perusahaan A Diperbarui"},
        headers=bearer(owner_a),
    )
    profile_a = await harness.client.get(COMPANY, headers=bearer(owner_a))
    profile_b = await harness.client.get(COMPANY, headers=bearer(owner_b))
    categories_a = await harness.client.get(CATEGORIES, headers=bearer(owner_a))

    assert category_a.status_code == 201, category_a.text
    assert category_b.status_code == 201, category_b.text
    assert category_a.json()["id"] != category_b.json()["id"]
    assert update_profile_a.status_code == 200, update_profile_a.text
    assert profile_a.status_code == 200, profile_a.text
    assert profile_b.status_code == 200, profile_b.text
    assert profile_a.json()["name"] == "Perusahaan A Diperbarui"
    assert profile_b.json()["name"] == "Perusahaan B"
    assert category_a.json()["id"] in {
        category["id"] for category in categories_a.json()
    }
    assert category_b.json()["id"] not in {
        category["id"] for category in categories_a.json()
    }

    cross_tenant_update = await harness.client.patch(
        f"{CATEGORIES}/{category_b.json()['id']}",
        json={"name": "Diubah oleh Tenant A"},
        headers=bearer(owner_a),
    )
    cross_tenant_delete = await harness.client.delete(
        f"{CATEGORIES}/{category_b.json()['id']}",
        headers=bearer(owner_a),
    )

    assert cross_tenant_update.status_code == 404
    assert cross_tenant_update.json()["error"]["code"] == "CATEGORY_NOT_FOUND"
    assert cross_tenant_delete.status_code == 404
    assert cross_tenant_delete.json()["error"]["code"] == "CATEGORY_NOT_FOUND"


async def test_company_admin_can_update_company_and_manage_categories(
    app_harness,
) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = UUID(owner["user"]["company_id"])
    admin_email = unique_email("company-admin")
    await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.COMPANY_ADMIN,
        email=admin_email,
    )
    admin = await login(harness.client, email=admin_email)

    profile = await harness.client.get(COMPANY, headers=bearer(admin))
    updated_profile = await harness.client.patch(
        COMPANY,
        json={"address": "Jl. Anggrek No. 8"},
        headers=bearer(admin),
    )
    category = await harness.client.post(
        CATEGORIES,
        json={"name": "Inventaris Khusus"},
        headers=bearer(admin),
    )

    assert profile.status_code == 200, profile.text
    assert updated_profile.status_code == 200, updated_profile.text
    assert updated_profile.json()["address"] == "Jl. Anggrek No. 8"
    assert category.status_code == 201, category.text
    assert category.json()["name"] == "Inventaris Khusus"


async def test_category_in_use_by_unarchived_asset_cannot_be_deleted(
    app_harness,
) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    category = await harness.client.post(
        CATEGORIES,
        json={"name": "Kategori Terpakai"},
        headers=bearer(owner),
    )
    assert category.status_code == 201, category.text
    category_id = UUID(category.json()["id"])

    company_id = UUID(owner["user"]["company_id"])
    async with harness.maker() as session:
        office = await session.scalar(
            select(Office).where(Office.company_id == company_id).limit(1)
        )
        assert office is not None
        asset = Asset(
            company_id=company_id,
            home_office_id=office.id,
            current_office_id=office.id,
            category_id=category_id,
            asset_code="AST-TEST-0001",
            qr_payload=f"assettrack://assets/{uuid4()}",
            asset_name="Laptop Uji",
            is_depreciable=False,
        )
        session.add(asset)
        await session.commit()
        asset_id = asset.id

    blocked = await harness.client.delete(
        f"{CATEGORIES}/{category_id}",
        headers=bearer(owner),
    )
    assert blocked.status_code == 409
    assert blocked.json()["error"]["code"] == "CATEGORY_IN_USE"

    async with harness.maker() as session:
        await session.execute(
            text("UPDATE assets SET archived_at = now() WHERE id = :asset_id"),
            {"asset_id": asset_id},
        )
        await session.commit()

    archived_category = await harness.client.delete(
        f"{CATEGORIES}/{category_id}",
        headers=bearer(owner),
    )
    assert archived_category.status_code == 200, archived_category.text
    assert archived_category.json()["is_active"] is False


async def test_office_admin_cannot_access_company_management(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = UUID(owner["user"]["company_id"])
    offices = await harness.client.get(f"{API}/offices", headers=bearer(owner))
    assert offices.status_code == 200, offices.text
    primary_office_id = UUID(offices.json()[0]["id"])

    admin_email = unique_email("office-admin")
    await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.OFFICE_ADMIN,
        office_id=primary_office_id,
        email=admin_email,
    )
    admin = await login(harness.client, email=admin_email)

    response = await harness.client.get(COMPANY, headers=bearer(admin))

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "ROLE_FORBIDDEN"


async def test_office_scoped_roles_can_list_categories_for_asset_forms(
    app_harness,
) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = UUID(owner["user"]["company_id"])
    offices = await harness.client.get(f"{API}/offices", headers=bearer(owner))
    assert offices.status_code == 200, offices.text
    office_id = UUID(offices.json()[0]["id"])

    owner_categories = await harness.client.get(CATEGORIES, headers=bearer(owner))
    assert owner_categories.status_code == 200, owner_categories.text
    expected_ids = {category["id"] for category in owner_categories.json()}

    for role, prefix in (
        (UserRole.OFFICE_ADMIN, "office-admin-categories"),
        (UserRole.INVENTORY_MANAGER, "inventory-manager-categories"),
    ):
        email = unique_email(prefix)
        await create_user(
            harness.maker,
            company_id=company_id,
            role=role,
            office_id=office_id,
            email=email,
        )
        member = await login(harness.client, email=email)

        listing = await harness.client.get(CATEGORIES, headers=bearer(member))
        assert listing.status_code == 200, listing.text
        assert {category["id"] for category in listing.json()} == expected_ids

        mutation = await harness.client.post(
            CATEGORIES,
            json={"name": f"Kategori {prefix}"},
            headers=bearer(member),
        )
        assert mutation.status_code == 403
        assert mutation.json()["error"]["code"] == "ROLE_FORBIDDEN"
