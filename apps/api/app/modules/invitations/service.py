"""Business logic for member invitations (module 02, task 2.3).

Invitation creation runs inside the actor's tenant session, while accepting an
invitation runs *before* a tenant context exists and therefore uses the audited
bypass session. Tokens are stored as SHA-256 digests and are single-use.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.dependencies import OFFICE_SCOPED_ROLES, assert_office_access
from app.core.errors import (
    AppError,
    ConflictError,
    ForbiddenError,
    InvalidTokenError,
    ValidationFailedError,
)
from app.core.rbac import ensure_can_manage_role
from app.core.scoping import get_company_office
from app.core.security import generate_token, hash_password, hash_token
from app.db.models import (
    Company,
    Office,
    Subscription,
    SubscriptionPlan,
    User,
    UserInvitation,
    UserRole,
)
from app.modules.auth.service import normalize_email

ACTIVE_SUBSCRIPTION_STATUSES = ("active", "past_due")
ACTIVE_COMPANY_STATUS = "active"


# --------------------------------------------------------------------------- #
# Quota
# --------------------------------------------------------------------------- #


async def _active_plan(
    session: AsyncSession, company_id: UUID
) -> SubscriptionPlan | None:
    """Lock the active subscription row and return its plan.

    Locking serializes concurrent quota checks for the same company so two
    simultaneous invitations cannot both slip past ``max_users``.
    """
    subscription = await session.scalar(
        select(Subscription)
        .where(
            Subscription.company_id == company_id,
            Subscription.status.in_(ACTIVE_SUBSCRIPTION_STATUSES),
        )
        .order_by(Subscription.created_at.desc())
        .limit(1)
        .with_for_update()
    )
    if subscription is None:
        return None
    return await session.get(SubscriptionPlan, subscription.plan_id)


async def _usage(
    session: AsyncSession, *, company_id: UUID, now: datetime
) -> tuple[int, int]:
    active_users = await session.scalar(
        select(func.count())
        .select_from(User)
        .where(User.company_id == company_id, User.is_active.is_(True))
    )
    pending_invitations = await session.scalar(
        select(func.count())
        .select_from(UserInvitation)
        .where(
            UserInvitation.company_id == company_id,
            UserInvitation.accepted_at.is_(None),
            UserInvitation.revoked_at.is_(None),
            UserInvitation.expires_at > now,
        )
    )
    return active_users or 0, pending_invitations or 0


async def _enforce_quota(
    session: AsyncSession,
    *,
    company_id: UUID,
    now: datetime,
    adding_invitation: bool,
) -> None:
    """Reject when active users + pending invitations reach the plan limit.

    Creating an invitation adds one to the total, so it is rejected at
    ``used >= limit``. Accepting an invitation only moves a pending row to an
    active user (the total is unchanged), so it is rejected at ``used > limit``
    to allow accepting the seat that fills the plan.
    """
    plan = await _active_plan(session, company_id)
    if plan is None:
        raise AppError(
            "Langganan aktif perusahaan tidak ditemukan.",
            status_code=500,
            code="SUBSCRIPTION_NOT_CONFIGURED",
        )
    if plan.max_users_unlimited:
        return

    active_users, pending_invitations = await _usage(
        session, company_id=company_id, now=now
    )
    used = active_users + pending_invitations
    if adding_invitation:
        exceeded = used >= plan.max_users
    else:
        exceeded = used > plan.max_users
    if exceeded:
        raise ForbiddenError(
            "Kuota pengguna paket langganan Anda sudah penuh.",
            code="USER_QUOTA_EXCEEDED",
            details={
                "limit": plan.max_users,
                "used": used,
                "active_users": active_users,
                "pending_invitations": pending_invitations,
            },
        )


# --------------------------------------------------------------------------- #
# Create
# --------------------------------------------------------------------------- #


async def create_invitation(
    session: AsyncSession,
    *,
    actor: User,
    email: str,
    role: UserRole,
    office_id: UUID | None,
    settings: Settings,
) -> tuple[UserInvitation, Office | None, str]:
    """Create a pending invitation and return ``(row, office, raw_token)``."""
    assert actor.company_id is not None
    ensure_can_manage_role(actor.role, role)

    now = datetime.now(UTC)
    normalized_email = normalize_email(email)

    office: Office | None = None
    if role in OFFICE_SCOPED_ROLES:
        if office_id is None:
            raise ValidationFailedError(
                "Role ini wajib memiliki office_id.",
                code="OFFICE_REQUIRED",
                details={"role": role.value},
            )
        # office_admin may only invite into their own office.
        assert_office_access(office_id, actor)
        office = await get_company_office(
            session, company_id=actor.company_id, office_id=office_id
        )
        if not office.is_active:
            raise ValidationFailedError(
                "Kantor tujuan tidak aktif.",
                code="OFFICE_INACTIVE",
            )
    elif office_id is not None:
        raise ValidationFailedError(
            "Role level perusahaan tidak boleh memiliki office_id.",
            code="OFFICE_NOT_ALLOWED",
            details={"role": role.value},
        )

    # Strict Single-Company: an email already tied to any account cannot join a
    # second company through an invitation.
    existing_user = await session.scalar(
        select(User.id).where(func.lower(User.email) == normalized_email)
    )
    if existing_user is not None:
        raise ConflictError(
            "Email sudah terdaftar. Gunakan email lain.",
            code="EMAIL_TAKEN",
        )

    # Free the partial unique index from stale pending invitations so the same
    # address can be re-invited after an expiry.
    await session.execute(
        update(UserInvitation)
        .where(
            UserInvitation.company_id == actor.company_id,
            func.lower(UserInvitation.email) == normalized_email,
            UserInvitation.accepted_at.is_(None),
            UserInvitation.revoked_at.is_(None),
            UserInvitation.expires_at <= now,
        )
        .values(revoked_at=now, updated_at=now)
    )

    pending = await session.scalar(
        select(UserInvitation.id).where(
            UserInvitation.company_id == actor.company_id,
            func.lower(UserInvitation.email) == normalized_email,
            UserInvitation.accepted_at.is_(None),
            UserInvitation.revoked_at.is_(None),
        )
    )
    if pending is not None:
        raise ConflictError(
            "Undangan untuk email ini masih menunggu konfirmasi.",
            code="INVITATION_PENDING",
        )

    await _enforce_quota(
        session, company_id=actor.company_id, now=now, adding_invitation=True
    )

    raw_token = generate_token()
    invitation = UserInvitation(
        id=uuid4(),
        company_id=actor.company_id,
        office_id=office.id if office is not None else None,
        email=normalized_email,
        role=role,
        invited_by_user_id=actor.id,
        token_hash=hash_token(raw_token),
        expires_at=now + timedelta(days=settings.invitation_token_expire_days),
        created_at=now,
        updated_at=now,
    )
    session.add(invitation)
    try:
        await session.commit()
    except IntegrityError as exc:
        # The pre-check is best-effort; the partial unique index is the real
        # guard against two simultaneous invitations for the same address.
        await session.rollback()
        raise ConflictError(
            "Undangan untuk email ini masih menunggu konfirmasi.",
            code="INVITATION_PENDING",
        ) from exc
    return invitation, office, raw_token


# --------------------------------------------------------------------------- #
# Accept
# --------------------------------------------------------------------------- #


async def accept_invitation(
    session: AsyncSession,
    *,
    raw_token: str,
    name: str,
    password: str,
) -> tuple[User, str | None]:
    """Activate an invited account; the invitation email already verified it."""
    now = datetime.now(UTC)
    invitation = await session.scalar(
        select(UserInvitation)
        .where(UserInvitation.token_hash == hash_token(raw_token))
        .with_for_update()
    )
    if (
        invitation is None
        or invitation.accepted_at is not None
        or invitation.revoked_at is not None
        or invitation.expires_at <= now
    ):
        raise InvalidTokenError()

    company = await session.get(Company, invitation.company_id)
    if company is None or company.status != ACTIVE_COMPANY_STATUS:
        raise ForbiddenError(
            "Perusahaan Anda tidak aktif. Hubungi administrator platform.",
            code="COMPANY_INACTIVE",
        )

    office: Office | None = None
    if invitation.role in OFFICE_SCOPED_ROLES:
        if invitation.office_id is None:
            raise InvalidTokenError()
        office = await session.get(Office, invitation.office_id)
        if (
            office is None
            or office.company_id != invitation.company_id
            or not office.is_active
        ):
            raise InvalidTokenError()

    normalized_email = normalize_email(invitation.email)
    existing_user = await session.scalar(
        select(User.id).where(func.lower(User.email) == normalized_email)
    )
    if existing_user is not None:
        raise ConflictError(
            "Email sudah terdaftar. Silakan login.",
            code="EMAIL_TAKEN",
        )

    await _enforce_quota(
        session, company_id=invitation.company_id, now=now, adding_invitation=False
    )

    user = User(
        id=uuid4(),
        company_id=invitation.company_id,
        office_id=invitation.office_id,
        name=name.strip(),
        email=normalized_email,
        password_hash=hash_password(password),
        role=invitation.role,
        is_email_verified=True,
        is_active=True,
        email_verified_at=now,
        created_at=now,
        updated_at=now,
    )
    invitation.accepted_at = now
    invitation.updated_at = now
    session.add(user)
    try:
        await session.commit()
    except IntegrityError as exc:
        # A concurrent registration/acceptance may have claimed the email.
        await session.rollback()
        raise ConflictError(
            "Email sudah terdaftar. Silakan login.",
            code="EMAIL_TAKEN",
        ) from exc
    return user, office.name if office is not None else None


__all__ = ["accept_invitation", "create_invitation"]
