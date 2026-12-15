"""Request and response schemas for ``/api/v1/assets/*`` (module 06 & 07)."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.db.models import AssetCondition, AssetOperationalStatus


class AssetDepreciationResponse(BaseModel):
    """Dynamic straight-line pro-rata depreciation snapshot for one asset."""

    is_depreciable: bool
    method: str
    purchase_date: date | None
    purchase_price: Decimal | None
    residual_value: Decimal
    useful_life_months: int | None
    depreciation_start_date: date | None
    depreciation_stopped_at: date | None
    annual_depreciation: Decimal
    monthly_depreciation: Decimal
    accumulated_depreciation: Decimal
    current_book_value: Decimal
    as_of_date: date
    disclaimer: str


class AssetPhotoResponse(BaseModel):
    """Uploaded asset photo metadata with controlled presigned URL."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    asset_id: UUID
    object_key: str
    url: str
    content_type: str
    file_size_bytes: int
    sort_order: int
    created_at: datetime


class AssetActivityLogResponse(BaseModel):
    """Append-only asset activity log row."""

    id: UUID
    asset_id: UUID
    actor_user_id: UUID | None
    actor_name: str | None
    action: str
    description: str | None
    old_values: dict[str, Any] | None
    new_values: dict[str, Any] | None
    created_at: datetime


class AssetSummaryResponse(BaseModel):
    """Compact asset item returned by list/filter endpoints."""

    id: UUID
    company_id: UUID
    home_office_id: UUID
    home_office_name: str
    current_office_id: UUID
    current_office_name: str
    category_id: UUID
    category_name: str
    asset_code: str
    qr_payload: str
    asset_name: str
    brand: str | None
    model: str | None
    serial_number: str | None
    condition: AssetCondition
    operational_status: AssetOperationalStatus
    is_depreciable: bool
    purchase_price: Decimal | None
    current_book_value: Decimal | None
    primary_photo_url: str | None
    archived_at: datetime | None
    created_at: datetime
    updated_at: datetime


class AssetDetailResponse(AssetSummaryResponse):
    """Full asset detail including photos and calculated depreciation."""

    description: str | None
    warranty_expiration: date | None
    depreciation: AssetDepreciationResponse
    photos: list[AssetPhotoResponse]


class AssetCreateRequest(BaseModel):
    """Payload to register a new fixed asset."""

    home_office_id: UUID
    category_id: UUID
    asset_code: str | None = Field(default=None, min_length=1, max_length=50)
    asset_name: str = Field(min_length=1, max_length=150)
    brand: str | None = Field(default=None, max_length=100)
    model: str | None = Field(default=None, max_length=100)
    serial_number: str | None = Field(default=None, max_length=100)
    condition: AssetCondition = AssetCondition.GOOD
    operational_status: AssetOperationalStatus = AssetOperationalStatus.AVAILABLE
    is_depreciable: bool = True
    purchase_date: date | None = None
    purchase_price: Decimal | None = Field(default=None, ge=0)
    residual_value: Decimal = Field(default=Decimal("0"), ge=0)
    useful_life_months: int | None = Field(default=None, gt=0)
    depreciation_start_date: date | None = None
    warranty_expiration: date | None = None
    description: str | None = None


class AssetUpdateRequest(BaseModel):
    """Partial update payload for an existing fixed asset."""

    category_id: UUID | None = None
    asset_code: str | None = Field(default=None, min_length=1, max_length=50)
    asset_name: str | None = Field(default=None, min_length=1, max_length=150)
    brand: str | None = Field(default=None, max_length=100)
    model: str | None = Field(default=None, max_length=100)
    serial_number: str | None = Field(default=None, max_length=100)
    condition: AssetCondition | None = None
    operational_status: AssetOperationalStatus | None = None
    is_depreciable: bool | None = None
    purchase_date: date | None = None
    purchase_price: Decimal | None = Field(default=None, ge=0)
    residual_value: Decimal | None = Field(default=None, ge=0)
    useful_life_months: int | None = Field(default=None, gt=0)
    depreciation_start_date: date | None = None
    warranty_expiration: date | None = None
    description: str | None = None


__all__ = [
    "AssetActivityLogResponse",
    "AssetCreateRequest",
    "AssetDepreciationResponse",
    "AssetDetailResponse",
    "AssetPhotoResponse",
    "AssetSummaryResponse",
    "AssetUpdateRequest",
]
