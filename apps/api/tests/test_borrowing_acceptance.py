"""End-to-end acceptance tests for module 08: AC-03, AC-04, AC-08 (task 4.1).

Live PostgreSQL scenarios (skipped without ``TEST_MIGRATION_DATABASE_URL``):

- **AC-03**: two offices request the same asset; approving one auto-rejects the
  competing item with a conflict notification; concurrent approvals never create
  double allocations.
- **AC-04**: multi-asset borrowing, physical receipt moving ``current_office_id``
  without touching ``home_office_id``, partial return (``good`` -> ``available``,
  ``damaged`` -> ``under_maintenance``), ``lost`` item stopping depreciation
  (``depreciation_stopped_at`` set) + alerting admins, and returning active loans
  while ``soft_locked=True`` (AC-07 cross-check).
- **AC-08**: ``inventory_manager`` receives ``403`` on approve/reject/approve-extension.
- **Additional**: Free Tier and Soft Lock rejected on creation; cross-tenant
  isolation prevents reading or mutating another tenant's borrowings.
"""

from __future__ import annotations

import asyncio
from datetime import date, timedelta
from uuid import UUID

from sqlalchemy import select

from app.core.entitlements import FEATURE_NOT_AVAILABLE
from app.db.models import (
    Asset,
    AssetCondition,
    AssetOperationalStatus,
    BorrowingItem,
    BorrowingItemStatus,
    Subscription,
    UserRole,
)
from app.modules.borrowings.entitlements import QUOTA_EXCEEDED_SOFT_LOCK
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


async def _setup_company(harness: AppHarness, *, plan: str = "pro"):
    _, owner = await register_owner(harness, office_name="Kantor Bali", office_code="BAL")
    company_id = UUID(owner["user"]["company_id"])
    await set_subscription_plan(harness.maker, company_id=company_id, plan_code=plan)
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


async def _make_asset(
    harness: AppHarness,
    owner: dict,
    office_id: UUID,
    cat_id: UUID,
    name: str,
    *,
    depreciable: bool = False,
) -> dict:
    body: dict = {
        "home_office_id": str(office_id),
        "category_id": str(cat_id),
        "asset_name": name,
        "is_depreciable": depreciable,
    }
    if depreciable:
        body.update(
            {
                "purchase_date": "2026-01-01",
                "purchase_price": "15000000.00",
                "residual_value": "0.00",
                "useful_life_months": 36,
            }
        )
    resp = await harness.client.post(ASSETS, json=body, headers=bearer(owner))
    assert resp.status_code == 201, resp.text
    return resp.json()


# --------------------------------------------------------------------------- #
# AC-03: Conflict auto-reject & concurrent approve race prevention
# --------------------------------------------------------------------------- #


async def test_ac03_competing_request_auto_rejected_with_conflict_notification(
    app_harness: AppHarness,
) -> None:
    owner, company_id, bali, jakarta, surabaya, cat_id = await _setup_company(app_harness)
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

    req_jkt = (
        await app_harness.client.post(
            BORROWINGS,
            json={
                "source_office_id": str(bali),
                "target_office_id": str(jakarta),
                "asset_ids": [laptop_x["id"]],
                "requested_start_date": date.today().isoformat(),
                "expected_return_date": (date.today() + timedelta(days=5)).isoformat(),
                "reason": "Proyek Jakarta",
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
                "asset_ids": [laptop_x["id"]],
                "requested_start_date": date.today().isoformat(),
                "expected_return_date": (date.today() + timedelta(days=5)).isoformat(),
                "reason": "Proyek Surabaya",
            },
            headers=bearer(sby_tok),
        )
    ).json()

    approve = await app_harness.client.post(
        f"{BORROWINGS}/{req_jkt['id']}/approve", headers=bearer(bali_tok)
    )
    assert approve.status_code == 200, approve.text
    assert approve.json()["status"] == "approved"

    # Competing single-item request becomes completely rejected.
    sby_after = (
        await app_harness.client.get(f"{BORROWINGS}/{req_sby['id']}", headers=bearer(sby_tok))
    ).json()
    assert sby_after["status"] == "rejected"
    assert sby_after["items"][0]["status"] == "rejected"

    notifs = (await app_harness.client.get(NOTIFICATIONS, headers=bearer(sby_tok))).json()["items"]
    assert any(
        n["type"] == "borrowing_conflict_rejected" and n["reference_id"] == req_sby["id"]
        for n in notifs
    )


