"""Business logic for the per-user notifications inbox (module 03, task 2.2).

``notifications`` is RLS-protected, so the tenant session already hides other
companies' rows. Every query still filters ``company_id`` and ``user_id``
explicitly so a privileged/bypass connection cannot leak another user's inbox.
"""

from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.db.models import Notification, User


def _own_rows(actor: User) -> tuple:
    """Return the two predicate columns identifying ``actor``'s inbox rows."""
    if actor.company_id is None:  # pragma: no cover - tenant session rejects this
        raise RuntimeError("notifications require a tenant-scoped user")
    return (Notification.company_id == actor.company_id, Notification.user_id == actor.id)


async def list_notifications(
    session: AsyncSession,
    *,
    actor: User,
    limit: int,
    offset: int,
    is_read: bool | None = None,
) -> tuple[list[Notification], int]:
    """Return the authenticated user's notifications, newest first, plus total."""
    filters = list(_own_rows(actor))
    if is_read is not None:
        filters.append(Notification.is_read.is_(is_read))

    total = await session.scalar(
        select(func.count()).select_from(Notification).where(*filters)
    )
    rows = await session.scalars(
        select(Notification)
        .where(*filters)
        .order_by(Notification.created_at.desc(), Notification.id.desc())
        .limit(limit)
        .offset(offset)
    )
    return list(rows), total or 0


async def unread_count(session: AsyncSession, *, actor: User) -> int:
    """Count the authenticated user's unread notifications."""
    count = await session.scalar(
        select(func.count())
        .select_from(Notification)
        .where(*_own_rows(actor), Notification.is_read.is_(False))
    )
    return count or 0


async def mark_read(
    session: AsyncSession,
    *,
    actor: User,
    notification_id: UUID,
) -> Notification:
    """Mark one owned notification as read (idempotent)."""
    notification = await session.scalar(
        select(Notification)
        .where(Notification.id == notification_id, *_own_rows(actor))
        .with_for_update()
    )
    if notification is None:
        raise NotFoundError("Notifikasi tidak ditemukan.", code="NOTIFICATION_NOT_FOUND")

    if not notification.is_read:
        notification.is_read = True
        notification.read_at = datetime.now(UTC)
        await session.commit()
    return notification


async def mark_all_read(session: AsyncSession, *, actor: User) -> int:
    """Mark every unread notification of the authenticated user as read.

    Returns the number of rows that actually changed.
    """
    result = await session.execute(
        update(Notification)
        .where(*_own_rows(actor), Notification.is_read.is_(False))
        .values(is_read=True, read_at=datetime.now(UTC))
    )
    updated = result.rowcount or 0
    if updated:
        await session.commit()
    return updated


__all__ = [
    "list_notifications",
    "mark_all_read",
    "mark_read",
    "unread_count",
]
