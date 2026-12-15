"""Live-PostgreSQL integration tests for office management."""

from __future__ import annotations

from uuid import UUID

from sqlalchemy import select

from app.db.models import Office, Subscription, UserRole
from tests.support import (
    API,
    bearer,
    create_office,
    create_user,
    login,
    register_owner,
    set_subscription_plan,
    unique_email,
)

OFFICES = f"{API}/offices"


async def test_free_plan_rejects_second_office_at_limit(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)

    response = await harness.client.post(
        OFFICES,
        json={"name": "Kantor Cabang", "code": "BRANCH"},
        headers=bearer(owner),
    )

    assert response.status_code == 403
    error = response.json()["error"]
    assert error["code"] == "OFFICE_QUOTA_EXCEEDED"
    assert error["details"] == {"limit": 1, "used": 1, "upgrade_required": True}


async def test_reactivating_office_cannot_exceed_plan_quota(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = UUID(owner["user"]["company_id"])
    inactive_office = await create_office(
        harness.maker,
        company_id=company_id,
        name="Kantor Nonaktif",
        code="INACTIVE",
        is_active=False,
    )

    response = await harness.client.patch(
        f"{OFFICES}/{inactive_office.id}",
        json={"is_active": True},
        headers=bearer(owner),
    )

    assert response.status_code == 403
    error = response.json()["error"]
    assert error["code"] == "OFFICE_QUOTA_EXCEEDED"
    assert error["details"] == {"limit": 1, "used": 1, "upgrade_required": True}


async def test_pro_plan_allows_offices_through_five_but_rejects_the_sixth(
    app_harness,
) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = UUID(owner["user"]["company_id"])
    await set_subscription_plan(
        harness.maker,
        company_id=company_id,
        plan_code="pro",
    )

    for office_number in range(2, 6):
        response = await harness.client.post(
            OFFICES,
            json={
                "name": f"Kantor Cabang {office_number}",
                "code": f"BR{office_number}",
            },
            headers=bearer(owner),
        )
        assert response.status_code == 201, response.text

    sixth_office = await harness.client.post(
        OFFICES,
        json={"name": "Kantor Cabang 6", "code": "BR6"},
        headers=bearer(owner),
    )

    assert sixth_office.status_code == 403
    error = sixth_office.json()["error"]
    assert error["code"] == "OFFICE_QUOTA_EXCEEDED"
    assert error["details"] == {"limit": 5, "used": 5, "upgrade_required": True}


async def test_company_owner_reads_active_office_quota(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)

    response = await harness.client.get(f"{OFFICES}/quota", headers=bearer(owner))

    assert response.status_code == 200, response.text
    assert response.json() == {
        "plan_name": "Free",
        "active_offices": 1,
        "max_offices": 1,
        "max_offices_unlimited": False,
        "soft_locked": False,
    }


async def test_soft_lock_rejects_office_creation_and_is_reported_in_quota(
    app_harness,
) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = UUID(owner["user"]["company_id"])

    async with harness.maker() as session:
        subscription = await session.scalar(
            select(Subscription).where(Subscription.company_id == company_id)
        )
        assert subscription is not None
        subscription.soft_locked = True
        await session.commit()

    response = await harness.client.get(f"{OFFICES}/quota", headers=bearer(owner))

    assert response.status_code == 200, response.text
    assert response.json()["soft_locked"] is True

    create_attempt = await harness.client.post(
        OFFICES,
        json={"name": "Kantor Cabang", "code": "BRANCH"},
        headers=bearer(owner),
    )
    assert create_attempt.status_code == 403
    error = create_attempt.json()["error"]
    assert error["code"] == "SUBSCRIPTION_SOFT_LOCKED"
    assert error["details"]["upgrade_required"] is True
    assert error["details"]["resource"] == "offices"


async def test_soft_locked_subscription_rejects_office_reactivation(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = UUID(owner["user"]["company_id"])
    inactive_office = await create_office(
        harness.maker,
        company_id=company_id,
        name="Kantor Nonaktif",
        code="INACTIVE",
        is_active=False,
    )

    async with harness.maker() as session:
        subscription = await session.scalar(
            select(Subscription).where(Subscription.company_id == company_id)
        )
        assert subscription is not None
        subscription.soft_locked = True
        await session.commit()

    response = await harness.client.patch(
        f"{OFFICES}/{inactive_office.id}",
        json={"is_active": True},
        headers=bearer(owner),
    )

    assert response.status_code == 403
    error = response.json()["error"]
    assert error["code"] == "SUBSCRIPTION_SOFT_LOCKED"
    assert error["details"]["upgrade_required"] is True
    assert error["details"]["resource"] == "offices"


async def test_office_admin_cannot_read_company_office_quota(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = UUID(owner["user"]["company_id"])
    office = await create_office(
        harness.maker, company_id=company_id, name="Kantor A", code="A"
    )
    admin_email = unique_email("office-admin")
    await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.OFFICE_ADMIN,
        office_id=office.id,
        email=admin_email,
    )
    admin = await login(harness.client, email=admin_email)

    response = await harness.client.get(f"{OFFICES}/quota", headers=bearer(admin))

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "ROLE_FORBIDDEN"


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


async def test_company_owner_cannot_read_or_edit_another_tenant_office(app_harness) -> None:
    harness = app_harness
    _payload_a, owner_a = await register_owner(harness, company_name="Perusahaan A")
    _payload_b, owner_b = await register_owner(harness, company_name="Perusahaan B")
    company_b_id = UUID(owner_b["user"]["company_id"])
    office_b = await create_office(
        harness.maker,
        company_id=company_b_id,
        name="Kantor Tenant B",
        code="TENANTB",
    )

    list_a = await harness.client.get(OFFICES, headers=bearer(owner_a))
    read_b = await harness.client.get(
        f"{OFFICES}/{office_b.id}",
        headers=bearer(owner_a),
    )
    edit_b = await harness.client.patch(
        f"{OFFICES}/{office_b.id}",
        json={"name": "Diubah Tenant A"},
        headers=bearer(owner_a),
    )

    assert list_a.status_code == 200, list_a.text
    assert str(office_b.id) not in {office["id"] for office in list_a.json()}
    assert read_b.status_code == 404
    assert read_b.json()["error"]["code"] == "OFFICE_NOT_FOUND"
    assert edit_b.status_code == 404
    assert edit_b.json()["error"]["code"] == "OFFICE_NOT_FOUND"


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


async def test_office_admin_edits_only_their_assigned_office(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = UUID(owner["user"]["company_id"])
    office_a = await create_office(
        harness.maker, company_id=company_id, name="Kantor A", code="A"
    )
    office_b = await create_office(
        harness.maker, company_id=company_id, name="Kantor B", code="B"
    )
    admin_email = unique_email("office-admin")
    await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.OFFICE_ADMIN,
        office_id=office_a.id,
        email=admin_email,
    )
    admin = await login(harness.client, email=admin_email)

    own_office_detail = await harness.client.get(
        f"{OFFICES}/{office_a.id}",
        headers=bearer(admin),
    )
    other_office_detail = await harness.client.get(
        f"{OFFICES}/{office_b.id}",
        headers=bearer(admin),
    )
    create_office_attempt = await harness.client.post(
        OFFICES,
        json={"name": "Kantor C", "code": "C"},
        headers=bearer(admin),
    )
    own_office = await harness.client.patch(
        f"{OFFICES}/{office_a.id}",
        json={"name": "Kantor A Diperbarui"},
        headers=bearer(admin),
    )
    other_office = await harness.client.patch(
        f"{OFFICES}/{office_b.id}",
        json={"name": "Tidak Boleh Diubah"},
        headers=bearer(admin),
    )

    assert own_office_detail.status_code == 200, own_office_detail.text
    assert other_office_detail.status_code == 403
    assert other_office_detail.json()["error"]["code"] == "OFFICE_ACCESS_DENIED"
    assert create_office_attempt.status_code == 403
    assert create_office_attempt.json()["error"]["code"] == "ROLE_FORBIDDEN"
    assert own_office.status_code == 200, own_office.text
    assert own_office.json()["name"] == "Kantor A Diperbarui"
    assert other_office.status_code == 403
    assert other_office.json()["error"]["code"] == "OFFICE_ACCESS_DENIED"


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


async def test_owner_deactivates_office_without_deleting_its_record(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = UUID(owner["user"]["company_id"])
    office = await create_office(
        harness.maker,
        company_id=company_id,
        name="Kantor Cabang",
        code="BRANCH",
    )

    deactivated = await harness.client.delete(
        f"{OFFICES}/{office.id}",
        headers=bearer(owner),
    )
    listing = await harness.client.get(OFFICES, headers=bearer(owner))

    assert deactivated.status_code == 200, deactivated.text
    assert deactivated.json()["is_active"] is False
    assert listing.status_code == 200, listing.text
    branch = next(item for item in listing.json() if item["id"] == str(office.id))
    assert branch["is_active"] is False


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
