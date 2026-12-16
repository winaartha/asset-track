"""Live-PostgreSQL integration tests for the append-only activity log (task 2.4).

Covers every mutation that must produce a row (create/update/condition/archive/
photo upload/delete), actor attribution, newest-first pagination, read-only
endpoint semantics, office scope, and tenant isolation.
"""

from __future__ import annotations

from uuid import UUID

from app.db.models import UserRole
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
OFFICES = f"{API}/offices"

JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 32 + b"\xff\xd9"


async def _context(harness, owner: dict) -> tuple[UUID, UUID, UUID]:
    company_id = UUID(owner["user"]["company_id"])
    offices = await harness.client.get(OFFICES, headers=bearer(owner))
    assert offices.status_code == 200, offices.text
    office_id = UUID(offices.json()[0]["id"])
    categories = await harness.client.get(CATEGORIES, headers=bearer(owner))
    assert categories.status_code == 200, categories.text
    category_id = UUID(categories.json()[0]["id"])
    return company_id, office_id, category_id


async def _create_asset(harness, owner: dict, office_id: UUID, category_id: UUID) -> dict:
    response = await harness.client.post(
        ASSETS,
        json={
            "home_office_id": str(office_id),
            "category_id": str(category_id),
            "asset_name": "Laptop Log",
            "is_depreciable": False,
        },
        headers=bearer(owner),
    )
    assert response.status_code == 201, response.text
    return response.json()


async def _logs(harness, owner: dict, asset_id: str, **params) -> dict:
    response = await harness.client.get(
        f"{ASSETS}/{asset_id}/activity-logs",
        params=params,
        headers=bearer(owner),
    )
    assert response.status_code == 200, response.text
    return response.json()


# --------------------------------------------------------------------------- #
# Create/update/condition/archive logging
# --------------------------------------------------------------------------- #


async def test_create_logs_actor_and_snapshot(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)
    asset = await _create_asset(harness, owner, office_id, category_id)

    page = await _logs(harness, owner, asset["id"])
    assert page["total"] == 1
    log = page["items"][0]
    assert log["action"] == "ASSET_CREATED"
    assert log["asset_id"] == asset["id"]
    assert log["actor_user_id"] == owner["user"]["id"]
    assert log["actor_name"] == "Budi Santoso"
    assert log["description"]
    assert log["old_values"] is None
    assert log["new_values"]["asset_code"] == asset["asset_code"]
    assert log["created_at"]


async def test_attribute_and_condition_changes_are_logged(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)
    asset = await _create_asset(harness, owner, office_id, category_id)

    renamed = await harness.client.patch(
        f"{ASSETS}/{asset['id']}",
        json={"asset_name": "Laptop Produksi", "serial_number": "SN-NEW"},
        headers=bearer(owner),
    )
    assert renamed.status_code == 200, renamed.text

    damaged = await harness.client.patch(
        f"{ASSETS}/{asset['id']}",
        json={"condition": "damaged"},
        headers=bearer(owner),
    )
    assert damaged.status_code == 200, damaged.text

    page = await _logs(harness, owner, asset["id"])
    assert page["total"] == 3
    actions = [item["action"] for item in page["items"]]
    assert actions == [
        "ASSET_CONDITION_STATUS_CHANGED",
        "ASSET_UPDATED",
        "ASSET_CREATED",
    ]

    status_log = page["items"][0]
    assert status_log["old_values"] == {
        "condition": "good",
        "operational_status": "available",
    }
    assert status_log["new_values"] == {
        "condition": "damaged",
        "operational_status": "under_maintenance",
    }

    attribute_log = page["items"][1]
    assert attribute_log["old_values"] == {
        "asset_name": "Laptop Log",
        "serial_number": None,
    }
    assert attribute_log["new_values"] == {
        "asset_name": "Laptop Produksi",
        "serial_number": "SN-NEW",
    }


async def test_archive_is_logged_and_history_stays_readable(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)
    asset = await _create_asset(harness, owner, office_id, category_id)

    archived = await harness.client.delete(f"{ASSETS}/{asset['id']}", headers=bearer(owner))
    assert archived.status_code == 200, archived.text

    page = await _logs(harness, owner, asset["id"])
    assert page["total"] == 2
    assert page["items"][0]["action"] == "ASSET_ARCHIVED"
    assert page["items"][1]["action"] == "ASSET_CREATED"


