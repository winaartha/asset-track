"""Depreciation snapshot embedded in asset list/detail responses.

The formula lives in :mod:`app.modules.depreciation.calculator` (module 07,
``DepreciationCalculatorService``). This adapter only maps its result onto the
public :class:`AssetDepreciationResponse` contract so ``GET /assets`` (field
``current_book_value``) and ``GET /assets/{id}`` (object ``depreciation``) use
exactly the same numbers as ``GET /depreciation/summary``.
"""

from __future__ import annotations

from datetime import date

from app.db.models import Asset
from app.modules.assets.schemas import AssetDepreciationResponse
from app.modules.depreciation.calculator import (
    DISCLAIMER,
    STRAIGHT_LINE,
    DepreciationCalculatorService,
    DepreciationInput,
    today_utc,
)

_calculator = DepreciationCalculatorService()


def compute_depreciation(
    asset: Asset,
    *,
    as_of_date: date | None = None,
) -> AssetDepreciationResponse:
    """Return the straight-line snapshot of ``asset`` on ``as_of_date`` (default: today UTC)."""
    params = DepreciationInput.from_asset(asset)
    result = _calculator.calculate(params, as_of_date=as_of_date or today_utc())

    return AssetDepreciationResponse(
        is_depreciable=result.is_depreciable,
        method=asset.depreciation_method or STRAIGHT_LINE,
        purchase_date=asset.purchase_date,
        purchase_price=asset.purchase_price,
        residual_value=result.residual_value,
        useful_life_months=asset.useful_life_months,
        depreciation_start_date=params.depreciation_start_date,
        depreciation_stopped_at=asset.depreciation_stopped_at,
        annual_depreciation=result.annual_depreciation,
        monthly_depreciation=result.monthly_depreciation,
        accumulated_depreciation=result.accumulated_depreciation,
        current_book_value=result.current_book_value,
        as_of_date=result.as_of_date,
        disclaimer=DISCLAIMER,
    )


__all__ = ["DISCLAIMER", "compute_depreciation"]
