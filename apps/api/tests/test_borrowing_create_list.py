"""Integration tests for POST/GET /api/v1/borrowings (module 08, task 2.2)."""

from __future__ import annotations

import uuid
from datetime import date
from uuid import UUID

from sqlalchemy import select

from app.db.models import (
    Asset,
    AssetActivityLog,
    AssetCondition,
    AssetOperationalStatus,
    BorrowingItem,
    BorrowingItemStatus,
    BorrowingRequest,
    UserRole,
)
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


async def _setup_pro_company(
    harness: AppHarness,
) -> tuple[dict, UUID, UUID, UUID, UUID]:
    """Register Pro owner, return (owner_login, company_id, office_a_id, office_b_id, cat_id)."""
    _, owner = await register_owner(harness, office_name="Kantor Bali", office_code="BAL")
    company_id = UUID(owner["user"]["company_id"])
    await set_subscription_plan(harness.maker, company_id=company_id, plan_code="pro")

    offices = (await harness.client.get(f"{API}/offices", headers=bearer(owner))).json()
    office_a = UUID(offices[0]["id"])
    office_b_row = await create_office(
        harness.maker, company_id=company_id, name="Kantor Jakarta", code="JKT"
    )
    cats = (await harness.client.get(f"{API}/company/categories", headers=bearer(owner))).json()
    return owner, company_id, office_a, office_b_row.id, UUID(cats[0]["id"])


