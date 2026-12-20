"""AC-05 acceptance suite: dynamic straight-line depreciation (module 07, task 3.1).

Each test maps to one scenario of
``openspec/changes/07-asset-depreciation/specs/straight-line-depreciation/spec.md``
and PRD AC-05 (Rp15.000.000, residu Rp1.000.000, 60 bulan):

- reference table on day 0, day 180, the exact end of useful life, and beyond;
- ``is_depreciable = false`` keeps ``acquisition_cost`` as the book value;
- ``retired`` / ``lost`` on day T freezes the value when evaluated on T+30;
- a retroactive edit of financial parameters recalculates every read model
  (asset detail and ``GET /api/v1/depreciation/summary``) and is audited.

Calculator edge cases (leap years, month-end clamping, rounding mode, incomplete
parameters) live in ``test_depreciation_calculator.py``; this file proves the
acceptance criteria end to end through the public HTTP API.
"""

from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal
from uuid import UUID

import pytest
from sqlalchemy import select

from app.db.models import AssetActivityLog
from app.modules.depreciation.calculator import (
    DepreciationCalculatorService,
    DepreciationInput,
    today_utc,
)
from tests.support import API, bearer, register_owner

ASSETS = f"{API}/assets"
SUMMARY = f"{API}/depreciation/summary"

START = date(2025, 1, 1)
# 2025-01-01 + 60 months = 2030-01-01: 1.826 calendar days (2028 is a leap year).
END_OF_LIFE = date(2030, 1, 1)

AC05_ASSET = {
    "asset_name": "Laptop Referensi AC-05",
    "is_depreciable": True,
    "purchase_date": START.isoformat(),
    "purchase_price": "15000000.00",
    "residual_value": "1000000.00",
    "useful_life_months": 60,
}

# (evaluation date, accumulated depreciation, current book value)
AC05_REFERENCE_TABLE = [
    pytest.param(START, "0.00", "15000000.00", id="day-0"),
    # 14.000.000 x 180 / 1.826 = 1.380.065,717... -> ROUND_HALF_UP
    pytest.param(START + timedelta(days=180), "1380065.72", "13619934.28", id="day-180"),
    pytest.param(END_OF_LIFE, "14000000.00", "1000000.00", id="end-of-life"),
    pytest.param(END_OF_LIFE + timedelta(days=365), "14000000.00", "1000000.00", id="past-5-years"),
]


# --------------------------------------------------------------------------- #
# Unit: calculator against the AC-05 reference table
# --------------------------------------------------------------------------- #


@pytest.mark.parametrize(("as_of", "accumulated", "book_value"), AC05_REFERENCE_TABLE)
def test_calculator_matches_ac05_reference_table(
    as_of: date, accumulated: str, book_value: str
) -> None:
    params = DepreciationInput(
        is_depreciable=True,
        purchase_price=Decimal("15000000.00"),
        residual_value=Decimal("1000000.00"),
        useful_life_months=60,
        depreciation_start_date=START,
    )

    result = DepreciationCalculatorService().calculate(params, as_of_date=as_of)

    assert result.accumulated_depreciation == Decimal(accumulated)
    assert result.current_book_value == Decimal(book_value)
    assert result.current_book_value >= Decimal("1000000.00")


# --------------------------------------------------------------------------- #
# Integration helpers (live PostgreSQL through the HTTP API)
# --------------------------------------------------------------------------- #


async def _create_asset(harness, owner: dict, **fields) -> dict:
    offices = await harness.client.get(f"{API}/offices", headers=bearer(owner))
    assert offices.status_code == 200, offices.text
    categories = await harness.client.get(f"{API}/company/categories", headers=bearer(owner))
    assert categories.status_code == 200, categories.text

    body = {
        "home_office_id": offices.json()[0]["id"],
        "category_id": categories.json()[0]["id"],
        **AC05_ASSET,
        **fields,
    }
    response = await harness.client.post(ASSETS, json=body, headers=bearer(owner))
    assert response.status_code == 201, response.text
    return response.json()


async def _summary(harness, owner: dict, as_of: date) -> dict:
    response = await harness.client.get(
        SUMMARY, params={"as_of_date": as_of.isoformat()}, headers=bearer(owner)
    )
    assert response.status_code == 200, response.text
    return response.json()