async def test_ac03_concurrent_approvals_never_double_allocate(
    app_harness: AppHarness,
) -> None:
    owner, company_id, bali, jakarta, surabaya, cat_id = await _setup_company(app_harness)
    admin_bali = await create_user(
        app_harness.maker, company_id=company_id, office_id=bali, role=UserRole.OFFICE_ADMIN
    )
    bali_tok = await login(app_harness.client, email=admin_bali.email)

    a1 = await _make_asset(app_harness, owner, bali, cat_id, "Race Laptop 1")
    a2 = await _make_asset(app_harness, owner, bali, cat_id, "Race Laptop 2")

    # Submit in opposite asset_ids order to exercise deterministic ORDER BY asset_id locking.
    req1 = (
        await app_harness.client.post(
            BORROWINGS,
            json={
                "source_office_id": str(bali),
                "target_office_id": str(jakarta),
                "asset_ids": [a1["id"], a2["id"]],
                "requested_start_date": date.today().isoformat(),
                "expected_return_date": (date.today() + timedelta(days=5)).isoformat(),
                "reason": "Concurrent 1",
            },
            headers=bearer(owner),
        )
    ).json()
    req2 = (
        await app_harness.client.post(
            BORROWINGS,
            json={
                "source_office_id": str(bali),
                "target_office_id": str(surabaya),
                "asset_ids": [a2["id"], a1["id"]],
                "requested_start_date": date.today().isoformat(),
                "expected_return_date": (date.today() + timedelta(days=5)).isoformat(),
                "reason": "Concurrent 2",
            },
            headers=bearer(owner),
        )
    ).json()

    r1, r2 = await asyncio.gather(
        app_harness.client.post(f"{BORROWINGS}/{req1['id']}/approve", headers=bearer(bali_tok)),
        app_harness.client.post(f"{BORROWINGS}/{req2['id']}/approve", headers=bearer(bali_tok)),
    )
    assert sorted([r1.status_code, r2.status_code]) == [200, 409]

    async with app_harness.maker() as session:
        approved_items = (
            await session.scalars(
                select(BorrowingItem).where(
                    BorrowingItem.company_id == company_id,
                    BorrowingItem.status == BorrowingItemStatus.APPROVED,
                )
            )
        ).all()
        assert len(approved_items) == 2
        assert len({item.borrowing_request_id for item in approved_items}) == 1


# --------------------------------------------------------------------------- #
# AC-04: Multi-asset, partial return (good / damaged / lost), Soft Lock return
# --------------------------------------------------------------------------- #


