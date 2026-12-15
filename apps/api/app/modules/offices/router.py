"""``GET /api/v1/offices`` lookup for member management (module 02, task 3.3)."""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Path

from app.core.dependencies import TenantSession, require_roles
from app.core.errors import ForbiddenError
from app.db.models import User, UserRole
from app.modules.auth.schemas import OfficeSummary
from app.modules.offices import service
from app.modules.offices.schemas import (
    OfficeCreateRequest,
    OfficeQuotaResponse,
    OfficeResponse,
    OfficeUpdateRequest,
)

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


ManageOffices = Annotated[
    User,
    Depends(
        require_roles(
            UserRole.COMPANY_OWNER,
            UserRole.COMPANY_ADMIN,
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


@router.get("/quota", response_model=OfficeQuotaResponse, summary="Kuota kantor perusahaan")
async def get_office_quota(
    actor: ManageOffices,
    session: TenantSession,
) -> OfficeQuotaResponse:
    if actor.company_id is None:
        raise ForbiddenError(
            "Akun Anda tidak terikat pada perusahaan mana pun.",
            code="TENANT_CONTEXT_REQUIRED",
        )
    quota = await service.get_office_quota(session, company_id=actor.company_id)
    return OfficeQuotaResponse(**quota)


@router.get("/{office_id}", response_model=OfficeResponse)
async def get_office(
    office_id: Annotated[UUID, Path(description="Office id")],
    actor: ListOffices,
    session: TenantSession,
) -> OfficeResponse:
    office = await service.get_office(session, actor=actor, office_id=office_id)
    return OfficeResponse.model_validate(office)


@router.post("", response_model=OfficeResponse, status_code=201)
async def create_office(
    payload: OfficeCreateRequest,
    actor: ManageOffices,
    session: TenantSession,
) -> OfficeResponse:
    office = await service.create_office(
        session,
        actor=actor,
        name=payload.name,
        code=payload.code.upper(),
        address=payload.address,
        city=payload.city,
    )
    return OfficeResponse.model_validate(office)


PatchOffices = Annotated[
    User,
    Depends(
        require_roles(
            UserRole.COMPANY_OWNER,
            UserRole.COMPANY_ADMIN,
            UserRole.OFFICE_ADMIN,
        )
    ),
]


@router.patch("/{office_id}", response_model=OfficeResponse)
async def update_office(
    office_id: Annotated[UUID, Path(description="Office id")],
    payload: OfficeUpdateRequest,
    actor: PatchOffices,
    session: TenantSession,
) -> OfficeResponse:
    office = await service.update_office(
        session,
        actor=actor,
        office_id=office_id,
        name=payload.name,
        code=payload.code,
        address=payload.address,
        city=payload.city,
        is_active=payload.is_active,
    )
    return OfficeResponse.model_validate(office)


@router.delete("/{office_id}", response_model=OfficeResponse)
async def deactivate_office(
    office_id: Annotated[UUID, Path(description="Office id")],
    actor: ManageOffices,
    session: TenantSession,
) -> OfficeResponse:
    office = await service.deactivate_office(
        session,
        actor=actor,
        office_id=office_id,
    )
    return OfficeResponse.model_validate(office)


__all__ = ["router"]
