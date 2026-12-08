"""``GET /api/v1/offices`` lookup for member management (module 02, task 3.3)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends

from app.core.dependencies import TenantSession, require_roles
from app.db.models import User, UserRole
from app.modules.auth.schemas import OfficeSummary
from app.modules.offices import service

router = APIRouter(prefix="/offices", tags=["offices"])

ListOffices = Annotated[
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
    "",
    response_model=list[OfficeSummary],
    summary="Daftar kantor dalam scope anggota",
)
async def list_offices(actor: ListOffices, session: TenantSession) -> list[OfficeSummary]:
    offices = await service.list_offices(session, actor=actor)
    return [OfficeSummary.model_validate(office) for office in offices]


__all__ = ["router"]
