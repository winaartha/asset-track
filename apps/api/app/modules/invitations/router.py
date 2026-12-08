"""``/api/v1/invitations`` endpoints (module 02, task 2.3)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.database import get_bypass_rls_db
from app.core.dependencies import TenantSession, require_roles
from app.core.email import EmailAdapter, get_email_adapter
from app.db.models import Company, User, UserRole
from app.modules.invitations import service
from app.modules.invitations.emails import build_invitation_email
from app.modules.invitations.schemas import (
    InvitationAcceptRequest,
    InvitationAcceptResponse,
    InvitationCreateRequest,
    InvitationCreateResponse,
    InvitationSummary,
)
from app.modules.users.schemas import UserSummary

router = APIRouter(prefix="/invitations", tags=["invitations"])

ManageInvitations = Annotated[
    User,
    Depends(
        require_roles(
            UserRole.COMPANY_OWNER,
            UserRole.COMPANY_ADMIN,
            UserRole.OFFICE_ADMIN,
        )
    ),
]

SessionDep = Annotated[AsyncSession, Depends(get_bypass_rls_db)]
SettingsDep = Annotated[Settings, Depends(get_settings)]
EmailDep = Annotated[EmailAdapter, Depends(get_email_adapter)]


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=InvitationCreateResponse,
    summary="Kirim undangan anggota via email",
)
async def create_invitation(
    payload: InvitationCreateRequest,
    background_tasks: BackgroundTasks,
    actor: ManageInvitations,
    session: TenantSession,
    settings: SettingsDep,
    email: EmailDep,
) -> InvitationCreateResponse:
    company = (
        await session.get(Company, actor.company_id)
        if actor.company_id is not None
        else None
    )
    invitation, office, raw_token = await service.create_invitation(
        session,
        actor=actor,
        email=payload.email,
        role=payload.role,
        office_id=payload.office_id,
        settings=settings,
    )
    subject, text, html = build_invitation_email(
        settings,
        company_name=company.name if company is not None else "AssetTrack",
        role=invitation.role.value,
        token=raw_token,
    )
    # The service has committed; a failing SMTP server must not undo the row.
    background_tasks.add_task(
        email.send_safe,
        invitation.email,
        subject,
        text,
        body_html=html,
    )
    return InvitationCreateResponse(
        message="Undangan berhasil dikirim.",
        invitation=InvitationSummary.from_invitation(
            invitation, office.name if office is not None else None
        ),
    )


@router.post(
    "/accept",
    response_model=InvitationAcceptResponse,
    summary="Terima undangan dan aktifkan akun",
)
async def accept_invitation(
    payload: InvitationAcceptRequest,
    session: SessionDep,
) -> InvitationAcceptResponse:
    user, office_name = await service.accept_invitation(
        session,
        raw_token=payload.token,
        name=payload.name,
        password=payload.password,
    )
    return InvitationAcceptResponse(
        message="Undangan diterima. Akun Anda sudah aktif, silakan login.",
        user=UserSummary.from_user(user, office_name),
    )


__all__ = ["router"]
