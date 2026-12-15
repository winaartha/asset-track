"""Schemas for ``/api/v1/depreciation/summary`` (module 07)."""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel

from app.db.models import AssetOperationalStatus


class OfficeDepreciationSummary(BaseModel):
    """Aggregated acquisition cost and book value for one office."""

    office_id: UUID
    office_name: str
    office_code: str
    asset_count: int
    total_acquisition_cost: Decimal
    total_accumulated_depreciation: Decimal
    total_book_value: Decimal


class AssetDepreciationItem(BaseModel):
    """Per-asset depreciation row shown in the Depreciation Overview."""

    asset_id: UUID
    asset_code: str
    asset_name: str
    home_office_id: UUID
    home_office_name: str
    operational_status: AssetOperationalStatus
    is_depreciable: bool
    purchase_price: Decimal | None
    residual_value: Decimal
    useful_life_months: int | None
    accumulated_depreciation: Decimal
    current_book_value: Decimal


class DepreciationSummaryResponse(BaseModel):
    """Company/office depreciation summary with non-accounting disclaimer."""

    as_of_date: date
    total_assets: int
    depreciable_assets: int
    total_acquisition_cost: Decimal
    total_accumulated_depreciation: Decimal
    total_book_value: Decimal
    disclaimer: str
    by_office: list[OfficeDepreciationSummary]
    assets: list[AssetDepreciationItem]


__all__ = [
    "AssetDepreciationItem",
    "DepreciationSummaryResponse",
    "OfficeDepreciationSummary",
]
