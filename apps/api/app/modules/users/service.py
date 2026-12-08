"""Business logic for company member management (module 02, task 2.3).

``users`` is not RLS-protected (login happens before tenant context), so every
query here filters ``company_id`` explicitly. That keeps tenant isolation intact
even when the session runs with elevated privileges.
"""

from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import OFFICE_SCOPED_ROLES, assert_office_access
from app.core.errors import ForbiddenError, NotFoundError, ValidationFailedError
from app.core.quota import enforce_user_quota
from app.core.rbac import ensure_can_manage_role
from app.core.scoping import get_company_office
from app.db.models import Office, RefreshToken, User, UserRole


def _like_pattern(value: str) -> str:
    """Build an ILIKE pattern that treats user input as a literal string.

    Without escaping, ``%`` and ``_`` would act as wildcards and let a search
    like ``%`` match every member.
    """
    escaped = value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


def _ensure_target_in_scope(actor: User, target: User) -> None:
    """``office_admin`` may only touch members of their own office."""
    if actor.role in OFFICE_SCOPED_ROLES:
        if actor.office_id is None or target.office_id != actor.office_id:
            raise ForbiddenError(
                "Anda hanya dapat mengelola anggota di kantor tempat Anda terdaftar.",
                code="OFFICE_ACCESS_DENIED",
            )


async def _get_managed_target(
    session: AsyncSession, *, actor: User, user_id: UUID
) -> User:
    target = await session.scalar(
        select(User)
        .where(User.id == user_id, User.company_id == actor.company_id)
        .with_for_update()
    )
    if target is None:
        raise NotFoundError("Pengguna tidak ditemukan.", code="USER_NOT_FOUND")
    _ensure_target_in_scope(actor, target)
    return target


async def _office_name(
    session: AsyncSession, office_id: UUID | None
) -> str | None:
    if office_id is None:
        return None
    office = await session.get(Office, office_id)
    return office.name if office is not None else None


async def list_users(
    session: AsyncSession,
    *,
    actor: User,
    limit: int,
    offset: int,
    role: UserRole | None = None,
    office_id: UUID | None = None,
    is_active: bool | None = None,
    search: str | None = None,
) -> tuple[list[tuple[User, str | None]], int]:
    """Return members visible to ``actor`` plus the total row count."""
    filters = [User.company_id == actor.company_id]

    if actor.role in OFFICE_SCOPED_ROLES:
        if actor.office_id is None:
            raise ForbiddenError(
                "Akun Anda tidak terikat pada kantor mana pun.",
                code="OFFICE_ACCESS_DENIED",
            )
        if office_id is not None:
            # Rejects a cross-office filter for office-scoped actors.
            assert_office_access(office_id, actor)
        filters.append(User.office_id == actor.office_id)
    elif office_id is not None:
        # Company-wide actors may filter by any office inside their company.
        await get_company_office(
            session, company_id=actor.company_id, office_id=office_id
        )
        filters.append(User.office_id == office_id)

    if role is not None:
        filters.append(User.role == role)
    if is_active is not None:
        filters.append(User.is_active.is_(is_active))
    if search:
        pattern = _like_pattern(search.strip())
        filters.append(
            or_(
                User.name.ilike(pattern, escape="\\"),
                User.email.ilike(pattern, escape="\\"),
            )
        )

    total = await session.scalar(
        select(func.count()).select_from(User).where(*filters)
    )
    rows = await session.execute(
        select(User, Office.name)
        .outerjoin(Office, Office.id == User.office_id)
        .where(*filters)
        .order_by(User.created_at, User.name)
        .limit(limit)
        .offset(offset)
    )
    return [(user, office_name) for user, office_name in rows.all()], total or 0


async def update_user_role(
    session: AsyncSession,
    *,
    actor: User,
    user_id: UUID,
    role: UserRole,
    office_id: UUID | None,
) -> tuple[User, str | None]:
    """Change a member's role, enforcing the anti-escalation hierarchy."""
    target = await _get_managed_target(session, actor=actor, user_id=user_id)

    # The actor must be able to manage both the current and the new role.
    ensure_can_manage_role(actor.role, target.role)
    ensure_can_manage_role(actor.role, role)

    now = datetime.now(UTC)
    if role in OFFICE_SCOPED_ROLES:
        resolved_office_id = office_id if office_id is not None else target.office_id
        if resolved_office_id is None:
            raise ValidationFailedError(
                "Role ini wajib memiliki office_id.",
                code="OFFICE_REQUIRED",
                details={"role": role.value},
            )
        assert_office_access(resolved_office_id, actor)
        office = await get_company_office(
            session, company_id=actor.company_id, office_id=resolved_office_id
        )
        if not office.is_active:
            raise ValidationFailedError(
                "Kantor tujuan tidak aktif.",
                code="OFFICE_INACTIVE",
            )
        office_name = office.name
    else:
        if office_id is not None:
            raise ValidationFailedError(
                "Role level perusahaan tidak boleh memiliki office_id.",
                code="OFFICE_NOT_ALLOWED",
                details={"role": role.value},
            )
        resolved_office_id = None
        office_name = None

    target.role = role
    target.office_id = resolved_office_id
    target.updated_at = now
    await session.commit()
    return target, office_name


async def update_user_status(
    session: AsyncSession,
    *,
    actor: User,
    user_id: UUID,
    is_active: bool,
) -> tuple[User, str | None]:
    """Activate/deactivate a member; deactivation kills every active session."""
    target = await _get_managed_target(session, actor=actor, user_id=user_id)
    ensure_can_manage_role(actor.role, target.role)

    # Resolve the office name before the write/commit (the office never changes
    # here) so the caller does not query after the transaction ends.
    office_name = await _office_name(session, target.office_id)

    now = datetime.now(UTC)
    if target.is_active != is_active:
        if is_active:
            # Re-activation consumes an active seat just like a new invitation.
            assert actor.company_id is not None
            await enforce_user_quota(
                session,
                company_id=actor.company_id,
                now=now,
                adding_seat=True,
            )
        target.is_active = is_active
        target.updated_at = now
        if not is_active:
            await session.execute(
                update(RefreshToken)
                .where(
                    RefreshToken.user_id == target.id,
                    RefreshToken.revoked_at.is_(None),
                )
                .values(revoked_at=now)
            )
        await session.commit()

    return target, office_name


__all__ = ["list_users", "update_user_role", "update_user_status"]
