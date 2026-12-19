"""Straight-line daily pro-rata depreciation calculator (module 07, task 1.1).

Implements PRD Bagian 14 as a pure, deterministic domain service:

- ``depreciable_base = max(0, acquisition_cost - residual_value)``;
- the useful life ends at ``start + relativedelta(months=useful_life_months)``,
  so ``total_useful_days`` follows the real calendar (leap years, month ends);
- ``effective_date = min(as_of_date, depreciation_stopped_at)`` freezes the
  value of ``retired``/``lost`` assets on their stop date;
- ``accumulated = base * elapsed_days / total_useful_days`` with
  ``elapsed_days`` capped at ``total_useful_days``;
- ``book_value = max(residual_value, acquisition_cost - accumulated)``.

Every amount is a :class:`~decimal.Decimal` quantized to two places with
``ROUND_HALF_UP`` (matching ``NUMERIC(15,2)``); ``float`` is never used.

The service has no I/O and no hidden clock: callers pass ``as_of_date``
explicitly (use :func:`today_utc` for "now"), which keeps results reproducible
in tests, reports, and summaries evaluated on a past or future date. Because
nothing is persisted, editing a financial parameter recalculates the value
from the start on the next read (retroactive recalculation, BR-08).
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, date, datetime
from decimal import ROUND_HALF_UP, Decimal
from typing import Protocol

from dateutil.relativedelta import relativedelta

STRAIGHT_LINE = "straight_line"

MONEY_QUANTUM = Decimal("0.01")
ZERO = Decimal("0.00")
MONTHS_PER_YEAR = Decimal(12)

DISCLAIMER = (
    "Perhitungan penyusutan bersifat estimasi pengelolaan nilai aset internal dan "
    "tidak menggantikan standar akuntansi (PSAK) maupun ketentuan perpajakan "
    "resmi yang berlaku."
)


def to_money(value: Decimal) -> Decimal:
    """Quantize ``value`` to Rupiah cents using ``ROUND_HALF_UP``."""
    return value.quantize(MONEY_QUANTUM, rounding=ROUND_HALF_UP)


def today_utc() -> date:
    """Today's date in UTC, the server's reference timezone for evaluations."""
    return datetime.now(UTC).date()


class DepreciableAsset(Protocol):
    """Attributes read from an asset row (the ORM model satisfies this)."""

    is_depreciable: bool
    purchase_date: date | None
    purchase_price: Decimal | None
    residual_value: Decimal | None
    useful_life_months: int | None
    depreciation_start_date: date | None
    depreciation_stopped_at: date | None


@dataclass(frozen=True, slots=True)
class DepreciationInput:
    """Financial parameters of one asset, decoupled from the ORM."""

    is_depreciable: bool
    purchase_price: Decimal | None
    residual_value: Decimal | None
    useful_life_months: int | None
    depreciation_start_date: date | None
    depreciation_stopped_at: date | None = None

    @classmethod
    def from_asset(cls, asset: DepreciableAsset) -> DepreciationInput:
        """Build the input from an asset, defaulting the start to ``purchase_date``."""
        return cls(
            is_depreciable=bool(asset.is_depreciable),
            purchase_price=asset.purchase_price,
            residual_value=asset.residual_value,
            useful_life_months=asset.useful_life_months,
            depreciation_start_date=asset.depreciation_start_date or asset.purchase_date,
            depreciation_stopped_at=asset.depreciation_stopped_at,
        )


@dataclass(frozen=True, slots=True)
class DepreciationResult:
    """Depreciation snapshot of one asset on ``as_of_date``.

    ``acquisition_cost`` and ``residual_value`` are ``0.00`` when not provided.
    ``end_of_life_date`` is ``None`` when the asset is not depreciated (flag
    off or parameters incomplete); ``effective_date`` is the date the
    accumulation actually stops at (``as_of_date`` or the stop date).
    """

    as_of_date: date
    effective_date: date
    is_depreciable: bool
    acquisition_cost: Decimal
    residual_value: Decimal
    depreciable_base: Decimal
    annual_depreciation: Decimal
    monthly_depreciation: Decimal
    accumulated_depreciation: Decimal
    current_book_value: Decimal
    end_of_life_date: date | None
    total_useful_days: int
    elapsed_days: int


class DepreciationCalculatorService:
    """Stateless straight-line daily pro-rata calculator (PRD Bagian 14)."""

    method = STRAIGHT_LINE

    def calculate(self, params: DepreciationInput, *, as_of_date: date) -> DepreciationResult:
        """Return the depreciation snapshot of ``params`` on ``as_of_date``."""
        acquisition_cost = to_money(params.purchase_price or ZERO)
        residual_value = to_money(params.residual_value or ZERO)
        effective_date = as_of_date
        if params.depreciation_stopped_at is not None:
            effective_date = min(as_of_date, params.depreciation_stopped_at)

        start = params.depreciation_start_date
        months = params.useful_life_months
        if (
            not params.is_depreciable
            or params.purchase_price is None
            or start is None
            or months is None
            or months <= 0
        ):
            # Not depreciated: the book value stays at the acquisition cost.
            return DepreciationResult(
                as_of_date=as_of_date,
                effective_date=effective_date,
                is_depreciable=params.is_depreciable,
                acquisition_cost=acquisition_cost,
                residual_value=residual_value,
                depreciable_base=ZERO,
                annual_depreciation=ZERO,
                monthly_depreciation=ZERO,
                accumulated_depreciation=ZERO,
                current_book_value=acquisition_cost,
                end_of_life_date=None,
                total_useful_days=0,
                elapsed_days=0,
            )

        depreciable_base = max(acquisition_cost - residual_value, ZERO)
        end_of_life_date = start + relativedelta(months=months)
        total_useful_days = (end_of_life_date - start).days
        elapsed_days = min(total_useful_days, max((effective_date - start).days, 0))
        accumulated = to_money(
            depreciable_base * Decimal(elapsed_days) / Decimal(total_useful_days)
        )
        # The floor never exceeds the cost, so an invalid residual > cost (blocked
        # by asset validation) can never inflate the book value.
        floor = min(residual_value, acquisition_cost)

        return DepreciationResult(
            as_of_date=as_of_date,
            effective_date=effective_date,
            is_depreciable=True,
            acquisition_cost=acquisition_cost,
            residual_value=residual_value,
            depreciable_base=depreciable_base,
            annual_depreciation=to_money(depreciable_base * MONTHS_PER_YEAR / Decimal(months)),
            monthly_depreciation=to_money(depreciable_base / Decimal(months)),
            accumulated_depreciation=accumulated,
            current_book_value=max(floor, acquisition_cost - accumulated),
            end_of_life_date=end_of_life_date,
            total_useful_days=total_useful_days,
            elapsed_days=elapsed_days,
        )

    def calculate_for_asset(
        self, asset: DepreciableAsset, *, as_of_date: date
    ) -> DepreciationResult:
        """Shortcut for ``calculate(DepreciationInput.from_asset(asset), ...)``."""
        return self.calculate(DepreciationInput.from_asset(asset), as_of_date=as_of_date)


__all__ = [
    "DISCLAIMER",
    "DepreciableAsset",
    "DepreciationCalculatorService",
    "DepreciationInput",
    "DepreciationResult",
    "STRAIGHT_LINE",
    "ZERO",
    "to_money",
    "today_utc",
]
