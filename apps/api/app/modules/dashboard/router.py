"""Contract-first router skeleton for ``/api/v1/dashboard/*`` (module 09)."""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query

from app.core.dependencies import TenantSession, require_roles
from app.core.errors import AppError
from app.db.models import User, UserRole
from app.modules.dashboard.schemas import (
    CompanyDashboardResponse,
    OfficeDashboardResponse,
)

router = APIRouter(prefix="/dashboard", tags=["dashboard"])

OfficeDashboardViewer = Annotated[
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

CompanyDashboardViewer = Annotated[
    User,
    Depends(
        require_roles(
            UserRole.COMPANY_OWNER,
            UserRole.COMPANY_ADMIN,
        )
    ),
]


def _not_implemented() -> AppError:
    return AppError(
        "Endpoint dashboard belum diimplementasikan.",
        status_code=501,
        code="NOT_IMPLEMENTED",
    )


@router.get(
    "/office",
    response_model=OfficeDashboardResponse,
    summary="Metrik Office Dashboard untuk satu kantor",
)
async def get_office_dashboard(
    _actor: OfficeDashboardViewer,
    _session: TenantSession,
    office_id: UUID | None = Query(
        default=None,
        description=(
            "Wajib atau opsional untuk level perusahaan; "
            "diabaikan/divalidasi untuk level kantor."
        ),
    ),
) -> OfficeDashboardResponse:
    raise _not_implemented()


@router.get(
    "/company",
    response_model=CompanyDashboardResponse,
    summary="Metrik Company Dashboard lintas seluruh kantor dan nilai penyusutan",
)
async def get_company_dashboard(
    _actor: CompanyDashboardViewer,
    _session: TenantSession,
) -> CompanyDashboardResponse:
    raise _not_implemented()


__all__ = ["router"]
