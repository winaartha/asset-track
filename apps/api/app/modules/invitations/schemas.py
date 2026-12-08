"""Request/response models for the invitations module (task 2.3)."""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr
from pydantic import Field as PydanticField

from app.core.rbac import ManageableRole
from app.db.models import UserInvitation, UserRole
from app.modules.auth.schemas import NameStr, PasswordStr
from app.modules.users.schemas import UserSummary


class InvitationCreateRequest(BaseModel):
    """Invite an email address to join the actor's company/office."""

    email: EmailStr
    role: ManageableRole
    office_id: UUID | None = None


class InvitationAcceptRequest(BaseModel):
    """Activate an invited account using the one-shot token from the email."""

    token: str = PydanticField(min_length=1, max_length=512)
    name: NameStr
    password: PasswordStr


class InvitationSummary(BaseModel):
    """Pending invitation metadata (the raw token is never returned)."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: str
    role: UserRole
    office_id: UUID | None
    office_name: str | None = None
    status: str = "pending"
    expires_at: datetime
    created_at: datetime

    @classmethod
    def from_invitation(
        cls, invitation: UserInvitation, office_name: str | None = None
    ) -> InvitationSummary:
        return cls(
            id=invitation.id,
            email=invitation.email,
            role=invitation.role,
            office_id=invitation.office_id,
            office_name=office_name,
            status="pending",
            expires_at=invitation.expires_at,
            created_at=invitation.created_at,
        )


class InvitationCreateResponse(BaseModel):
    message: str
    invitation: InvitationSummary


class InvitationAcceptResponse(BaseModel):
    message: str
    user: UserSummary


__all__ = [
    "InvitationAcceptRequest",
    "InvitationAcceptResponse",
    "InvitationCreateRequest",
    "InvitationCreateResponse",
    "InvitationSummary",
]
