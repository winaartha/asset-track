"""Company profile and asset-category domain logic."""

from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID, uuid4

from sqlalchemy import inspect, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, NotFoundError
from app.db.models import AssetCategory, Company


async def get_company(
    session: AsyncSession,
    *,
    company_id: UUID,
) -> Company:
    company = await session.get(Company, company_id)
    if company is None:
        raise NotFoundError("Perusahaan tidak ditemukan.", code="COMPANY_NOT_FOUND")
    return company


async def update_company(
    session: AsyncSession,
    *,
    company_id: UUID,
    name: str | None,
    phone: str | None,
    address: str | None,
) -> Company:
    company = await get_company(session, company_id=company_id)
    if name is not None:
        company.name = name
    if phone is not None:
        company.phone = phone
    if address is not None:
        company.address = address
    company.updated_at = datetime.now(UTC)
    await session.commit()
    await session.refresh(company)
    return company


async def list_categories(
    session: AsyncSession,
    *,
    company_id: UUID,
) -> list[AssetCategory]:
    rows = await session.scalars(
        select(AssetCategory)
        .where(AssetCategory.company_id == company_id)
        .order_by(AssetCategory.name)
    )
    return list(rows)


async def _table_columns(
    session: AsyncSession,
    table_name: str,
) -> set[str]:
    def inspect_table(sync_session) -> set[str]:
        inspector = inspect(sync_session.connection())
        if not inspector.has_table(table_name):
            return set()
        return {column["name"] for column in inspector.get_columns(table_name)}

    return await session.run_sync(inspect_table)


async def category_usage_count(
    session: AsyncSession,
    *,
    category_id: UUID,
) -> int:
    """Count active asset references when the assets table is available."""
    columns = await _table_columns(session, "assets")
    if "category_id" not in columns:
        return 0

    conditions = ["category_id = :category_id"]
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
            "SELECT COUNT(*) FROM assets WHERE " + " AND ".join(conditions)
        ),
        {"category_id": category_id},
    )
    return int(result.scalar() or 0)


async def is_category_in_use(
    session: AsyncSession,
    *,
    category_id: UUID,
) -> bool:
    return await category_usage_count(
        session,
        category_id=category_id,
    ) > 0


async def ensure_category_not_in_use(
    session: AsyncSession,
    *,
    category_id: UUID,
) -> None:
    count = await category_usage_count(session, category_id=category_id)
    if count > 0:
        raise ConflictError(
            "Kategori tidak dapat dihapus karena masih digunakan oleh aset aktif.",
            code="CATEGORY_IN_USE",
            details={"category_id": str(category_id), "active_assets": count},
        )


async def assert_category_not_in_use(
    session: AsyncSession,
    *,
    category_id: UUID,
) -> None:
    await ensure_category_not_in_use(session, category_id=category_id)


async def create_category(
    session: AsyncSession,
    *,
    company_id: UUID,
    name: str,
    description: str | None,
) -> AssetCategory:
    category = AssetCategory(
        id=uuid4(),
        company_id=company_id,
        name=name.strip(),
        description=description,
        is_active=True,
    )
    session.add(category)
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        raise ConflictError(
            "Nama kategori sudah digunakan di perusahaan ini.",
            code="CATEGORY_NAME_TAKEN",
        )
    await session.refresh(category)
    return category


async def get_category(
    session: AsyncSession,
    *,
    company_id: UUID,
    category_id: UUID,
) -> AssetCategory:
    category = await session.get(AssetCategory, category_id)
    if category is None or category.company_id != company_id:
        raise NotFoundError("Kategori tidak ditemukan.", code="CATEGORY_NOT_FOUND")
    return category


async def update_category(
    session: AsyncSession,
    *,
    company_id: UUID,
    category_id: UUID,
    name: str | None,
    description: str | None,
    is_active: bool | None,
) -> AssetCategory:
    category = await get_category(
        session,
        company_id=company_id,
        category_id=category_id,
    )
    if name is not None:
        category.name = name.strip()
    if description is not None:
        category.description = description
    if is_active is not None:
        if is_active is False:
            await ensure_category_not_in_use(session, category_id=category.id)
        category.is_active = is_active
    category.updated_at = datetime.now(UTC)
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        raise ConflictError(
            "Nama kategori sudah digunakan di perusahaan ini.",
            code="CATEGORY_NAME_TAKEN",
        )
    await session.refresh(category)
    return category


async def delete_category(
    session: AsyncSession,
    *,
    company_id: UUID,
    category_id: UUID,
) -> AssetCategory:
    category = await get_category(
        session,
        company_id=company_id,
        category_id=category_id,
    )
    await ensure_category_not_in_use(session, category_id=category.id)
    category.is_active = False
    category.updated_at = datetime.now(UTC)
    await session.commit()
    await session.refresh(category)
    return category


__all__ = [
    "assert_category_not_in_use",
    "category_usage_count",
    "create_category",
    "delete_category",
    "ensure_category_not_in_use",
    "get_category",
    "is_category_in_use",
    "list_categories",
    "update_company",
    "get_company",
    "update_category",
]
