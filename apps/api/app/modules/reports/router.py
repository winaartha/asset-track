"""Contract-first router skeleton for ``/api/v1/reports/*`` (module 09)."""

from __future__ import annotations

from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response

from app.core.dependencies import TenantSession, require_roles
from app.core.entitlements import EntitlementService
from app.core.pagination import PaginationParams, pagination_params
from app.db.models import (
    AssetCondition,
    AssetOperationalStatus,
    BorrowingRequestStatus,
    BorrowingReturnCondition,
    User,
    UserRole,
)
from app.modules.reports.export import export_filename, render_csv, render_pdf
from app.modules.reports.schemas import ReportFormat, ReportPreviewResponse, ReportType
from app.modules.reports.service import ReportFilterParams, ReportQueryService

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
                "JSON preview atau stream file CSV (`text/csv`) / PDF (`application/pdf`)"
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
    actor: ReportViewer,
    session: TenantSession,
    pagination: Annotated[PaginationParams, Depends(pagination_params)],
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
) -> ReportPreviewResponse | Response:
    if format != ReportFormat.JSON:
        assert actor.company_id is not None
        await EntitlementService(session).ensure_feature(actor.company_id, "export_reports")

    data = await ReportQueryService(session).generate(
        actor=actor,
        report_type=report_type,
        filters=ReportFilterParams(
            office_id=office_id,
            category_id=category_id,
            condition=condition,
            operational_status=operational_status,
            borrowing_status=borrowing_status,
            return_condition=return_condition,
            date_from=date_from,
            date_to=date_to,
            as_of_date=as_of_date,
        ),
    )
    if format == ReportFormat.CSV:
        filename = export_filename(data, "csv")
        return Response(
            content=render_csv(data),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )
    if format == ReportFormat.PDF:
        filename = export_filename(data, "pdf")
        return Response(
            content=render_pdf(data),
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )
    return data.to_preview(limit=pagination.limit, offset=pagination.offset)


__all__ = ["router"]
