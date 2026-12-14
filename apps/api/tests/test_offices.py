"""Integration tests for ``GET /api/v1/offices`` (module 02, task 3.3)."""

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

OFFICES = f"{API}/offices"


async def test_company_owner_lists_every_company_office(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = UUID(owner["user"]["company_id"])

    office_a = await create_office(
        harness.maker, company_id=company_id, name="Kantor A", code="A"
    )
    office_b = await create_office(
        harness.maker, company_id=company_id, name="Kantor B", code="B"
    )

    response = await harness.client.get(OFFICES, headers=bearer(owner))

    assert response.status_code == 200, response.text
    items = response.json()
    assert len(items) == 3
    assert {str(office_a.id), str(office_b.id)} <= {item["id"] for item in items}
    assert items[0]["is_primary"] is True
    assert {item["code"] for item in items} == {"MAIN", "A", "B"}


async def test_office_admin_only_lists_their_own_office(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = UUID(owner["user"]["company_id"])

    office_a = await create_office(
        harness.maker, company_id=company_id, name="Kantor A", code="A"
    )
    await create_office(harness.maker, company_id=company_id, name="Kantor B", code="B")

    admin_email = unique_email("office-admin")
    await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.OFFICE_ADMIN,
        office_id=office_a.id,
        email=admin_email,
    )
    admin_login = await login(harness.client, email=admin_email)

    response = await harness.client.get(OFFICES, headers=bearer(admin_login))

    assert response.status_code == 200, response.text
    items = response.json()
    assert [item["id"] for item in items] == [str(office_a.id)]


async def test_inventory_manager_cannot_list_offices(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = UUID(owner["user"]["company_id"])
    office = await create_office(
        harness.maker, company_id=company_id, name="Kantor A", code="A"
    )

    manager_email = unique_email("manager")
    await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.INVENTORY_MANAGER,
        office_id=office.id,
        email=manager_email,
    )
    manager_login = await login(harness.client, email=manager_email)

    response = await harness.client.get(OFFICES, headers=bearer(manager_login))

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "ROLE_FORBIDDEN"


async def test_owner_cannot_deactivate_primary_office(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = UUID(owner["user"]["company_id"])
    async with harness.maker() as session:
        from sqlalchemy import select
        from app.db.models import Office

        primary = await session.scalar(
            select(Office).where(
                Office.company_id == company_id,
                Office.is_primary.is_(True),
            )
        )

    assert primary is not None
    response = await harness.client.patch(
        f"{OFFICES}/{primary.id}",
        json={"is_active": False},
        headers=bearer(owner),
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "PRIMARY_OFFICE_DEACTIVATION"


async def test_owner_cannot_delete_office_with_active_user(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = UUID(owner["user"]["company_id"])

    office = await create_office(
        harness.maker,
        company_id=company_id,
        name="Kantor Cabang",
        code="BRANCH",
    )
    await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.OFFICE_ADMIN,
        office_id=office.id,
    )

    response = await harness.client.delete(
        f"{OFFICES}/{office.id}",
        headers=bearer(owner),
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "OFFICE_HAS_ACTIVE_USERS"
