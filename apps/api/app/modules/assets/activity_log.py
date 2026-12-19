"""Append-only audit trail for every mutation on a fixed asset (task 2.4).

There is deliberately no update or delete helper here: activity rows are only
ever inserted. CRUD, photo upload/delete, and future borrowing flows call
:func:`record_activity` so the history stays consistent across features.
"""

from __future__ import annotations

import enum
from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Asset, AssetActivityLog, User
from app.modules.assets.schemas import AssetActivityLogResponse

ASSET_CREATED = "ASSET_CREATED"
ASSET_UPDATED = "ASSET_UPDATED"
ASSET_CONDITION_STATUS_CHANGED = "ASSET_CONDITION_STATUS_CHANGED"
ASSET_ARCHIVED = "ASSET_ARCHIVED"
ASSET_PHOTO_ADDED = "ASSET_PHOTO_ADDED"
ASSET_PHOTO_DELETED = "ASSET_PHOTO_DELETED"
FINANCIAL_UPDATED = "FINANCIAL_UPDATED"

CONDITION_STATUS_FIELDS = frozenset({"condition", "operational_status"})

# Parameters that drive the depreciation formula (module 07, BR-08). Changing any
# of them recalculates the book value from the start, so they get their own
# FINANCIAL_UPDATED audit event instead of the generic ASSET_UPDATED one.
FINANCIAL_FIELDS = frozenset(
    {
        "is_depreciable",
        "purchase_price",
        "residual_value",
        "useful_life_months",
        "depreciation_start_date",
    }
)

SNAPSHOT_FIELDS = (
    "asset_code",
    "asset_name",
    "brand",
    "model",
    "serial_number",
    "category_id",
    "condition",
    "operational_status",
    "is_depreciable",
    "purchase_date",
    "purchase_price",
    "residual_value",
    "useful_life_months",
    "depreciation_start_date",
    "warranty_expiration",
    "description",
    "archived_at",
)


def _json_value(value: Any) -> Any:
    """Convert Python/ORM values into JSONB-safe primitives."""
    if isinstance(value, UUID):
        return str(value)
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, enum.Enum):
        return value.value
    return value


def asset_snapshot(asset: Asset) -> dict[str, Any]:
    """Return the audited attribute snapshot for an asset."""
    return {field: _json_value(getattr(asset, field)) for field in SNAPSHOT_FIELDS}


def record_activity(
    session: AsyncSession,
    *,
    asset: Asset,
    actor: User,
    action: str,
    description: str | None = None,
    old_values: dict[str, Any] | None = None,
    new_values: dict[str, Any] | None = None,
) -> None:
    """Stage one append-only activity row on the current transaction."""
    session.add(
        AssetActivityLog(
            company_id=asset.company_id,
            asset_id=asset.id,
            actor_user_id=actor.id,
            action=action,
            description=description,
            old_values=old_values,
            new_values=new_values,
        )
    )


async def list_activity_logs(
    session: AsyncSession,
    *,
    company_id: UUID,
    asset_id: UUID,
    limit: int,
    offset: int,
) -> tuple[list[AssetActivityLogResponse], int]:
    """Return one newest-first page of an asset's history plus the total.

    Tenant/office access is enforced by the caller before this query; the
    ``company_id``/``asset_id`` filters keep the read scoped even if a future
    caller forgets one of them.
    """
    conditions = (
        AssetActivityLog.company_id == company_id,
        AssetActivityLog.asset_id == asset_id,
    )
    total = int(
        await session.scalar(select(func.count()).select_from(AssetActivityLog).where(*conditions))
        or 0
    )

    rows = (
        await session.execute(
            select(AssetActivityLog, User.name)
            .outerjoin(User, User.id == AssetActivityLog.actor_user_id)
            .where(*conditions)
            .order_by(AssetActivityLog.created_at.desc(), AssetActivityLog.id.desc())
            .limit(limit)
            .offset(offset)
        )
    ).all()

    items = [
        AssetActivityLogResponse(
            id=log.id,
            asset_id=log.asset_id,
            actor_user_id=log.actor_user_id,
            actor_name=actor_name,
            action=log.action,
            description=log.description,
            old_values=log.old_values,
            new_values=log.new_values,
            created_at=log.created_at,
        )
        for log, actor_name in rows
    ]
    return items, total


__all__ = [
    "ASSET_ARCHIVED",
    "ASSET_CONDITION_STATUS_CHANGED",
    "ASSET_CREATED",
    "ASSET_PHOTO_ADDED",
    "ASSET_PHOTO_DELETED",
    "ASSET_UPDATED",
    "CONDITION_STATUS_FIELDS",
    "FINANCIAL_FIELDS",
    "FINANCIAL_UPDATED",
    "SNAPSHOT_FIELDS",
    "asset_snapshot",
    "list_activity_logs",
    "record_activity",
]