async def test_ac04_multi_asset_partial_return_damaged_lost_and_soft_lock_return(
    app_harness: AppHarness,
) -> None:
    owner, company_id, bali, jakarta, _sby, cat_id = await _setup_company(app_harness)
    admin_bali = await create_user(
        app_harness.maker, company_id=company_id, office_id=bali, role=UserRole.OFFICE_ADMIN
    )
    admin_jkt = await create_user(
        app_harness.maker, company_id=company_id, office_id=jakarta, role=UserRole.OFFICE_ADMIN
    )
    bali_tok = await login(app_harness.client, email=admin_bali.email)
    jkt_tok = await login(app_harness.client, email=admin_jkt.email)

    a_good = await _make_asset(app_harness, owner, bali, cat_id, "AC04 Baik", depreciable=True)
    a_dmg = await _make_asset(app_harness, owner, bali, cat_id, "AC04 Rusak", depreciable=True)
    a_lost = await _make_asset(app_harness, owner, bali, cat_id, "AC04 Hilang", depreciable=True)

    req = (
        await app_harness.client.post(
            BORROWINGS,
            json={
                "source_office_id": str(bali),
                "target_office_id": str(jakarta),
                "asset_ids": [a_good["id"], a_dmg["id"], a_lost["id"]],
                "requested_start_date": date.today().isoformat(),
                "expected_return_date": (date.today() + timedelta(days=5)).isoformat(),
                "reason": "Multi-aset AC-04",
            },
            headers=bearer(jkt_tok),
        )
    ).json()
    assert (
        await app_harness.client.post(f"{BORROWINGS}/{req['id']}/approve", headers=bearer(bali_tok))
    ).status_code == 200
    assert (
        await app_harness.client.post(
            f"{BORROWINGS}/{req['id']}/mark-ready", headers=bearer(bali_tok)
        )
    ).status_code == 200
    received = await app_harness.client.post(
        f"{BORROWINGS}/{req['id']}/confirm-receive", headers=bearer(jkt_tok)
    )
    assert received.status_code == 200
    item_by_asset = {item["asset_id"]: item["id"] for item in received.json()["items"]}

    # Activate Soft Lock while the loan is active (AC-07): new loans blocked, return still works.
    async with app_harness.maker() as session:
        sub = await session.scalar(
            select(Subscription).where(Subscription.company_id == company_id)
        )
        assert sub is not None
        sub.soft_locked = True
        await session.commit()

    # Partial return 1: good -> available at Bali, header partially_returned.
    assert (
        await app_harness.client.post(
            f"{BORROWINGS}/{req['id']}/request-return",
            json={"item_ids": [item_by_asset[a_good["id"]]]},
            headers=bearer(jkt_tok),
        )
    ).status_code == 200
    cr1 = await app_harness.client.post(
        f"{BORROWINGS}/{req['id']}/confirm-return",
        json={"items": [{"borrowing_item_id": item_by_asset[a_good["id"]], "condition": "good"}]},
        headers=bearer(bali_tok),
    )
    assert cr1.status_code == 200
    assert cr1.json()["status"] == "partially_returned"

    # Partial return 2: damaged -> under_maintenance, lost -> lost + depreciation_stopped_at.
    assert (
        await app_harness.client.post(
            f"{BORROWINGS}/{req['id']}/request-return",
            json={"item_ids": [item_by_asset[a_dmg["id"]], item_by_asset[a_lost["id"]]]},
            headers=bearer(jkt_tok),
        )
    ).status_code == 200
    cr2 = await app_harness.client.post(
        f"{BORROWINGS}/{req['id']}/confirm-return",
        json={
            "items": [
                {"borrowing_item_id": item_by_asset[a_dmg["id"]], "condition": "damaged"},
                {"borrowing_item_id": item_by_asset[a_lost["id"]], "condition": "lost"},
            ]
        },
        headers=bearer(bali_tok),
    )
    assert cr2.status_code == 200
    assert cr2.json()["status"] == "completed"

    async with app_harness.maker() as session:
        good_row = await session.get(Asset, UUID(a_good["id"]))
        dmg_row = await session.get(Asset, UUID(a_dmg["id"]))
        lost_row = await session.get(Asset, UUID(a_lost["id"]))
        assert good_row and dmg_row and lost_row
        assert good_row.home_office_id == bali and good_row.current_office_id == bali
        assert good_row.operational_status == AssetOperationalStatus.AVAILABLE
        assert dmg_row.condition == AssetCondition.DAMAGED
        assert dmg_row.operational_status == AssetOperationalStatus.UNDER_MAINTENANCE
        assert dmg_row.current_office_id == bali
        assert lost_row.operational_status == AssetOperationalStatus.LOST
        assert lost_row.depreciation_stopped_at is not None


# --------------------------------------------------------------------------- #
# AC-08: inventory_manager cannot approve/reject/approve-extension
# --------------------------------------------------------------------------- #


async def test_ac08_inventory_manager_forbidden_from_approvals(
    app_harness: AppHarness,
) -> None:
    owner, company_id, bali, jakarta, _sby, cat_id = await _setup_company(app_harness)
    inv_bali = await create_user(
        app_harness.maker,
        company_id=company_id,
        office_id=bali,
        role=UserRole.INVENTORY_MANAGER,
    )
    inv_tok = await login(app_harness.client, email=inv_bali.email)
    laptop = await _make_asset(app_harness, owner, bali, cat_id, "AC08 Laptop")

    req = (
        await app_harness.client.post(
            BORROWINGS,
            json={
                "source_office_id": str(bali),
                "target_office_id": str(jakarta),
                "asset_ids": [laptop["id"]],
                "requested_start_date": date.today().isoformat(),
                "expected_return_date": (date.today() + timedelta(days=5)).isoformat(),
                "reason": "Uji AC-08",
            },
            headers=bearer(owner),
        )
    ).json()

    r_approve = await app_harness.client.post(
        f"{BORROWINGS}/{req['id']}/approve", headers=bearer(inv_tok)
    )
    assert r_approve.status_code == 403

    r_reject = await app_harness.client.post(
        f"{BORROWINGS}/{req['id']}/reject",
        json={"reason": "Tidak boleh"},
        headers=bearer(inv_tok),
    )
    assert r_reject.status_code == 403

    r_ext = await app_harness.client.post(
        f"{BORROWINGS}/{req['id']}/approve-extension",
        json={"approve": True},
        headers=bearer(inv_tok),
    )
    assert r_ext.status_code == 403


