"""Request/response models for member management (module 02, task 2.3)."""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict
from pydantic import Field as PydanticField

from app.core.rbac import ManageableRole
from app.db.models import User, UserRole


class UserSummary(BaseModel):
    """A company member as returned by list/update endpoints."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    email: str
    role: UserRole
    company_id: UUID | None
    office_id: UUID | None
    office_name: str | None = None
    is_active: bool
    is_email_verified: bool
    last_login_at: datetime | None
    created_at: datetime

    @classmethod
    def from_user(cls, user: User, office_name: str | None = None) -> UserSummary:
        return cls(
            id=user.id,
            name=user.name,
            email=user.email,
            role=user.role,
            company_id=user.company_id,
            office_id=user.office_id,
            office_name=office_name,
            is_active=user.is_active,
            is_email_verified=user.is_email_verified,
            last_login_at=user.last_login_at,
            created_at=user.created_at,
        )


class UserRoleUpdateRequest(BaseModel):
    """Change a member's role (and office scope when required)."""

    role: ManageableRole
    office_id: UUID | None = PydanticField(
        default=None,
        description=(
            "Wajib untuk office_admin/inventory_manager. Diabaikan/ditolak "
            "untuk role level perusahaan."
        ),
    )


class UserStatusUpdateRequest(BaseModel):
    """Activate or deactivate a member."""

    is_active: bool


__all__ = [
    "UserRoleUpdateRequest",
    "UserStatusUpdateRequest",
    "UserSummary",
]
