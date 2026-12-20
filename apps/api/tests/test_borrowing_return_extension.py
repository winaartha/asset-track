"""Integration tests for extension, partial return, and return inspection (module 08, task 2.5)."""

from __future__ import annotations

from datetime import date, timedelta
from uuid import UUID

from app.db.models import (
    Asset,
    AssetCondition,
    AssetOperationalStatus,
    BorrowingRequest,
    BorrowingRequestStatus,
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


async def _setup(harness: AppHarness):
    _, owner = await register_owner(harness, office_name="Kantor Bali", office_code="BAL")
    company_id = UUID(owner["user"]["company_id"])
    await set_subscription_plan(harness.maker, company_id=company_id, plan_code="pro")
    offices = (await harness.client.get(f"{API}/offices", headers=bearer(owner))).json()
    bali = UUID(offices[0]["id"])
    jakarta = (
        await create_office(harness.maker, company_id=company_id, name="Kantor Jakarta", code="JKT")
    ).id
    cat_id = UUID(
        (await harness.client.get(f"{API}/company/categories", headers=bearer(owner))).json()[0][
            "id"
        ]
    )
    admin_bali = await create_user(
        harness.maker, company_id=company_id, office_id=bali, role=UserRole.OFFICE_ADMIN
    )
    admin_jkt = await create_user(
        harness.maker, company_id=company_id, office_id=jakarta, role=UserRole.OFFICE_ADMIN
    )
    bali_tok = await login(harness.client, email=admin_bali.email)
    jkt_tok = await login(harness.client, email=admin_jkt.email)
    return owner, bali, jakarta, cat_id, bali_tok, jkt_tok


async def _make_asset(harness: AppHarness, owner: dict, office_id: UUID, cat_id: UUID, name: str):
    resp = await harness.client.post(
        ASSETS,
        json={
            "home_office_id": str(office_id),
            "category_id": str(cat_id),
            "asset_name": name,
            "is_depreciable": True,
            "purchase_date": "2026-01-01",
            "purchase_price": "12000000.00",
            "residual_value": "0.00",
            "useful_life_months": 36,
        },
        headers=bearer(owner),
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


async def _active_loan(
    harness: AppHarness,
    bali: UUID,
    jakarta: UUID,
    asset_ids: list[str],
    bali_tok: dict,
    jkt_tok: dict,
) -> dict:
    req = (
        await harness.client.post(
            BORROWINGS,
            json={
                "source_office_id": str(bali),
                "target_office_id": str(jakarta),
                "asset_ids": asset_ids,
                "requested_start_date": date.today().isoformat(),
                "expected_return_date": (date.today() + timedelta(days=3)).isoformat(),
                "reason": "Operasional",
            },
            headers=bearer(jkt_tok),
        )
    ).json()
    assert (
        await harness.client.post(f"{BORROWINGS}/{req['id']}/approve", headers=bearer(bali_tok))
    ).status_code == 200
    assert (
        await harness.client.post(f"{BORROWINGS}/{req['id']}/mark-ready", headers=bearer(bali_tok))
    ).status_code == 200
    received = await harness.client.post(
        f"{BORROWINGS}/{req['id']}/confirm-receive", headers=bearer(jkt_tok)
    )
    assert received.status_code == 200, received.text
    return received.json()


async def test_extension_moves_overdue_back_to_borrowed(app_harness: AppHarness) -> None:
    owner, bali, jakarta, cat_id, bali_tok, jkt_tok = await _setup(app_harness)
    laptop = await _make_asset(app_harness, owner, bali, cat_id, "Laptop Extend")
    loan = await _active_loan(app_harness, bali, jakarta, [laptop["id"]], bali_tok, jkt_tok)

    # Simulate overdue state in DB.
    async with app_harness.maker() as session:
        row = await session.get(BorrowingRequest, UUID(loan["id"]))
        assert row is not None
        row.status = BorrowingRequestStatus.OVERDUE
        row.requested_start_date = date.today() - timedelta(days=3)
        row.expected_return_date = date.today() - timedelta(days=1)
        await session.commit()

    future_date = (date.today() + timedelta(days=10)).isoformat()
    ext_req = await app_harness.client.post(
        f"{BORROWINGS}/{loan['id']}/request-extension",
        json={"new_expected_return_date": future_date, "reason": "Proyek diperpanjang"},
        headers=bearer(jkt_tok),
    )
    assert ext_req.status_code == 200, ext_req.text
    assert len(ext_req.json()["extensions"]) == 1
    assert ext_req.json()["extensions"][0]["status"] == "pending"

    approved = await app_harness.client.post(
        f"{BORROWINGS}/{loan['id']}/approve-extension",
        json={"approve": True, "review_notes": "Silakan lanjutkan"},
        headers=bearer(bali_tok),
    )
    assert approved.status_code == 200, approved.text
    body = approved.json()
    assert body["expected_return_date"] == future_date
    assert body["status"] == "borrowed"
    assert body["extensions"][0]["status"] == "approved"


async def test_partial_return_good_damaged_and_lost_with_depreciation_stop(
    app_harness: AppHarness,
) -> None:
    owner, bali, jakarta, cat_id, bali_tok, jkt_tok = await _setup(app_harness)
    a_good = await _make_asset(app_harness, owner, bali, cat_id, "Laptop Baik")
    a_dmg = await _make_asset(app_harness, owner, bali, cat_id, "Laptop Rusak")
    a_lost = await _make_asset(app_harness, owner, bali, cat_id, "Laptop Hilang")

    loan = await _active_loan(
        app_harness, bali, jakarta, [a_good["id"], a_dmg["id"], a_lost["id"]], bali_tok, jkt_tok
    )
    item_by_asset = {item["asset_id"]: item["id"] for item in loan["items"]}

    # Step 1: Return Laptop Baik first -> partially_returned.
    rr1 = await app_harness.client.post(
        f"{BORROWINGS}/{loan['id']}/request-return",
        json={"item_ids": [item_by_asset[a_good["id"]]], "notes": "Kembali dulu 1"},
        headers=bearer(jkt_tok),
    )
    assert rr1.status_code == 200, rr1.text
    cr1 = await app_harness.client.post(
        f"{BORROWINGS}/{loan['id']}/confirm-return",
        json={"items": [{"borrowing_item_id": item_by_asset[a_good["id"]], "condition": "good"}]},
        headers=bearer(bali_tok),
    )
    assert cr1.status_code == 200, cr1.text
    assert cr1.json()["status"] == "partially_returned"

    # Step 2: Return Laptop Rusak (damaged) and Laptop Hilang (lost) -> completed.
    rr2 = await app_harness.client.post(
        f"{BORROWINGS}/{loan['id']}/request-return",
        json={"item_ids": [item_by_asset[a_dmg["id"]], item_by_asset[a_lost["id"]]]},
        headers=bearer(jkt_tok),
    )
    assert rr2.status_code == 200, rr2.text
    cr2 = await app_harness.client.post(
        f"{BORROWINGS}/{loan['id']}/confirm-return",
        json={
            "items": [
                {
                    "borrowing_item_id": item_by_asset[a_dmg["id"]],
                    "condition": "damaged",
                    "notes": "Layar retak",
                },
                {
                    "borrowing_item_id": item_by_asset[a_lost["id"]],
                    "condition": "lost",
                    "notes": "Hilang di perjalanan",
                },
            ]
        },
        headers=bearer(bali_tok),
    )
    assert cr2.status_code == 200, cr2.text
    assert cr2.json()["status"] == "completed"
    assert cr2.json()["completed_at"] is not None

    async with app_harness.maker() as session:
        good_row = await session.get(Asset, UUID(a_good["id"]))
        dmg_row = await session.get(Asset, UUID(a_dmg["id"]))
        lost_row = await session.get(Asset, UUID(a_lost["id"]))
        assert good_row and dmg_row and lost_row
        assert good_row.operational_status == AssetOperationalStatus.AVAILABLE
        assert good_row.current_office_id == bali
        assert dmg_row.condition == AssetCondition.DAMAGED
        assert dmg_row.operational_status == AssetOperationalStatus.UNDER_MAINTENANCE
        assert dmg_row.current_office_id == bali
        assert lost_row.operational_status == AssetOperationalStatus.LOST
        assert lost_row.depreciation_stopped_at is not None

    # Both source office_admin and company_owner received lost alert.
    for tok in (bali_tok, owner):
        notifs = (await app_harness.client.get(NOTIFICATIONS, headers=bearer(tok))).json()
        assert any(n["type"] == "borrowing_asset_lost" for n in notifs["items"])
