"""Helpers for resolving tenant-scoped resources (task 2.3)."""

from __future__ import annotations

from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.db.models import Office


async def get_company_office(
    session: AsyncSession, *, company_id: UUID, office_id: UUID
) -> Office:
    """Load an office only when it belongs to ``company_id``.

    ``offices`` is RLS-protected, so in production the tenant session already
    hides other companies' rows; the explicit ``company_id`` check keeps the
    contract intact for bypass/privileged connections too.
    """
    office = await session.get(Office, office_id)
    if office is None or office.company_id != company_id:
        raise NotFoundError("Kantor tidak ditemukan.", code="OFFICE_NOT_FOUND")
    return office


__all__ = ["get_company_office"]
