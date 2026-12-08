"""Office lookup scoped to the authenticated actor (task 3.3)."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import OFFICE_SCOPED_ROLES
from app.core.errors import ForbiddenError
from app.db.models import Office, User


async def list_offices(session: AsyncSession, *, actor: User) -> list[Office]:
    """Return the offices the actor may target when managing members.

    Company-wide actors see every office of their company (active or not, so the
    UI can keep showing historical members); office-scoped actors only see their
    own office. ``offices`` is RLS-protected and the explicit ``company_id``
    filter keeps the contract intact for privileged sessions.
    """
    if actor.company_id is None:
        raise ForbiddenError(
            "Akun Anda tidak terikat pada perusahaan mana pun.",
            code="TENANT_CONTEXT_REQUIRED",
        )

    query = (
        select(Office)
        .where(Office.company_id == actor.company_id)
        .order_by(Office.is_primary.desc(), Office.name)
    )

    if actor.role in OFFICE_SCOPED_ROLES:
        if actor.office_id is None:
            raise ForbiddenError(
                "Akun Anda tidak terikat pada kantor mana pun.",
                code="OFFICE_ACCESS_DENIED",
            )
        query = query.where(Office.id == actor.office_id)

    return list(await session.scalars(query))


__all__ = ["list_offices"]