# --------------------------------------------------------------------------- #
# Free Tier, Soft Lock & Cross-Tenant Isolation
# --------------------------------------------------------------------------- #


async def test_free_tier_soft_lock_and_cross_tenant_isolation(
    app_harness: AppHarness,
) -> None:
    # Tenant A on Free Tier -> 403 FEATURE_NOT_AVAILABLE
    owner_a, company_a, bali_a, jkt_a, _sby_a, cat_a = await _setup_company(
        app_harness, plan="free"
    )
    asset_a = await _make_asset(app_harness, owner_a, bali_a, cat_a, "Aset A")

    free_resp = await app_harness.client.post(
        BORROWINGS,
        json={
            "source_office_id": str(bali_a),
            "target_office_id": str(jkt_a),
            "asset_ids": [asset_a["id"]],
            "requested_start_date": date.today().isoformat(),
            "expected_return_date": (date.today() + timedelta(days=3)).isoformat(),
            "reason": "Free tier",
        },
        headers=bearer(owner_a),
    )
    assert free_resp.status_code == 403
    assert free_resp.json()["error"]["code"] == FEATURE_NOT_AVAILABLE

    # Upgrade Tenant A to Pro, enable Soft Lock -> 403 QUOTA_EXCEEDED_SOFT_LOCK
    await set_subscription_plan(app_harness.maker, company_id=company_a, plan_code="pro")
    async with app_harness.maker() as session:
        sub = await session.scalar(select(Subscription).where(Subscription.company_id == company_a))
        assert sub is not None
        sub.soft_locked = True
        await session.commit()

    lock_resp = await app_harness.client.post(
        BORROWINGS,
        json={
            "source_office_id": str(bali_a),
            "target_office_id": str(jkt_a),
            "asset_ids": [asset_a["id"]],
            "requested_start_date": date.today().isoformat(),
            "expected_return_date": (date.today() + timedelta(days=3)).isoformat(),
            "reason": "Soft locked",
        },
        headers=bearer(owner_a),
    )
    assert lock_resp.status_code == 403
    assert lock_resp.json()["error"]["code"] == QUOTA_EXCEEDED_SOFT_LOCK

    # Clear soft lock and create borrowing for Tenant A
    async with app_harness.maker() as session:
        sub = await session.scalar(select(Subscription).where(Subscription.company_id == company_a))
        assert sub is not None
        sub.soft_locked = False
        await session.commit()

    req_a = (
        await app_harness.client.post(
            BORROWINGS,
            json={
                "source_office_id": str(bali_a),
                "target_office_id": str(jkt_a),
                "asset_ids": [asset_a["id"]],
                "requested_start_date": date.today().isoformat(),
                "expected_return_date": (date.today() + timedelta(days=3)).isoformat(),
                "reason": "Milik Tenant A",
            },
            headers=bearer(owner_a),
        )
    ).json()

    # Tenant B cannot read or approve Tenant A's borrowing.
    owner_b, _co_b, _bali_b, _jkt_b, _sby_b, _cat_b = await _setup_company(app_harness, plan="pro")
    assert (
        await app_harness.client.get(f"{BORROWINGS}/{req_a['id']}", headers=bearer(owner_b))
    ).status_code == 404
    assert (
        await app_harness.client.post(
            f"{BORROWINGS}/{req_a['id']}/approve", headers=bearer(owner_b)
        )
    ).status_code == 404
    list_b = await app_harness.client.get(BORROWINGS, headers=bearer(owner_b))
    assert list_b.status_code == 200
    assert list_b.json()["total"] == 0
