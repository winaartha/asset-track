"""Unit tests for the straight-line depreciation calculator (module 07, task 1.1).

Pure, database-free checks of PRD Bagian 14: daily pro-rata accumulation over
calendar days (``relativedelta``), ``ROUND_HALF_UP`` money rounding, the
``residual_value`` floor, non-depreciable assets, and ``depreciation_stopped_at``.
"""

from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal
from types import SimpleNamespace

import pytest

from app.modules.depreciation.calculator import (
    DISCLAIMER,
    DepreciationCalculatorService,
    DepreciationInput,
)

calculator = DepreciationCalculatorService()

# PRD Bagian 14 reference case. 2025-01-01 + 60 months spans one leap year
# (2028), so the useful life is exactly 1.826 days as in the PRD example.
START = date(2025, 1, 1)
REFERENCE = DepreciationInput(
    is_depreciable=True,
    purchase_price=Decimal("15000000.00"),
    residual_value=Decimal("1000000.00"),
    useful_life_months=60,
    depreciation_start_date=START,
)


def _with(**changes) -> DepreciationInput:
    values = {
        "is_depreciable": REFERENCE.is_depreciable,
        "purchase_price": REFERENCE.purchase_price,
        "residual_value": REFERENCE.residual_value,
        "useful_life_months": REFERENCE.useful_life_months,
        "depreciation_start_date": REFERENCE.depreciation_start_date,
        "depreciation_stopped_at": REFERENCE.depreciation_stopped_at,
    }
    values.update(changes)
    return DepreciationInput(**values)


def test_reference_case_day_180_matches_prd_example() -> None:
    result = calculator.calculate(REFERENCE, as_of_date=START + timedelta(days=180))

    assert result.total_useful_days == 1826
    assert result.elapsed_days == 180
    assert result.depreciable_base == Decimal("14000000.00")
    assert result.annual_depreciation == Decimal("2800000.00")
    assert result.monthly_depreciation == Decimal("233333.33")
    # 14.000.000 x 180 / 1.826 = 1.380.065,717... -> HALF_UP -> 1.380.065,72
    assert result.accumulated_depreciation == Decimal("1380065.72")
    assert result.current_book_value == Decimal("13619934.28")
    assert result.end_of_life_date == date(2030, 1, 1)


def test_day_zero_has_no_depreciation() -> None:
    result = calculator.calculate(REFERENCE, as_of_date=START)

    assert result.elapsed_days == 0
    assert result.accumulated_depreciation == Decimal("0.00")
    assert result.current_book_value == Decimal("15000000.00")


def test_evaluation_before_start_date_has_no_depreciation() -> None:
    result = calculator.calculate(REFERENCE, as_of_date=START - timedelta(days=10))

    assert result.elapsed_days == 0
    assert result.accumulated_depreciation == Decimal("0.00")
    assert result.current_book_value == Decimal("15000000.00")


@pytest.mark.parametrize("days_after_end", [0, 1, 3650])
def test_book_value_never_drops_below_residual_after_useful_life(days_after_end: int) -> None:
    as_of = date(2030, 1, 1) + timedelta(days=days_after_end)
    result = calculator.calculate(REFERENCE, as_of_date=as_of)

    assert result.elapsed_days == 1826
    assert result.accumulated_depreciation == Decimal("14000000.00")
    assert result.current_book_value == Decimal("1000000.00")


def test_leap_years_use_actual_calendar_days() -> None:
    # 2024-01-01 + 60 months covers two leap years (2024 and 2028).
    result = calculator.calculate(
        _with(depreciation_start_date=date(2024, 1, 1)),
        as_of_date=date(2024, 1, 1),
    )

    assert result.total_useful_days == 1827
    assert result.end_of_life_date == date(2029, 1, 1)


def test_month_end_start_date_is_clamped_by_relativedelta() -> None:
    result = calculator.calculate(
        _with(depreciation_start_date=date(2025, 1, 31), useful_life_months=1),
        as_of_date=date(2025, 1, 31),
    )

    assert result.end_of_life_date == date(2025, 2, 28)
    assert result.total_useful_days == 28


def test_money_rounding_is_half_up_not_bankers() -> None:
    # Base 0,01 over 30 days, evaluated on day 15 -> 0,005 exactly.
    # ROUND_HALF_UP gives 0,01; banker's rounding (ROUND_HALF_EVEN) would give 0,00.
    result = calculator.calculate(
        _with(
            purchase_price=Decimal("0.01"),
            residual_value=Decimal("0.00"),
            useful_life_months=1,
            depreciation_start_date=date(2025, 4, 1),
        ),
        as_of_date=date(2025, 4, 16),
    )

    assert result.total_useful_days == 30
    assert result.elapsed_days == 15
    assert result.accumulated_depreciation == Decimal("0.01")
    assert result.current_book_value == Decimal("0.00")