async def _patch(harness, owner: dict, asset_id: str, body: dict) -> dict:
    response = await harness.client.patch(f"{ASSETS}/{asset_id}", json=body, headers=bearer(owner))
    assert response.status_code == 200, response.text
    return response.json()


# --------------------------------------------------------------------------- #
# Integration: AC-05 scenarios
# --------------------------------------------------------------------------- #


async def test_summary_follows_ac05_reference_table_on_every_evaluation_date(
    app_harness,
) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    await _create_asset(harness, owner)

    for case in AC05_REFERENCE_TABLE:
        as_of, accumulated, book_value = case.values
        summary = await _summary(harness, owner, as_of)

        assert summary["as_of_date"] == as_of.isoformat(), case.id
        assert summary["total_acquisition_cost"] == "15000000.00", case.id
        assert summary["total_accumulated_depreciation"] == accumulated, case.id
        assert summary["total_book_value"] == book_value, case.id
        [row] = summary["assets"]
        assert row["current_book_value"] == book_value, case.id
        assert summary["disclaimer"], case.id


async def test_non_depreciable_asset_keeps_acquisition_cost(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    asset = await _create_asset(
        harness,
        owner,
        asset_name="Tanah Kantor",
        is_depreciable=False,
        purchase_price="100000000.00",
        residual_value="0.00",
        useful_life_months=None,
    )

    depreciation = asset["depreciation"]
    assert depreciation["accumulated_depreciation"] == "0.00"
    assert depreciation["current_book_value"] == "100000000.00"

    summary = await _summary(harness, owner, END_OF_LIFE)
    assert summary["depreciable_assets"] == 0
    assert summary["total_accumulated_depreciation"] == "0.00"
    assert summary["total_book_value"] == "100000000.00"


@pytest.mark.parametrize("terminal_status", ["retired", "lost"])
async def test_terminal_status_on_day_t_freezes_value_on_t_plus_30(
    app_harness, terminal_status: str
) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    # Start 180 days before today so the asset is still depreciating on day T.
    day_t = today_utc()
    asset = await _create_asset(
        harness, owner, purchase_date=(day_t - timedelta(days=180)).isoformat()
    )

    changed = await _patch(harness, owner, asset["id"], {"operational_status": terminal_status})
    assert changed["depreciation"]["depreciation_stopped_at"] == day_t.isoformat()

    on_day_t = await _summary(harness, owner, day_t)
    on_t_plus_30 = await _summary(harness, owner, day_t + timedelta(days=30))
    assert Decimal(on_day_t["total_accumulated_depreciation"]) > 0
    frozen = on_day_t["total_accumulated_depreciation"]
    assert on_t_plus_30["total_accumulated_depreciation"] == frozen
    assert on_t_plus_30["total_book_value"] == on_day_t["total_book_value"]


async def test_retroactive_financial_edit_recalculates_detail_and_summary(
    app_harness,
) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    asset = await _create_asset(harness, owner)
    day_180 = START + timedelta(days=180)
    before = await _summary(harness, owner, day_180)
    assert before["total_book_value"] == "13619934.28"

    updated = await _patch(
        harness,
        owner,
        asset["id"],
        {"purchase_price": "20000000.00", "useful_life_months": 48},
    )

    # (20.000.000 - 1.000.000) / 48 months, recalculated from the start date.
    assert updated["depreciation"]["monthly_depreciation"] == "395833.33"
    after = await _summary(harness, owner, day_180)
    # 19.000.000 x 180 / 1.461 days (2025-01-01 -> 2029-01-01) = 2.340.862,42
    assert after["total_acquisition_cost"] == "20000000.00"
    assert after["total_accumulated_depreciation"] == "2340862.42"
    assert after["total_book_value"] == "17659137.58"

    async with harness.maker() as session:
        logs = list(
            await session.scalars(
                select(AssetActivityLog).where(
                    AssetActivityLog.asset_id == UUID(asset["id"]),
                    AssetActivityLog.action == "FINANCIAL_UPDATED",
                )
            )
        )
    [financial] = logs
    assert financial.old_values == {"purchase_price": "15000000.00", "useful_life_months": 60}
    assert financial.new_values == {"purchase_price": "20000000.00", "useful_life_months": 48}
