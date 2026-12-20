"""Notification helpers for inter-office borrowing events (module 08)."""

from __future__ import annotations

from collections.abc import Iterable
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.background import BackgroundTasks

from app.core.email import EmailAdapter
from app.core.notifications import (
    NotificationCategory,
    NotificationDispatcher,
    NotificationEvent,
)
from app.db.models import User, UserRole


async def _active_users(
    session: AsyncSession,
    *,
    company_id: UUID,
    roles: tuple[UserRole, ...],
    office_id: UUID | None = None,
) -> list[User]:
    stmt = select(User).where(
        User.company_id == company_id,
        User.role.in_(roles),
        User.is_active.is_(True),
    )
    if office_id is not None:
        stmt = stmt.where(User.office_id == office_id)
    return list((await session.scalars(stmt)).all())


async def notify_users(
    session: AsyncSession,
    *,
    company_id: UUID,
    users: Iterable[User],
    event_type: str,
    title: str,
    body: str,
    reference_id: UUID,
    reference_type: str = "borrowing_request",
    email: EmailAdapter | None = None,
    background_tasks: BackgroundTasks | None = None,
) -> int:
    """Dispatch one operational notification to each unique active user."""
    dispatcher = NotificationDispatcher(
        session,
        email=email,
        background_tasks=background_tasks,
    )
    seen: set[UUID] = set()
    sent = 0
    for user in users:
        if not user.is_active or user.id in seen:
            continue
        seen.add(user.id)
        await dispatcher.dispatch(
            NotificationEvent(
                company_id=company_id,
                user_id=user.id,
                type=event_type,
                title=title,
                body=body,
                reference_type=reference_type,
                reference_id=reference_id,
                recipient_email=user.email,
                category=NotificationCategory.OPERATIONAL,
            )
        )
        sent += 1
    return sent


async def office_admins(
    session: AsyncSession,
    *,
    company_id: UUID,
    office_id: UUID,
) -> list[User]:
    """Return active ``office_admin`` accounts assigned to ``office_id``."""
    return await _active_users(
        session,
        company_id=company_id,
        roles=(UserRole.OFFICE_ADMIN,),
        office_id=office_id,
    )


async def office_members(
    session: AsyncSession,
    *,
    company_id: UUID,
    office_id: UUID,
) -> list[User]:
    """Return active ``office_admin`` and ``inventory_manager`` accounts at ``office_id``."""
    return await _active_users(
        session,
        company_id=company_id,
        roles=(UserRole.OFFICE_ADMIN, UserRole.INVENTORY_MANAGER),
        office_id=office_id,
    )


async def company_admins(
    session: AsyncSession,
    *,
    company_id: UUID,
) -> list[User]:
    """Return active ``company_owner`` and ``company_admin`` accounts."""
    return await _active_users(
        session,
        company_id=company_id,
        roles=(UserRole.COMPANY_OWNER, UserRole.COMPANY_ADMIN),
    )


async def user_by_id(
    session: AsyncSession,
    *,
    company_id: UUID,
    user_id: UUID | None,
) -> list[User]:
    if user_id is None:
        return []
    user = await session.get(User, user_id)
    if user is None or user.company_id != company_id or not user.is_active:
        return []
    return [user]


__all__ = [
    "company_admins",
    "notify_users",
    "office_admins",
    "office_members",
    "user_by_id",
]
