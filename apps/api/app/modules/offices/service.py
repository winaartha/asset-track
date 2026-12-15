"""Office management scoped to the authenticated tenant and actor."""

from __future__ import annotations

from uuid import UUID, uuid4

from sqlalchemy import inspect, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import OFFICE_SCOPED_ROLES
from app.core.errors import AppError, ConflictError, ForbiddenError, NotFoundError
from app.core.quota import ACTIVE_SUBSCRIPTION_STATUSES, enforce_office_quota, office_usage
from app.core.scoping import get_company_office
from app.db.models import Office, Subscription, SubscriptionPlan, User


async def _table_columns(
    session: AsyncSession,
    table_name: str,
) -> set[str]:
    def inspect_table(sync_session) -> set[str]:
        bind = sync_session.connection()
        inspector = inspect(bind)
        if not inspector.has_table(table_name):
            return set()
        return {column["name"] for column in inspector.get_columns(table_name)}

    return await session.run_sync(inspect_table)


async def _office_has_active_assets(
    session: AsyncSession,
    *,
    office_id: UUID,
) -> bool:
    columns = await _table_columns(session, "assets")
    office_cols = [
        col for col in ("home_office_id", "current_office_id", "office_id") if col in columns
    ]
    if not office_cols:
        return False

    office_filter = " OR ".join(f"{col} = :office_id" for col in office_cols)
    conditions = [f"({office_filter})"]
    if "archived_at" in columns:
        conditions.append("archived_at IS NULL")
    if "is_archived" in columns:
        conditions.append("is_archived = false")
    if "is_active" in columns:
        conditions.append("is_active = true")
    if "status" in columns:
        conditions.append("status NOT IN ('archived', 'disposed', 'inactive')")

    result = await session.execute(
        text(
            "SELECT EXISTS ("
            "SELECT 1 FROM assets WHERE "
            + " AND ".join(conditions)
            + ")"
        ),
        {"office_id": office_id},
    )
    return bool(result.scalar())


async def _office_has_open_loans(
    session: AsyncSession,
    *,
    office_id: UUID,
) -> bool:
    table_names = ("loans", "asset_loans", "borrowings", "inter_office_loans")
    office_columns = (
        "office_id",
        "from_office_id",
        "to_office_id",
        "borrower_office_id",
        "lender_office_id",
    )

    for table_name in table_names:
        columns = await _table_columns(session, table_name)
        matching = [column for column in office_columns if column in columns]
        if not matching:
            continue

        office_condition = " OR ".join(
            f"{column} = :office_id" for column in matching
        )
        conditions = [f"({office_condition})"]
        if "status" in columns:
            conditions.append(
                "status NOT IN ('returned', 'completed', 'cancelled', 'rejected', 'closed')"
            )
        if "returned_at" in columns:
            conditions.append("returned_at IS NULL")
        if "is_active" in columns:
            conditions.append("is_active = true")

        result = await session.execute(
            text(
                "SELECT EXISTS ("
                "SELECT 1 FROM "
                + table_name
                + " WHERE "
                + " AND ".join(conditions)
                + ")"
            ),
            {"office_id": office_id},
        )
        if result.scalar():
            return True
    return False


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


async def get_office_quota(
    session: AsyncSession,
    *,
    company_id: UUID,
) -> dict[str, int | str | bool]:
    subscription = await session.scalar(
        select(Subscription)
        .where(
            Subscription.company_id == company_id,
            Subscription.status.in_(ACTIVE_SUBSCRIPTION_STATUSES),
        )
        .order_by(Subscription.created_at.desc())
        .limit(1)
    )
    if subscription is None:
        raise AppError(
            "Langganan aktif perusahaan tidak ditemukan.",
            status_code=500,
            code="SUBSCRIPTION_NOT_CONFIGURED",
        )

    plan = await session.get(SubscriptionPlan, subscription.plan_id)
    if plan is None:
        raise AppError(
            "Paket langganan perusahaan tidak ditemukan.",
            status_code=500,
            code="SUBSCRIPTION_PLAN_NOT_CONFIGURED",
        )

    return {
        "plan_name": plan.name,
        "active_offices": await office_usage(session, company_id=company_id),
        "max_offices": plan.max_offices,
        "max_offices_unlimited": plan.max_offices_unlimited,
        "soft_locked": subscription.soft_locked,
    }


async def get_office(
    session: AsyncSession,
    *,
    actor: User,
    office_id: UUID,
) -> Office:
    if actor.company_id is None:
        raise ForbiddenError(
            "Akun Anda tidak terikat pada perusahaan mana pun.",
            code="TENANT_CONTEXT_REQUIRED",
        )
    office = await get_company_office(
        session,
        company_id=actor.company_id,
        office_id=office_id,
    )
    if actor.role in OFFICE_SCOPED_ROLES:
        if actor.office_id is None or actor.office_id != office.id:
            raise ForbiddenError(
                "Anda hanya dapat mengakses kantor tempat Anda terdaftar.",
                code="OFFICE_ACCESS_DENIED",
            )
    return office


