"""Request and response schemas for ``/api/v1/borrowings/*`` (module 08)."""

from __future__ import annotations

from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.db.models import (
    AssetCondition,
    AssetOperationalStatus,
    BorrowingExtensionStatus,
    BorrowingItemStatus,
    BorrowingRequestStatus,
    BorrowingReturnCondition,
)


class BorrowingItemResponse(BaseModel):
    """One asset line item inside a borrowing request."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    asset_id: UUID
    asset_code: str
    asset_name: str
    asset_condition: AssetCondition
    asset_operational_status: AssetOperationalStatus
    status: BorrowingItemStatus
    return_requested_at: datetime | None = None
    returned_at: datetime | None = None
    return_condition: BorrowingReturnCondition | None = None
    return_notes: str | None = None
    rejection_reason: str | None = None


class BorrowingExtensionResponse(BaseModel):
    """Due-date extension request history entry."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    borrowing_request_id: UUID
    requested_by_user_id: UUID | None = None
    requested_by_name: str | None = None
    reviewed_by_user_id: UUID | None = None
    reviewed_by_name: str | None = None
    previous_expected_return_date: date
    requested_expected_return_date: date
    reason: str
    status: BorrowingExtensionStatus
    review_notes: str | None = None
    reviewed_at: datetime | None = None
    created_at: datetime


class BorrowingSummaryResponse(BaseModel):
    """Compact borrowing header returned by list/filter endpoints."""

    id: UUID
    company_id: UUID
    request_code: str
    source_office_id: UUID
    source_office_name: str
    target_office_id: UUID
    target_office_name: str
    requested_by_user_id: UUID | None = None
    requested_by_name: str | None = None
    status: BorrowingRequestStatus
    requested_start_date: date
    expected_return_date: date
    item_count: int
    active_item_count: int
    created_at: datetime
    updated_at: datetime


class BorrowingDetailResponse(BorrowingSummaryResponse):
    """Full borrowing transaction including line items and extension history."""

    reason: str
    handover_notes: str | None = None
    rejection_reason: str | None = None
    approved_by_user_id: UUID | None = None
    approved_by_name: str | None = None
    approved_at: datetime | None = None
    ready_at: datetime | None = None
    received_by_user_id: UUID | None = None
    received_by_name: str | None = None
    received_at: datetime | None = None
    completed_at: datetime | None = None
    expires_at: date | None = None
    items: list[BorrowingItemResponse]
    extensions: list[BorrowingExtensionResponse]


class BorrowingCreateRequest(BaseModel):
    """Payload to submit a multi-asset inter-office borrowing request."""

    source_office_id: UUID
    target_office_id: UUID
    asset_ids: list[UUID] = Field(min_length=1, max_length=50)
    requested_start_date: date
    expected_return_date: date
    reason: str = Field(min_length=1, max_length=1000)


class BorrowingApproveRequest(BaseModel):
    """Optional approval notes."""

    notes: str | None = Field(default=None, max_length=500)


class BorrowingReasonRequest(BaseModel):
    """Reason provided when rejecting or cancelling a borrowing request."""

    reason: str = Field(min_length=1, max_length=1000)


class BorrowingHandoverRequest(BaseModel):
    """Optional notes when marking approved items ready for handover."""

    handover_notes: str | None = Field(default=None, max_length=1000)


class BorrowingReceiveRequest(BaseModel):
    """Optional notes/scanned asset IDs when confirming physical receipt."""

    notes: str | None = Field(default=None, max_length=500)
    scanned_asset_ids: list[UUID] | None = None


class BorrowingExtensionCreateRequest(BaseModel):
    """Request to extend expected return date on an active loan."""

    new_expected_return_date: date
    reason: str = Field(min_length=1, max_length=1000)


class BorrowingExtensionDecisionRequest(BaseModel):
    """Approve or reject a pending due-date extension request."""

    extension_id: UUID | None = None
    approve: bool = True
    review_notes: str | None = Field(default=None, max_length=500)


class BorrowingReturnRequest(BaseModel):
    """Initiate full or partial return for selected items."""

    item_ids: list[UUID] = Field(min_length=1, max_length=50)
    notes: str | None = Field(default=None, max_length=500)


class BorrowingReturnInspectionItem(BaseModel):
    """Actual physical inspection outcome for one returned item."""

    borrowing_item_id: UUID
    condition: BorrowingReturnCondition
    notes: str | None = Field(default=None, max_length=500)


class BorrowingReturnConfirmRequest(BaseModel):
    """Confirm physical return and inspect one or more items."""

    items: list[BorrowingReturnInspectionItem] = Field(min_length=1, max_length=50)


class BorrowingLifecycleJobResponse(BaseModel):
    """Summary returned by the borrowing expiration/overdue evaluator."""

    as_of_date: date
    expired_count: int
    overdue_count: int
    reminded_count: int


BorrowingDirection = Literal["incoming", "outgoing", "all"]
