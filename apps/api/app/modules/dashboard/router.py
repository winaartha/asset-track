"""Contract-first router skeleton for ``/api/v1/dashboard/*`` (module 09)."""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query

from app.core.dependencies import TenantSession, require_roles
from app.db.models import User, UserRole
from app.modules.dashboard import service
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


@router.get(
    "/office",
    response_model=OfficeDashboardResponse,
    summary="Metrik Office Dashboard untuk satu kantor",
)
async def get_office_dashboard(
    actor: OfficeDashboardViewer,
    session: TenantSession,
    office_id: UUID | None = Query(
        default=None,
        description=(
            "Wajib atau opsional untuk level perusahaan; diabaikan/divalidasi untuk level kantor."
        ),
    ),
) -> OfficeDashboardResponse:
    return await service.get_office_dashboard(session, actor=actor, office_id=office_id)


@router.get(
    "/company",
    response_model=CompanyDashboardResponse,
    summary="Metrik Company Dashboard lintas seluruh kantor dan nilai penyusutan",
)
async def get_company_dashboard(
    actor: CompanyDashboardViewer,
    session: TenantSession,
) -> CompanyDashboardResponse:
    return await service.get_company_dashboard(session, actor=actor)


__all__ = ["router"]