def test_non_depreciable_asset_keeps_acquisition_cost() -> None:
    result = calculator.calculate(
        _with(is_depreciable=False, purchase_price=Decimal("100000000.00")),
        as_of_date=date(2035, 1, 1),
    )

    assert result.is_depreciable is False
    assert result.accumulated_depreciation == Decimal("0.00")
    assert result.annual_depreciation == Decimal("0.00")
    assert result.monthly_depreciation == Decimal("0.00")
    assert result.current_book_value == Decimal("100000000.00")
    assert result.end_of_life_date is None


def test_non_depreciable_asset_without_price_is_worth_zero() -> None:
    result = calculator.calculate(
        _with(
            is_depreciable=False,
            purchase_price=None,
            residual_value=None,
            useful_life_months=None,
            depreciation_start_date=None,
        ),
        as_of_date=START,
    )

    assert result.acquisition_cost == Decimal("0.00")
    assert result.residual_value == Decimal("0.00")
    assert result.current_book_value == Decimal("0.00")


@pytest.mark.parametrize(
    ("missing", "expected_book_value"),
    [
        ({"purchase_price": None}, Decimal("0.00")),
        ({"useful_life_months": None}, Decimal("15000000.00")),
        ({"useful_life_months": 0}, Decimal("15000000.00")),
        ({"depreciation_start_date": None}, Decimal("15000000.00")),
    ],
)
def test_incomplete_parameters_fall_back_to_acquisition_cost(
    missing: dict, expected_book_value: Decimal
) -> None:
    result = calculator.calculate(_with(**missing), as_of_date=date(2027, 1, 1))

    assert result.accumulated_depreciation == Decimal("0.00")
    assert result.annual_depreciation == Decimal("0.00")
    assert result.current_book_value == expected_book_value


def test_stopped_asset_freezes_book_value_after_stop_date() -> None:
    stopped = START + timedelta(days=180)
    frozen = _with(depreciation_stopped_at=stopped)

    at_stop = calculator.calculate(frozen, as_of_date=stopped)
    thirty_days_later = calculator.calculate(frozen, as_of_date=stopped + timedelta(days=30))

    assert at_stop.accumulated_depreciation == Decimal("1380065.72")
    assert thirty_days_later.accumulated_depreciation == at_stop.accumulated_depreciation
    assert thirty_days_later.current_book_value == Decimal("13619934.28")
    assert thirty_days_later.effective_date == stopped


def test_stop_date_before_start_means_no_depreciation() -> None:
    result = calculator.calculate(
        _with(depreciation_stopped_at=START - timedelta(days=1)),
        as_of_date=date(2027, 1, 1),
    )

    assert result.accumulated_depreciation == Decimal("0.00")
    assert result.current_book_value == Decimal("15000000.00")


def test_residual_equal_to_cost_never_depreciates() -> None:
    result = calculator.calculate(
        _with(residual_value=Decimal("15000000.00")),
        as_of_date=date(2027, 1, 1),
    )

    assert result.depreciable_base == Decimal("0.00")
    assert result.accumulated_depreciation == Decimal("0.00")
    assert result.current_book_value == Decimal("15000000.00")


def test_missing_residual_defaults_to_zero() -> None:
    result = calculator.calculate(_with(residual_value=None), as_of_date=date(2031, 1, 1))

    assert result.residual_value == Decimal("0.00")
    assert result.accumulated_depreciation == Decimal("15000000.00")
    assert result.current_book_value == Decimal("0.00")


def test_from_asset_falls_back_to_purchase_date_for_start() -> None:
    asset = SimpleNamespace(
        is_depreciable=True,
        purchase_price=Decimal("15000000.00"),
        residual_value=Decimal("1000000.00"),
        useful_life_months=60,
        purchase_date=START,
        depreciation_start_date=None,
        depreciation_stopped_at=None,
    )

    params = DepreciationInput.from_asset(asset)

    assert params.depreciation_start_date == START
    assert calculator.calculate(params, as_of_date=START + timedelta(days=180)) == (
        calculator.calculate(REFERENCE, as_of_date=START + timedelta(days=180))
    )


def test_disclaimer_states_estimate_is_not_official_accounting() -> None:
    assert "estimasi" in DISCLAIMER
    assert "PSAK" in DISCLAIMER
