"""``/api/v1/users`` member management endpoints (module 02, task 2.3)."""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from fastapi import Path as PathParam

from app.core.dependencies import TenantSession, require_roles
from app.core.pagination import (
    PaginatedResponse,
    PaginationParams,
    pagination_params,
)
from app.db.models import User, UserRole
from app.modules.users import service
from app.modules.users.schemas import (
    UserRoleUpdateRequest,
    UserStatusUpdateRequest,
    UserSummary,
)

router = APIRouter(prefix="/users", tags=["users"])

# ``inventory_manager`` (and platform ``super_admin``) are intentionally absent:
# user management is denied for them at the router boundary (AC-08).
ManageUsers = Annotated[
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
    response_model=PaginatedResponse[UserSummary],
    summary="Daftar anggota perusahaan/kantor",
)
async def list_users(
    actor: ManageUsers,
    session: TenantSession,
    pagination: Annotated[PaginationParams, Depends(pagination_params)],
    role: UserRole | None = Query(default=None, description="Filter by role."),
    office_id: UUID | None = Query(
        default=None, description="Filter by office (company-wide actors only)."
    ),
    is_active: bool | None = Query(
        default=None, description="Filter by active status."
    ),
    search: str | None = Query(
        default=None, max_length=120, description="Search name or email."
    ),
) -> PaginatedResponse[UserSummary]:
    rows, total = await service.list_users(
        session,
        actor=actor,
        limit=pagination.limit,
        offset=pagination.offset,
        role=role,
        office_id=office_id,
        is_active=is_active,
        search=search,
    )
    return PaginatedResponse[UserSummary](
        items=[UserSummary.from_user(user, office_name) for user, office_name in rows],
        total=total,
        limit=pagination.limit,
        offset=pagination.offset,
    )


@router.patch(
    "/{user_id}/role",
    response_model=UserSummary,
    summary="Ubah role anggota (anti privilege escalation)",
)
async def update_user_role(
    user_id: Annotated[UUID, PathParam(description="Target user id")],
    payload: UserRoleUpdateRequest,
    actor: ManageUsers,
    session: TenantSession,
) -> UserSummary:
    target, office_name = await service.update_user_role(
        session,
        actor=actor,
        user_id=user_id,
        role=payload.role,
        office_id=payload.office_id,
    )
    return UserSummary.from_user(target, office_name)


@router.patch(
    "/{user_id}/status",
    response_model=UserSummary,
    summary="Aktifkan/nonaktifkan anggota (nonaktif mencabut sesi aktif)",
)
async def update_user_status(
    user_id: Annotated[UUID, PathParam(description="Target user id")],
    payload: UserStatusUpdateRequest,
    actor: ManageUsers,
    session: TenantSession,
) -> UserSummary:
    target, office_name = await service.update_user_status(
        session,
        actor=actor,
        user_id=user_id,
        is_active=payload.is_active,
    )
    return UserSummary.from_user(target, office_name)


__all__ = ["router"]