async def assert_office_can_be_deactivated(
    session: AsyncSession,
    *,
    office: Office,
) -> None:
    if office.is_primary:
        raise ConflictError(
            "Kantor utama tidak dapat dinonaktifkan.",
            code="PRIMARY_OFFICE_DEACTIVATION",
            details={"office_id": str(office.id)},
        )

    active_users = await session.scalar(
        select(User.id)
        .where(
            User.office_id == office.id,
            User.is_active.is_(True),
        )
        .limit(1)
    )
    if active_users is not None:
        raise ConflictError(
            "Kantor tidak dapat dinonaktifkan karena masih memiliki user aktif.",
            code="OFFICE_HAS_ACTIVE_USERS",
            details={"office_id": str(office.id)},
        )

    if await _office_has_active_assets(session, office_id=office.id):
        raise ConflictError(
            "Kantor tidak dapat dinonaktifkan karena masih memiliki aset aktif.",
            code="OFFICE_HAS_ACTIVE_ASSETS",
            details={"office_id": str(office.id)},
        )

    if await _office_has_open_loans(session, office_id=office.id):
        raise ConflictError(
            "Kantor tidak dapat dinonaktifkan karena masih memiliki pinjaman aktif.",
            code="OFFICE_HAS_ACTIVE_LOANS",
            details={"office_id": str(office.id)},
        )


async def create_office(
    session: AsyncSession,
    *,
    actor: User,
    name: str,
    code: str,
    address: str | None,
    city: str | None,
) -> Office:
    if actor.company_id is None:
        raise ForbiddenError(
            "Akun Anda tidak terikat pada perusahaan mana pun.",
            code="TENANT_CONTEXT_REQUIRED",
        )
    await enforce_office_quota(session, company_id=actor.company_id)

    existing = await session.scalar(
        select(Office.id)
        .where(
            Office.company_id == actor.company_id,
            Office.code == code,
        )
        .with_for_update()
    )
    if existing is not None:
        raise ConflictError(
            "Kode kantor sudah digunakan di perusahaan ini.",
            code="OFFICE_CODE_TAKEN",
        )

    office = Office(
        id=uuid4(),
        company_id=actor.company_id,
        name=name,
        code=code,
        address=address,
        city=city,
        is_primary=False,
        is_active=True,
    )
    session.add(office)
    await session.flush()
    await session.refresh(office)
    return office


async def update_office(
    session: AsyncSession,
    *,
    actor: User,
    office_id: UUID,
    name: str | None,
    code: str | None,
    address: str | None,
    city: str | None,
    is_active: bool | None,
) -> Office:
    if actor.company_id is None:
        raise ForbiddenError(
            "Akun Anda tidak terikat pada perusahaan mana pun.",
            code="TENANT_CONTEXT_REQUIRED",
        )
    office = await session.get(Office, office_id)
    if office is None or office.company_id != actor.company_id:
        raise NotFoundError("Kantor tidak ditemukan.", code="OFFICE_NOT_FOUND")
    if actor.role in OFFICE_SCOPED_ROLES:
        if actor.office_id is None or actor.office_id != office.id:
            raise ForbiddenError(
                "Anda hanya dapat mengedit kantor tempat Anda terdaftar.",
                code="OFFICE_ACCESS_DENIED",
            )
        if code is not None or is_active is not None:
            raise ForbiddenError(
                "Office admin tidak dapat mengubah kode atau status kantor.",
                code="OFFICE_ACTION_FORBIDDEN",
            )

    if code is not None:
        code = code.upper()
        existing = await session.scalar(
            select(Office.id).where(
                Office.company_id == actor.company_id,
                Office.code == code,
                Office.id != office.id,
            )
        )
        if existing is not None:
            raise ConflictError(
                "Kode kantor sudah digunakan di perusahaan ini.",
                code="OFFICE_CODE_TAKEN",
            )

    if is_active is False and office.is_active:
        await assert_office_can_be_deactivated(session, office=office)
    if is_active is True and not office.is_active:
        await enforce_office_quota(session, company_id=actor.company_id)

    if name is not None:
        office.name = name
    if code is not None:
        office.code = code
    if address is not None:
        office.address = address
    if city is not None:
        office.city = city
    if is_active is not None:
        office.is_active = is_active
    await session.flush()
    await session.refresh(office)
    return office


async def deactivate_office(
    session: AsyncSession,
    *,
    actor: User,
    office_id: UUID,
) -> Office:
    if actor.company_id is None:
        raise ForbiddenError(
            "Akun Anda tidak terikat pada perusahaan mana pun.",
            code="TENANT_CONTEXT_REQUIRED",
        )
    office = await session.get(Office, office_id)
    if office is None or office.company_id != actor.company_id:
        raise NotFoundError("Kantor tidak ditemukan.", code="OFFICE_NOT_FOUND")
    if actor.role in OFFICE_SCOPED_ROLES:
        raise ForbiddenError(
            "Office admin tidak dapat menonaktifkan kantor.",
            code="OFFICE_ACTION_FORBIDDEN",
        )
    if office.is_active:
        await assert_office_can_be_deactivated(session, office=office)
        office.is_active = False
        await session.flush()
        await session.refresh(office)
    return office


__all__ = [
    "assert_office_can_be_deactivated",
    "create_office",
    "deactivate_office",
    "get_office",
    "get_office_quota",
    "list_offices",
    "update_office",
]