async def _create_asset(
    harness: AppHarness,
    owner: dict,
    office_id: UUID,
    category_id: UUID,
    name: str,
) -> dict:
    resp = await harness.client.post(
        ASSETS,
        json={
            "home_office_id": str(office_id),
            "category_id": str(category_id),
            "asset_name": name,
            "is_depreciable": False,
        },
        headers=bearer(owner),
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


async def test_create_multi_asset_borrowing_records_activity_and_notifies_source_admin(
    app_harness: AppHarness,
) -> None:
    owner, company_id, bali, jakarta, cat_id = await _setup_pro_company(app_harness)
    admin_bali = await create_user(
        app_harness.maker,
        company_id=company_id,
        office_id=bali,
        role=UserRole.OFFICE_ADMIN,
        name="Admin Bali",
    )
    admin_jakarta = await create_user(
        app_harness.maker,
        company_id=company_id,
        office_id=jakarta,
        role=UserRole.OFFICE_ADMIN,
        name="Admin Jakarta",
    )
    bali_login = await login(app_harness.client, email=admin_bali.email)
    jakarta_login = await login(app_harness.client, email=admin_jakarta.email)

    a1 = await _create_asset(app_harness, owner, bali, cat_id, "Laptop 1")
    a2 = await _create_asset(app_harness, owner, bali, cat_id, "Laptop 2")

    resp = await app_harness.client.post(
        BORROWINGS,
        json={
            "source_office_id": str(bali),
            "target_office_id": str(jakarta),
            "asset_ids": [a1["id"], a2["id"]],
            "requested_start_date": date(2026, 12, 22).isoformat(),
            "expected_return_date": date(2026, 12, 28).isoformat(),
            "reason": "Event klien Jakarta",
        },
        headers=bearer(jakarta_login),
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["status"] == "pending_approval"
    assert body["item_count"] == 2
    assert body["active_item_count"] == 0
    assert {item["asset_id"] for item in body["items"]} == {a1["id"], a2["id"]}
    assert all(item["status"] == "pending" for item in body["items"])

    # home_office_id never changes.
    async with app_harness.maker() as session:
        for aid in (UUID(a1["id"]), UUID(a2["id"])):
            asset = await session.get(Asset, aid)
            assert asset is not None
            assert asset.home_office_id == bali
            assert asset.current_office_id == bali
            logs = (
                await session.scalars(
                    select(AssetActivityLog).where(
                        AssetActivityLog.asset_id == aid,
                        AssetActivityLog.action == "BORROWING_REQUESTED",
                    )
                )
            ).all()
            assert len(logs) == 1

    # Source office_admin received notification.
    notifs = await app_harness.client.get(NOTIFICATIONS, headers=bearer(bali_login))
    assert notifs.status_code == 200
    assert any(
        n["type"] == "borrowing_request" and n["reference_id"] == body["id"]
        for n in notifs.json()["items"]
    )


async def test_create_rejects_invalid_dates_same_office_archived_damaged_foreign_and_allocated(
    app_harness: AppHarness,
) -> None:
    owner, company_id, bali, jakarta, cat_id = await _setup_pro_company(app_harness)
    good_asset = await _create_asset(app_harness, owner, bali, cat_id, "Laptop Bagus")
    archived_asset = await _create_asset(app_harness, owner, bali, cat_id, "Laptop Arsip")
    damaged_asset = await _create_asset(app_harness, owner, bali, cat_id, "Laptop Rusak")

    await app_harness.client.delete(f"{ASSETS}/{archived_asset['id']}", headers=bearer(owner))
    async with app_harness.maker() as session:
        row = await session.get(Asset, UUID(damaged_asset["id"]))
        assert row is not None
        row.condition = AssetCondition.DAMAGED
        row.operational_status = AssetOperationalStatus.UNDER_MAINTENANCE
        await session.commit()

    # Other tenant asset
    other_owner, _other_co, other_office, _other_b, other_cat = await _setup_pro_company(
        app_harness
    )
    foreign_asset = await _create_asset(
        app_harness, other_owner, other_office, other_cat, "Laptop Asing"
    )

    # Same office
    r_same = await app_harness.client.post(
        BORROWINGS,
        json={
            "source_office_id": str(bali),
            "target_office_id": str(bali),
            "asset_ids": [good_asset["id"]],
            "requested_start_date": "2026-12-22",
            "expected_return_date": "2026-12-25",
            "reason": "Uji",
        },
        headers=bearer(owner),
    )
    assert r_same.status_code == 422

    # Return date < start date
    r_date = await app_harness.client.post(
        BORROWINGS,
        json={
            "source_office_id": str(bali),
            "target_office_id": str(jakarta),
            "asset_ids": [good_asset["id"]],
            "requested_start_date": "2026-12-25",
            "expected_return_date": "2026-12-22",
            "reason": "Uji",
        },
        headers=bearer(owner),
    )
    assert r_date.status_code == 422

    # Archived
    r_arch = await app_harness.client.post(
        BORROWINGS,
        json={
            "source_office_id": str(bali),
            "target_office_id": str(jakarta),
            "asset_ids": [archived_asset["id"]],
            "requested_start_date": "2026-12-22",
            "expected_return_date": "2026-12-25",
            "reason": "Uji",
        },
        headers=bearer(owner),
    )
    assert r_arch.status_code == 422

    # Damaged
    r_dmg = await app_harness.client.post(
        BORROWINGS,
        json={
            "source_office_id": str(bali),
            "target_office_id": str(jakarta),
            "asset_ids": [damaged_asset["id"]],
            "requested_start_date": "2026-12-22",
            "expected_return_date": "2026-12-25",
            "reason": "Uji",
        },
        headers=bearer(owner),
    )
    assert r_dmg.status_code == 409

    # Foreign tenant asset -> 404
    r_foreign = await app_harness.client.post(
        BORROWINGS,
        json={
            "source_office_id": str(bali),
            "target_office_id": str(jakarta),
            "asset_ids": [foreign_asset["id"]],
            "requested_start_date": "2026-12-22",
            "expected_return_date": "2026-12-25",
            "reason": "Uji",
        },
        headers=bearer(owner),
    )
    assert r_foreign.status_code == 404

    # Already allocated asset -> 409
    async with app_harness.maker() as session:
        existing_req = BorrowingRequest(
            id=uuid.uuid4(),
            company_id=company_id,
            request_code="BRW-ALLOC-1",
            source_office_id=bali,
            target_office_id=jakarta,
            requested_start_date=date(2026, 12, 20),
            expected_return_date=date(2026, 12, 25),
            reason="Aktif",
        )
        session.add(existing_req)
        await session.flush()
        session.add(
            BorrowingItem(
                company_id=company_id,
                borrowing_request_id=existing_req.id,
                asset_id=UUID(good_asset["id"]),
                status=BorrowingItemStatus.APPROVED,
            )
        )
        await session.commit()

    r_alloc = await app_harness.client.post(
        BORROWINGS,
        json={
            "source_office_id": str(bali),
            "target_office_id": str(jakarta),
            "asset_ids": [good_asset["id"]],
            "requested_start_date": "2026-12-22",
            "expected_return_date": "2026-12-25",
            "reason": "Uji",
        },
        headers=bearer(owner),
    )
    assert r_alloc.status_code == 409
    assert r_alloc.json()["error"]["code"] == "ASSET_ALREADY_ALLOCATED"


async def test_list_and_detail_enforce_direction_pagination_and_office_scope(
    app_harness: AppHarness,
) -> None:
    owner, company_id, bali, jakarta, cat_id = await _setup_pro_company(app_harness)
    surabaya = (
        await create_office(
            app_harness.maker, company_id=company_id, name="Kantor Surabaya", code="SBY"
        )
    ).id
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

    a_bali = await _create_asset(app_harness, owner, bali, cat_id, "Proyektor Bali")
    a_jkt = await _create_asset(app_harness, owner, jakarta, cat_id, "Kamera Jakarta")

    # Request 1: Bali -> Jakarta
    req1 = (
        await app_harness.client.post(
            BORROWINGS,
            json={
                "source_office_id": str(bali),
                "target_office_id": str(jakarta),
                "asset_ids": [a_bali["id"]],
                "requested_start_date": "2026-12-22",
                "expected_return_date": "2026-12-26",
                "reason": "Demo produk",
            },
            headers=bearer(jkt_tok),
        )
    ).json()

    # Request 2: Jakarta -> Surabaya
    req2 = (
        await app_harness.client.post(
            BORROWINGS,
            json={
                "source_office_id": str(jakarta),
                "target_office_id": str(surabaya),
                "asset_ids": [a_jkt["id"]],
                "requested_start_date": "2026-12-23",
                "expected_return_date": "2026-12-27",
                "reason": "Liputan",
            },
            headers=bearer(sby_tok),
        )
    ).json()

    # Bali sees req1 as incoming, nothing as outgoing, and cannot read req2.
    bali_in = await app_harness.client.get(
        f"{BORROWINGS}?direction=incoming", headers=bearer(bali_tok)
    )
    assert [i["id"] for i in bali_in.json()["items"]] == [req1["id"]]

    bali_out = await app_harness.client.get(
        f"{BORROWINGS}?direction=outgoing", headers=bearer(bali_tok)
    )
    assert bali_out.json()["total"] == 0

    bali_req2 = await app_harness.client.get(f"{BORROWINGS}/{req2['id']}", headers=bearer(bali_tok))
    assert bali_req2.status_code == 403

    # Jakarta sees req1 as outgoing and req2 as incoming.
    jkt_in = await app_harness.client.get(
        f"{BORROWINGS}?direction=incoming", headers=bearer(jkt_tok)
    )
    assert [i["id"] for i in jkt_in.json()["items"]] == [req2["id"]]
    jkt_out = await app_harness.client.get(
        f"{BORROWINGS}?direction=outgoing", headers=bearer(jkt_tok)
    )
    assert [i["id"] for i in jkt_out.json()["items"]] == [req1["id"]]

    # Owner sees both with pagination limit=1.
    page1 = await app_harness.client.get(f"{BORROWINGS}?limit=1&offset=0", headers=bearer(owner))
    assert page1.status_code == 200
    assert page1.json()["total"] == 2
    assert len(page1.json()["items"]) == 1

    # Detail returns full items.
    detail = await app_harness.client.get(f"{BORROWINGS}/{req1['id']}", headers=bearer(owner))
    assert detail.status_code == 200
    assert len(detail.json()["items"]) == 1
    assert detail.json()["items"][0]["asset_name"] == "Proyektor Bali"
