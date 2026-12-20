"""Response schemas for ``/api/v1/dashboard/*`` (module 09)."""

from __future__ import annotations

from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel

from app.modules.assets.schemas import AssetActivityLogResponse


class DashboardCountBucket(BaseModel):
    """Named count bucket used for asset status/condition breakdowns."""

    key: str
    label: str
    count: int


class OfficeDashboardResponse(BaseModel):
    """Single-office operational & book-value dashboard summary."""

    office_id: UUID
    office_name: str
    office_code: str
    total_assets: int
    status_counts: list[DashboardCountBucket]
    condition_counts: list[DashboardCountBucket]
    pending_incoming_borrowings: int
    pending_outgoing_borrowings: int
    pending_return_requests: int
    overdue_borrowings: int
    active_borrowed_in: int
    active_borrowed_out: int
    total_book_value: Decimal
    recent_activities: list[AssetActivityLogResponse]


class CompanyOfficeAssetBreakdown(BaseModel):
    """Per-office asset and borrowing metrics inside Company Dashboard."""

    office_id: UUID
    office_name: str
    office_code: str
    asset_count: int
    borrowed_out_count: int
    borrowed_in_count: int
    total_book_value: Decimal


class DashboardQuotaSummary(BaseModel):
    """Subscription quota meter displayed on the Company Dashboard."""

    plan_code: str
    plan_name: str
    soft_locked: bool
    offices_used: int
    offices_limit: int | None
    offices_unlimited: bool
    assets_used: int
    assets_limit: int | None
    assets_unlimited: bool
    users_used: int
    users_limit: int | None
    users_unlimited: bool


class CompanyDashboardResponse(BaseModel):
    """Company-wide executive dashboard across all offices."""

    company_id: UUID
    company_name: str
    total_offices: int
    total_assets: int
    status_counts: list[DashboardCountBucket]
    condition_counts: list[DashboardCountBucket]
    pending_approvals: int
    overdue_borrowings: int
    active_borrowings: int
    total_acquisition_cost: Decimal
    total_accumulated_depreciation: Decimal
    total_book_value: Decimal
    disclaimer: str
    offices: list[CompanyOfficeAssetBreakdown]
    quota: DashboardQuotaSummary