# --------------------------------------------------------------------------- #
# Photo upload/delete logging
# --------------------------------------------------------------------------- #


async def test_photo_upload_and_delete_are_logged(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)
    asset = await _create_asset(harness, owner, office_id, category_id)

    uploaded = await harness.client.post(
        f"{ASSETS}/{asset['id']}/photos",
        files={"file": ("foto.jpg", JPEG, "image/jpeg")},
        headers=bearer(owner),
    )
    assert uploaded.status_code == 201, uploaded.text
    photo = uploaded.json()

    deleted = await harness.client.delete(
        f"{ASSETS}/{asset['id']}/photos/{photo['id']}",
        headers=bearer(owner),
    )
    assert deleted.status_code == 200, deleted.text

    page = await _logs(harness, owner, asset["id"])
    assert page["total"] == 3
    assert [item["action"] for item in page["items"]] == [
        "ASSET_PHOTO_DELETED",
        "ASSET_PHOTO_ADDED",
        "ASSET_CREATED",
    ]

    added = page["items"][1]
    assert added["new_values"] == {
        "photo_id": photo["id"],
        "object_key": photo["object_key"],
        "content_type": "image/jpeg",
        "file_size_bytes": len(JPEG),
        "sort_order": 0,
    }

    removed = page["items"][0]
    assert removed["old_values"] == added["new_values"]
    assert removed["new_values"] is None


# --------------------------------------------------------------------------- #
# Pagination, read-only endpoint, access scope
# --------------------------------------------------------------------------- #


async def test_pagination_returns_newest_first(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)
    asset = await _create_asset(harness, owner, office_id, category_id)

    for name in ("Update Satu", "Update Dua"):
        response = await harness.client.patch(
            f"{ASSETS}/{asset['id']}",
            json={"asset_name": name},
            headers=bearer(owner),
        )
        assert response.status_code == 200, response.text

    first = await _logs(harness, owner, asset["id"], limit=2, offset=0)
    assert first["total"] == 3
    assert first["limit"] == 2
    assert first["offset"] == 0
    assert [item["new_values"]["asset_name"] for item in first["items"]] == [
        "Update Dua",
        "Update Satu",
    ]

    second = await _logs(harness, owner, asset["id"], limit=2, offset=2)
    assert second["total"] == 3
    assert [item["action"] for item in second["items"]] == ["ASSET_CREATED"]


async def test_activity_log_endpoint_is_read_only(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)
    asset = await _create_asset(harness, owner, office_id, category_id)

    patch = await harness.client.patch(
        f"{ASSETS}/{asset['id']}/activity-logs",
        json={"action": "TAMPERED"},
        headers=bearer(owner),
    )
    assert patch.status_code == 405

    delete = await harness.client.delete(
        f"{ASSETS}/{asset['id']}/activity-logs",
        headers=bearer(owner),
    )
    assert delete.status_code == 405


async def test_activity_logs_respect_office_scope(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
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

    own_asset = await _create_asset(harness, manager, office_a, category_id)
    foreign_asset = await _create_asset(harness, owner, office_b.id, category_id)

    own_logs = await _logs(harness, manager, own_asset["id"])
    assert own_logs["total"] == 1

    forbidden = await harness.client.get(
        f"{ASSETS}/{foreign_asset['id']}/activity-logs",
        headers=bearer(manager),
    )
    assert forbidden.status_code == 403
    assert forbidden.json()["error"]["code"] == "OFFICE_ACCESS_DENIED"


async def test_activity_logs_are_isolated_between_tenants(app_harness) -> None:
    harness = app_harness
    _payload_a, owner_a = await register_owner(harness, company_name="Tenant A")
    _payload_b, owner_b = await register_owner(harness, company_name="Tenant B")
    _company_a, office_a, category_a = await _context(harness, owner_a)
    asset = await _create_asset(harness, owner_a, office_a, category_a)

    response = await harness.client.get(
        f"{ASSETS}/{asset['id']}/activity-logs",
        headers=bearer(owner_b),
    )
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "ASSET_NOT_FOUND"
