"""Integration tests for POST /api/v1/borrowings/{id}/approve (module 08, task 2.3)."""

from __future__ import annotations

from uuid import UUID

from app.db.models import Asset, AssetOperationalStatus, UserRole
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

BORROWINGS = f"{API}/borrowings"
ASSETS = f"{API}/assets"
NOTIFICATIONS = f"{API}/notifications"


async def _setup(harness: AppHarness):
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
    return owner, company_id, bali, jakarta, surabaya, cat_id


async def _make_asset(harness: AppHarness, owner: dict, office_id: UUID, cat_id: UUID, name: str):
    resp = await harness.client.post(
        ASSETS,
        json={
            "home_office_id": str(office_id),
            "category_id": str(cat_id),
            "asset_name": name,
            "is_depreciable": False,
        },
        headers=bearer(owner),
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


async def test_approve_auto_rejects_competing_items_and_keeps_asset_available(
    app_harness: AppHarness,
) -> None:
    owner, company_id, bali, jakarta, surabaya, cat_id = await _setup(app_harness)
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

    laptop_x = await _make_asset(app_harness, owner, bali, cat_id, "Laptop X")
    laptop_y = await _make_asset(app_harness, owner, bali, cat_id, "Laptop Y")

    # Jakarta requests Laptop X; Surabaya requests Laptop X + Laptop Y.
    req_jkt = (
        await app_harness.client.post(
            BORROWINGS,
            json={
                "source_office_id": str(bali),
                "target_office_id": str(jakarta),
                "asset_ids": [laptop_x["id"]],
                "requested_start_date": "2026-12-22",
                "expected_return_date": "2026-12-27",
                "reason": "Kebutuhan Jakarta",
            },
            headers=bearer(jkt_tok),
        )
    ).json()
    req_sby = (
        await app_harness.client.post(
            BORROWINGS,
            json={
                "source_office_id": str(bali),
                "target_office_id": str(surabaya),
                "asset_ids": [laptop_x["id"], laptop_y["id"]],
                "requested_start_date": "2026-12-22",
                "expected_return_date": "2026-12-27",
                "reason": "Kebutuhan Surabaya",
            },
            headers=bearer(sby_tok),
        )
    ).json()

    approved = await app_harness.client.post(
        f"{BORROWINGS}/{req_jkt['id']}/approve",
        json={"notes": "Disetujui untuk Jakarta"},
        headers=bearer(bali_tok),
    )
    assert approved.status_code == 200, approved.text
    assert approved.json()["status"] == "approved"
    assert approved.json()["items"][0]["status"] == "approved"

    # Design decision 1: operational_status remains available until confirm-receive.
    async with app_harness.maker() as session:
        asset_row = await session.get(Asset, UUID(laptop_x["id"]))
        assert asset_row is not None
        assert asset_row.operational_status == AssetOperationalStatus.AVAILABLE

    # Surabaya's Laptop X item is auto-rejected; Laptop Y stays pending so header stays pending.
    sby_detail = (
        await app_harness.client.get(f"{BORROWINGS}/{req_sby['id']}", headers=bearer(sby_tok))
    ).json()
    assert sby_detail["status"] == "pending_approval"
    by_asset = {item["asset_id"]: item for item in sby_detail["items"]}
    assert by_asset[laptop_x["id"]]["status"] == "rejected"
    assert by_asset[laptop_y["id"]]["status"] == "pending"

    # Surabaya received conflict notification.
    sby_notifs = (await app_harness.client.get(NOTIFICATIONS, headers=bearer(sby_tok))).json()
    assert any(n["type"] == "borrowing_conflict_rejected" for n in sby_notifs["items"])


async def test_approve_rbac_rejects_inventory_manager_and_wrong_office_admin(
    app_harness: AppHarness,
) -> None:
    owner, company_id, bali, jakarta, _sby, cat_id = await _setup(app_harness)
    inv_bali = await create_user(
        app_harness.maker,
        company_id=company_id,
        office_id=bali,
        role=UserRole.INVENTORY_MANAGER,
    )
    admin_jkt = await create_user(
        app_harness.maker, company_id=company_id, office_id=jakarta, role=UserRole.OFFICE_ADMIN
    )
    inv_tok = await login(app_harness.client, email=inv_bali.email)
    jkt_tok = await login(app_harness.client, email=admin_jkt.email)

    laptop = await _make_asset(app_harness, owner, bali, cat_id, "Laptop RBAC")
    req = (
        await app_harness.client.post(
            BORROWINGS,
            json={
                "source_office_id": str(bali),
                "target_office_id": str(jakarta),
                "asset_ids": [laptop["id"]],
                "requested_start_date": "2026-12-22",
                "expected_return_date": "2026-12-27",
                "reason": "RBAC check",
            },
            headers=bearer(jkt_tok),
        )
    ).json()

    # inventory_manager -> 403 (AC-08)
    r_inv = await app_harness.client.post(
        f"{BORROWINGS}/{req['id']}/approve", headers=bearer(inv_tok)
    )
    assert r_inv.status_code == 403

    # target office_admin -> 403
    r_jkt = await app_harness.client.post(
        f"{BORROWINGS}/{req['id']}/approve", headers=bearer(jkt_tok)
    )
    assert r_jkt.status_code == 403

    # company_owner override -> 200
    r_owner = await app_harness.client.post(
        f"{BORROWINGS}/{req['id']}/approve", headers=bearer(owner)
    )
    assert r_owner.status_code == 200
    assert r_owner.json()["status"] == "approved"
