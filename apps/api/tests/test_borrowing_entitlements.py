"""Entitlement guard tests for inter-office borrowing (module 08, task 2.1)."""

from __future__ import annotations

import uuid
from datetime import date

import pytest
from sqlalchemy import select

from app.core.entitlements import FEATURE_NOT_AVAILABLE
from app.core.errors import ForbiddenError
from app.db.models import Subscription
from app.modules.borrowings.entitlements import (
    QUOTA_EXCEEDED_SOFT_LOCK,
    ensure_can_create_borrowing,
)
from tests.support import (
    API,
    AppHarness,
    bearer,
    register_owner,
    set_subscription_plan,
)

BORROWINGS = f"{API}/borrowings"


def _sample_create_body() -> dict:
    return {
        "source_office_id": str(uuid.uuid4()),
        "target_office_id": str(uuid.uuid4()),
        "asset_ids": [str(uuid.uuid4())],
        "requested_start_date": date(2026, 12, 20).isoformat(),
        "expected_return_date": date(2026, 12, 25).isoformat(),
        "reason": "Proyek cabang",
    }


async def _set_soft_lock(harness: AppHarness, company_id: uuid.UUID, locked: bool) -> None:
    async with harness.maker() as session:
        subscription = await session.scalar(
            select(Subscription).where(Subscription.company_id == company_id)
        )
        assert subscription is not None
        subscription.soft_locked = locked
        await session.commit()


async def test_free_tier_is_rejected_when_creating_borrowing(app_harness: AppHarness) -> None:
    _, owner = await register_owner(app_harness)

    resp = await app_harness.client.post(
        BORROWINGS,
        json=_sample_create_body(),
        headers=bearer(owner),
    )
    assert resp.status_code == 403, resp.text
    error = resp.json()["error"]
    assert error["code"] == FEATURE_NOT_AVAILABLE
    assert "Pro" in error["message"] and "Enterprise" in error["message"]
    assert error["details"]["feature"] == "inter_office_borrowing"
    assert error["details"]["upgrade_required"] is True


async def test_soft_locked_company_is_rejected_with_quota_exceeded_soft_lock(
    app_harness: AppHarness,
) -> None:
    _, owner = await register_owner(app_harness)
    company_id = uuid.UUID(owner["user"]["company_id"])
    await set_subscription_plan(app_harness.maker, company_id=company_id, plan_code="pro")
    await _set_soft_lock(app_harness, company_id, True)

    resp = await app_harness.client.post(
        BORROWINGS,
        json=_sample_create_body(),
        headers=bearer(owner),
    )
    assert resp.status_code == 403, resp.text
    error = resp.json()["error"]
    assert error["code"] == QUOTA_EXCEEDED_SOFT_LOCK
    assert error["details"]["upgrade_required"] is True

    # Active loan return endpoints are not gated by the creation soft-lock guard.
    req_id = uuid.uuid4()
    ret_req = await app_harness.client.post(
        f"{BORROWINGS}/{req_id}/request-return",
        json={"item_ids": [str(uuid.uuid4())]},
        headers=bearer(owner),
    )
    assert ret_req.status_code != 403, ret_req.text

    ret_confirm = await app_harness.client.post(
        f"{BORROWINGS}/{req_id}/confirm-return",
        json={"items": [{"borrowing_item_id": str(uuid.uuid4()), "condition": "good"}]},
        headers=bearer(owner),
    )
    assert ret_confirm.status_code != 403, ret_confirm.text


async def test_pro_and_enterprise_pass_borrowing_entitlement_guard(
    app_harness: AppHarness,
) -> None:
    _, owner = await register_owner(app_harness)
    company_id = uuid.UUID(owner["user"]["company_id"])

    async with app_harness.maker() as session:
        with pytest.raises(ForbiddenError) as raised:
            await ensure_can_create_borrowing(session, company_id)
        assert raised.value.code == FEATURE_NOT_AVAILABLE

    for plan in ("pro", "enterprise"):
        await set_subscription_plan(app_harness.maker, company_id=company_id, plan_code=plan)
        async with app_harness.maker() as session:
            snapshot = await ensure_can_create_borrowing(session, company_id)
        assert snapshot.plan.code == plan
        assert snapshot.soft_locked is False
