"""Routes for ``/api/v1/depreciation/*`` (module 07)."""

from __future__ import annotations

from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query

from app.core.dependencies import TenantSession, require_roles
from app.core.pagination import PaginationParams, pagination_params
from app.db.models import User, UserRole
from app.modules.depreciation import service
from app.modules.depreciation.calculator import today_utc
from app.modules.depreciation.schemas import DepreciationSummaryResponse

router = APIRouter(prefix="/depreciation", tags=["depreciation"])

DepreciationViewer = Annotated[
    User,
    Depends(
        require_roles(
            UserRole.COMPANY_OWNER,
            UserRole.COMPANY_ADMIN,
            UserRole.OFFICE_ADMIN,
            UserRole.INVENTORY_MANAGER,
        )
    ),
]


@router.get(
    "/summary",
    response_model=DepreciationSummaryResponse,
    summary="Ringkasan nilai perolehan, akumulasi penyusutan, dan nilai buku aset",
    description=(
        "Total perusahaan dan rincian per kantor pemilik (`home_office_id`) dihitung "
        "dari seluruh aset aktif (tidak diarsipkan) dalam cakupan pengguna. "
        "`office_admin`/`inventory_manager` otomatis dibatasi ke kantornya. "
        "Daftar `assets` dipaginasi dengan `limit`/`offset`; `total_assets` adalah "
        "jumlah seluruh aset dalam cakupan."
    ),
)
async def get_depreciation_summary(
    actor: DepreciationViewer,
    session: TenantSession,
    pagination: Annotated[PaginationParams, Depends(pagination_params)],
    office_id: UUID | None = Query(
        default=None,
        description="Batasi ke satu kantor pemilik aset (home office).",
    ),
    as_of_date: date | None = Query(
        default=None,
        description="Tanggal evaluasi (YYYY-MM-DD). Default: hari ini (UTC).",
    ),
) -> DepreciationSummaryResponse:
    return await service.get_depreciation_summary(
        session,
        actor=actor,
        as_of_date=as_of_date or today_utc(),
        office_id=office_id,
        limit=pagination.limit,
        offset=pagination.offset,
    )


__all__ = ["router"]
