"""Contract-first router skeleton for ``/api/v1/depreciation/*`` (module 07)."""

from __future__ import annotations

from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query

from app.core.dependencies import TenantSession, require_roles
from app.core.errors import AppError
from app.db.models import User, UserRole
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
)
async def get_depreciation_summary(
    _actor: DepreciationViewer,
    _session: TenantSession,
    office_id: UUID | None = Query(default=None),
    as_of_date: date | None = Query(default=None),
) -> DepreciationSummaryResponse:
    raise AppError(
        "Endpoint ringkasan penyusutan belum diimplementasikan.",
        status_code=501,
        code="NOT_IMPLEMENTED",
    )


__all__ = ["router"]
