"""Integration tests for reject, cancel, mark-ready, confirm-receive (module 08, task 2.4)."""

from __future__ import annotations

from uuid import UUID

from sqlalchemy import select

from app.db.models import Asset, AssetActivityLog, AssetOperationalStatus, UserRole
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
            "is_depreciable": False,
        },
        headers=bearer(owner),
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


async def test_mark_ready_and_confirm_receive_moves_current_office_only(
    app_harness: AppHarness,
) -> None:
    owner, bali, jakarta, cat_id, bali_tok, jkt_tok = await _setup(app_harness)
    laptop = await _make_asset(app_harness, owner, bali, cat_id, "Laptop Handover")

    req = (
        await app_harness.client.post(
            BORROWINGS,
            json={
                "source_office_id": str(bali),
                "target_office_id": str(jakarta),
                "asset_ids": [laptop["id"]],
                "requested_start_date": "2026-12-22",
                "expected_return_date": "2026-12-28",
                "reason": "Serah terima",
            },
            headers=bearer(jkt_tok),
        )
    ).json()

    # Cannot mark-ready before approve.
    bad_ready = await app_harness.client.post(
        f"{BORROWINGS}/{req['id']}/mark-ready", headers=bearer(bali_tok)
    )
    assert bad_ready.status_code == 409

    assert (
        await app_harness.client.post(f"{BORROWINGS}/{req['id']}/approve", headers=bearer(bali_tok))
    ).status_code == 200

    ready = await app_harness.client.post(
        f"{BORROWINGS}/{req['id']}/mark-ready",
        json={"handover_notes": "Dikirim via kurir"},
        headers=bearer(bali_tok),
    )
    assert ready.status_code == 200, ready.text
    assert ready.json()["status"] == "ready_for_handover"
    assert ready.json()["handover_notes"] == "Dikirim via kurir"

    received = await app_harness.client.post(
        f"{BORROWINGS}/{req['id']}/confirm-receive",
        json={"notes": "Diterima lengkap", "scanned_asset_ids": [laptop["id"]]},
        headers=bearer(jkt_tok),
    )
    assert received.status_code == 200, received.text
    assert received.json()["status"] == "borrowed"
    assert received.json()["items"][0]["status"] == "borrowed"

    # Asset is now borrowed at Jakarta while home_office_id stays Bali.
    async with app_harness.maker() as session:
        asset = await session.get(Asset, UUID(laptop["id"]))
        assert asset is not None
        assert asset.operational_status == AssetOperationalStatus.BORROWED
        assert asset.current_office_id == jakarta
        assert asset.home_office_id == bali
        actions = [
            log.action
            for log in (
                await session.scalars(
                    select(AssetActivityLog).where(AssetActivityLog.asset_id == asset.id)
                )
            ).all()
        ]
        assert "BORROWING_READY_FOR_HANDOVER" in actions
        assert "BORROWING_RECEIVED" in actions

    # Cannot cancel after physical receipt.
    bad_cancel = await app_harness.client.post(
        f"{BORROWINGS}/{req['id']}/cancel",
        json={"reason": "Terlambat batal"},
        headers=bearer(jkt_tok),
    )
    assert bad_cancel.status_code == 409


async def test_reject_and_cancel_enforce_state_transitions(app_harness: AppHarness) -> None:
    owner, bali, jakarta, cat_id, bali_tok, jkt_tok = await _setup(app_harness)
    a1 = await _make_asset(app_harness, owner, bali, cat_id, "Aset Tolak")
    a2 = await _make_asset(app_harness, owner, bali, cat_id, "Aset Batal")

    req1 = (
        await app_harness.client.post(
            BORROWINGS,
            json={
                "source_office_id": str(bali),
                "target_office_id": str(jakarta),
                "asset_ids": [a1["id"]],
                "requested_start_date": "2026-12-22",
                "expected_return_date": "2026-12-26",
                "reason": "Untuk ditolak",
            },
            headers=bearer(jkt_tok),
        )
    ).json()

    rejected = await app_harness.client.post(
        f"{BORROWINGS}/{req1['id']}/reject",
        json={"reason": "Sedang dipakai internal"},
        headers=bearer(bali_tok),
    )
    assert rejected.status_code == 200, rejected.text
    assert rejected.json()["status"] == "rejected"
    assert rejected.json()["rejection_reason"] == "Sedang dipakai internal"

    # Second reject fails with 409.
    again = await app_harness.client.post(
        f"{BORROWINGS}/{req1['id']}/reject",
        json={"reason": "Ulang"},
        headers=bearer(bali_tok),
    )
    assert again.status_code == 409

    # Cancel after approval (before handover) succeeds and frees the asset.
    req2 = (
        await app_harness.client.post(
            BORROWINGS,
            json={
                "source_office_id": str(bali),
                "target_office_id": str(jakarta),
                "asset_ids": [a2["id"]],
                "requested_start_date": "2026-12-22",
                "expected_return_date": "2026-12-26",
                "reason": "Untuk dibatalkan",
            },
            headers=bearer(jkt_tok),
        )
    ).json()
    assert (
        await app_harness.client.post(
            f"{BORROWINGS}/{req2['id']}/approve", headers=bearer(bali_tok)
        )
    ).status_code == 200

    cancelled = await app_harness.client.post(
        f"{BORROWINGS}/{req2['id']}/cancel",
        json={"reason": "Jadwal berubah"},
        headers=bearer(jkt_tok),
    )
    assert cancelled.status_code == 200, cancelled.text
    assert cancelled.json()["status"] == "cancelled"
    assert cancelled.json()["items"][0]["status"] == "cancelled"
