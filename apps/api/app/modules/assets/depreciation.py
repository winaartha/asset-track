"""On-the-fly straight-line depreciation snapshot for asset responses.

Module 07 owns the full depreciation domain (summary endpoint, audit logging,
``depreciation_stopped_at`` hooks). Asset CRUD still has to return a book value
in ``GET /assets``/``GET /assets/{id}`` today, so this module provides the
PRD Bagian 14 formula as a small, dependency-free function that both list and
detail responses share. Module 07 can promote/replace it without changing the
public contract.
"""

from __future__ import annotations

from datetime import date
from decimal import ROUND_HALF_UP, Decimal

from dateutil.relativedelta import relativedelta

from app.db.models import Asset
from app.modules.assets.schemas import AssetDepreciationResponse

MONEY = Decimal("0.01")
ZERO = Decimal("0.00")

DISCLAIMER = (
    "Perhitungan penyusutan bersifat estimasi pengelolaan nilai aset internal dan "
    "tidak menggantikan standar akuntansi (PSAK) maupun ketentuan perpajakan "
    "resmi yang berlaku."
)


def _money(value: Decimal) -> Decimal:
    return value.quantize(MONEY, rounding=ROUND_HALF_UP)


def compute_depreciation(
    asset: Asset,
    *,
    as_of_date: date | None = None,
) -> AssetDepreciationResponse:
    """Return the PRD Bagian 14 straight-line pro-rata snapshot for ``asset``.

    The calculation is deliberately stateless: changing any financial field
    (price, residual, useful life, start date) automatically produces the new
    value on the next read (retroactive recalculation), and ``current_book_value``
    is clamped at ``residual_value``.
    """
    as_of = as_of_date or date.today()
    acquisition_cost = asset.purchase_price
    residual_value = asset.residual_value or ZERO
    months = asset.useful_life_months
    start = asset.depreciation_start_date or asset.purchase_date

    depreciable = bool(asset.is_depreciable)
    can_calculate = (
        depreciable
        and acquisition_cost is not None
        and months is not None
        and months > 0
        and start is not None
    )

    base = ZERO
    annual = ZERO
    monthly = ZERO
    accumulated = ZERO

    if acquisition_cost is not None:
        base = max(acquisition_cost - residual_value, ZERO)
        acquisition_cost = _money(acquisition_cost)

    if can_calculate:
        annual = _money(base * Decimal(12) / Decimal(months))
        monthly = _money(base / Decimal(months))

        end_of_life = start + relativedelta(months=months)
        total_useful_days = (end_of_life - start).days
        effective_date = as_of
        if asset.depreciation_stopped_at is not None:
            effective_date = min(effective_date, asset.depreciation_stopped_at)

        if total_useful_days > 0 and effective_date > start:
            elapsed_days = min(total_useful_days, (effective_date - start).days)
            accumulated = _money(base * Decimal(elapsed_days) / Decimal(total_useful_days))

    if acquisition_cost is None:
        current_book_value = ZERO
    elif can_calculate:
        current_book_value = max(residual_value, acquisition_cost - accumulated)
    else:
        current_book_value = acquisition_cost

    return AssetDepreciationResponse(
        is_depreciable=depreciable,
        method=asset.depreciation_method or "straight_line",
        purchase_date=asset.purchase_date,
        purchase_price=asset.purchase_price,
        residual_value=residual_value,
        useful_life_months=months,
        depreciation_start_date=start,
        depreciation_stopped_at=asset.depreciation_stopped_at,
        annual_depreciation=annual,
        monthly_depreciation=monthly,
        accumulated_depreciation=accumulated,
        current_book_value=_money(current_book_value),
        as_of_date=as_of,
        disclaimer=DISCLAIMER,
    )


__all__ = ["DISCLAIMER", "compute_depreciation"]
