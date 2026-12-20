"""Contract-first router skeleton for ``/api/v1/reports/*`` (module 09)."""

from __future__ import annotations

from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query

from app.core.dependencies import TenantSession, require_roles
from app.core.errors import AppError
from app.core.pagination import PaginationParams, pagination_params
from app.db.models import (
    AssetCondition,
    AssetOperationalStatus,
    BorrowingRequestStatus,
    BorrowingReturnCondition,
    User,
    UserRole,
)
from app.modules.reports.schemas import ReportFormat, ReportPreviewResponse, ReportType

router = APIRouter(prefix="/reports", tags=["reports"])

ReportViewer = Annotated[
    User,
    Depends(
        require_roles(
            UserRole.COMPANY_OWNER,
            UserRole.COMPANY_ADMIN,
            UserRole.OFFICE_ADMIN,
        )
    ),
]


@router.get(
    "/{report_type}",
    response_model=ReportPreviewResponse,
    summary="Preview 10 jenis laporan (JSON) atau ekspor CSV/PDF (Paid Tier)",
    responses={
        200: {
            "description": (
                "JSON preview atau stream file CSV (`text/csv`) / "
                "PDF (`application/pdf`)"
            ),
            "content": {
                "application/json": {},
                "text/csv": {"schema": {"type": "string", "format": "binary"}},
                "application/pdf": {"schema": {"type": "string", "format": "binary"}},
            },
        }
    },
)
async def get_report(
    report_type: ReportType,
    _actor: ReportViewer,
    _session: TenantSession,
    _pagination: Annotated[PaginationParams, Depends(pagination_params)],
    format: ReportFormat = Query(default=ReportFormat.JSON),
    office_id: UUID | None = Query(default=None),
    category_id: UUID | None = Query(default=None),
    condition: AssetCondition | None = Query(default=None),
    operational_status: AssetOperationalStatus | None = Query(default=None),
    borrowing_status: BorrowingRequestStatus | None = Query(default=None),
    return_condition: BorrowingReturnCondition | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    as_of_date: date | None = Query(default=None),
) -> ReportPreviewResponse:
    raise AppError(
        "Endpoint laporan dan ekspor belum diimplementasikan.",
        status_code=501,
        code="NOT_IMPLEMENTED",
    )


__all__ = ["router"]
