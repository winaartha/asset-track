"""Asset registry CRUD scoped to the tenant, actor, and subscription plan.

Every mutation goes through this service so the HTTP layer stays thin and the
same rules apply to future importers/jobs:

- office scope for ``office_admin``/``inventory_manager``;
- entitlement guard (``max_assets`` + Soft Lock) before creating;
- central :class:`ConditionStatusValidator` for condition/status transitions;
- ``asset_code`` auto-generation and active-code uniqueness;
- soft archive (``archived_at``) instead of hard deletion;
- append-only ``asset_activity_logs`` entries for create/update/archive.
"""

from __future__ import annotations

import enum
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import OFFICE_SCOPED_ROLES, assert_office_access
from app.core.entitlements import EntitlementService
from app.core.errors import (
    ConflictError,
    ForbiddenError,
    NotFoundError,
    ValidationFailedError,
)
from app.core.scoping import get_company_office
from app.db.models import (
    Asset,
    AssetActivityLog,
    AssetCategory,
    AssetCondition,
    AssetOperationalStatus,
    Office,
    User,
)
from app.modules.assets.condition_status import ConditionStatusValidator
from app.modules.assets.depreciation import compute_depreciation
from app.modules.assets.schemas import (
    AssetCreateRequest,
    AssetDepreciationResponse,
    AssetDetailResponse,
    AssetSummaryResponse,
    AssetUpdateRequest,
)

ZERO = Decimal("0.00")

CONDITION_STATUS_FIELDS = frozenset({"condition", "operational_status"})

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


@dataclass(frozen=True, slots=True)
class AssetRecord:
    """An asset plus the display names needed by the response schemas."""

    asset: Asset
    home_office_name: str
    current_office_name: str
    category_name: str


def _company_id(actor: User) -> UUID:
    if actor.company_id is None:
        raise ForbiddenError(
            "Akun Anda tidak terikat pada perusahaan mana pun.",
            code="TENANT_CONTEXT_REQUIRED",
        )
    return actor.company_id


def _clean_optional_text(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


def _normalise_asset_code(value: str) -> str:
    return value.strip().upper()


async def _get_category(
    session: AsyncSession,
    *,
    company_id: UUID,
    category_id: UUID,
) -> AssetCategory:
    category = await session.scalar(
        select(AssetCategory).where(
            AssetCategory.id == category_id,
            AssetCategory.company_id == company_id,
            AssetCategory.is_active.is_(True),
        )
    )
    if category is None:
        raise NotFoundError("Kategori aset tidak ditemukan.", code="CATEGORY_NOT_FOUND")
    return category


async def _assert_code_available(
    session: AsyncSession,
    *,
    company_id: UUID,
    asset_code: str,
    exclude_asset_id: UUID | None = None,
) -> None:
    query = select(Asset.id).where(
        Asset.company_id == company_id,
        Asset.asset_code == asset_code,
        Asset.archived_at.is_(None),
    )
    if exclude_asset_id is not None:
        query = query.where(Asset.id != exclude_asset_id)
    existing = await session.scalar(query)
    if existing is not None:
        raise ConflictError(
            "Kode aset sudah digunakan oleh aset aktif lain di perusahaan ini.",
            code="ASSET_CODE_TAKEN",
            details={"asset_code": asset_code},
        )


async def _next_asset_code(
    session: AsyncSession,
    *,
    company_id: UUID,
    office_code: str,
) -> str:
    """Return the next ``AST-{OFFICE_CODE}-{4_DIGIT_SEQ}`` code.

    The highest existing sequence is scanned (active **and** archived rows) so a
    code is never recycled accidentally; the partial unique index remains the
    final guard for concurrent requests.
    """
    prefix = f"AST-{office_code.upper()}-"
    codes = await session.scalars(
        select(Asset.asset_code).where(
            Asset.company_id == company_id,
            Asset.asset_code.startswith(prefix, autoescape=True),
        )
    )
    highest = 0
    for code in codes:
        suffix = code[len(prefix) :]
        if suffix.isdigit():
            highest = max(highest, int(suffix))
    return f"{prefix}{highest + 1:04d}"


def _validate_financials(
    *,
    is_depreciable: bool,
    purchase_date: date | None,
    purchase_price: Decimal | None,
    residual_value: Decimal | None,
    useful_life_months: int | None,
) -> None:
    residual = residual_value if residual_value is not None else ZERO
    if purchase_price is not None and residual > purchase_price:
        raise ValidationFailedError(
            "Nilai residu tidak boleh melebihi harga perolehan.",
            code="ASSET_RESIDUAL_EXCEEDS_PURCHASE",
            details={
                "purchase_price": str(purchase_price),
                "residual_value": str(residual),
            },
        )

    if not is_depreciable:
        return

    missing: list[str] = []
    if purchase_date is None:
        missing.append("purchase_date")
    if purchase_price is None:
        missing.append("purchase_price")
    if useful_life_months is None:
        missing.append("useful_life_months")
    if missing:
        raise ValidationFailedError(
            "Aset yang disusutkan wajib memiliki tanggal perolehan, harga "
            "perolehan, dan umur ekonomis.",
            code="ASSET_DEPRECIATION_FIELDS_REQUIRED",
            details={"fields": missing},
        )


def _json_value(value: Any) -> Any:
    if isinstance(value, UUID):
        return str(value)
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, enum.Enum):
        return value.value
    return value


def _snapshot(asset: Asset) -> dict[str, Any]:
    return {field: _json_value(getattr(asset, field)) for field in SNAPSHOT_FIELDS}


def _log_activity(
    session: AsyncSession,
    *,
    asset: Asset,
    actor: User,
    action: str,
    description: str | None = None,
    old_values: dict[str, Any] | None = None,
    new_values: dict[str, Any] | None = None,
) -> None:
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


def _assert_asset_access(asset: Asset, actor: User) -> None:
    if actor.role not in OFFICE_SCOPED_ROLES:
        return
    office_id = actor.office_id
    if office_id is None or office_id not in {
        asset.home_office_id,
        asset.current_office_id,
    }:
        raise ForbiddenError(
            "Anda hanya dapat mengakses aset pada kantor Anda.",
            code="OFFICE_ACCESS_DENIED",
            details={"office_id": str(office_id) if office_id else None},
        )


async def _load_asset(session: AsyncSession, *, actor: User, asset_id: UUID) -> Asset:
    company_id = _company_id(actor)
    asset = await session.get(Asset, asset_id)
    if asset is None or asset.company_id != company_id:
        raise NotFoundError("Aset tidak ditemukan.", code="ASSET_NOT_FOUND")
    _assert_asset_access(asset, actor)
    return asset


async def _record_for_asset(session: AsyncSession, asset: Asset) -> AssetRecord:
    home = await session.get(Office, asset.home_office_id)
    current = await session.get(Office, asset.current_office_id)
    category = await session.get(AssetCategory, asset.category_id)
    return AssetRecord(
        asset=asset,
        home_office_name=home.name if home is not None else "",
        current_office_name=current.name if current is not None else "",
        category_name=category.name if category is not None else "",
    )


def _build_summary(
    record: AssetRecord,
    *,
    depreciation: AssetDepreciationResponse | None = None,
) -> AssetSummaryResponse:
    asset = record.asset
    snapshot = depreciation or compute_depreciation(asset)
    return AssetSummaryResponse(
        id=asset.id,
        company_id=asset.company_id,
        home_office_id=asset.home_office_id,
        home_office_name=record.home_office_name,
        current_office_id=asset.current_office_id,
        current_office_name=record.current_office_name,
        category_id=asset.category_id,
        category_name=record.category_name,
        asset_code=asset.asset_code,
        qr_payload=asset.qr_payload,
        asset_name=asset.asset_name,
        brand=asset.brand,
        model=asset.model,
        serial_number=asset.serial_number,
        condition=asset.condition,
        operational_status=asset.operational_status,
        is_depreciable=asset.is_depreciable,
        purchase_price=asset.purchase_price,
        current_book_value=snapshot.current_book_value,
        # Photo URLs are owned by the photo upload task (2.3).
        primary_photo_url=None,
        archived_at=asset.archived_at,
        created_at=asset.created_at,
        updated_at=asset.updated_at,
    )


def _build_detail(
    record: AssetRecord,
    *,
    depreciation: AssetDepreciationResponse | None = None,
) -> AssetDetailResponse:
    asset = record.asset
    snapshot = depreciation or compute_depreciation(asset)
    summary = _build_summary(record, depreciation=snapshot)
    return AssetDetailResponse(
        **summary.model_dump(),
        description=asset.description,
        warranty_expiration=asset.warranty_expiration,
        depreciation=snapshot,
        photos=[],
    )


async def _assert_office_filter(
    session: AsyncSession,
    *,
    actor: User,
    company_id: UUID,
    office_id: UUID,
) -> None:
    await get_company_office(session, company_id=company_id, office_id=office_id)
    assert_office_access(office_id, actor)


async def list_assets(
    session: AsyncSession,
    *,
    actor: User,
    limit: int,
    offset: int,
    search: str | None = None,
    home_office_id: UUID | None = None,
    current_office_id: UUID | None = None,
    category_id: UUID | None = None,
    condition: AssetCondition | None = None,
    operational_status: AssetOperationalStatus | None = None,
    include_archived: bool = False,
) -> tuple[list[AssetSummaryResponse], int]:
    """Return one page of assets plus the unpaged total."""
    company_id = _company_id(actor)
    conditions = [Asset.company_id == company_id]

    if not include_archived:
        conditions.append(Asset.archived_at.is_(None))

    if actor.role in OFFICE_SCOPED_ROLES:
        office_id = actor.office_id
        if office_id is None:
            raise ForbiddenError(
                "Akun Anda tidak terikat pada kantor mana pun.",
                code="OFFICE_ACCESS_DENIED",
            )
        conditions.append(
            or_(
                Asset.home_office_id == office_id,
                Asset.current_office_id == office_id,
            )
        )

    if home_office_id is not None:
        await _assert_office_filter(
            session,
            actor=actor,
            company_id=company_id,
            office_id=home_office_id,
        )
        conditions.append(Asset.home_office_id == home_office_id)

    if current_office_id is not None:
        await _assert_office_filter(
            session,
            actor=actor,
            company_id=company_id,
            office_id=current_office_id,
        )
        conditions.append(Asset.current_office_id == current_office_id)

    if category_id is not None:
        conditions.append(Asset.category_id == category_id)
    if condition is not None:
        conditions.append(Asset.condition == condition)
    if operational_status is not None:
        conditions.append(Asset.operational_status == operational_status)

    if search is not None and search.strip():
        pattern = f"%{search.strip()}%"
        conditions.append(
            or_(
                Asset.asset_code.ilike(pattern),
                Asset.asset_name.ilike(pattern),
                Asset.serial_number.ilike(pattern),
                Asset.brand.ilike(pattern),
                Asset.model.ilike(pattern),
            )
        )

    total = int(
        await session.scalar(select(func.count()).select_from(Asset).where(*conditions)) or 0
    )

    home_office = Office.__table__.alias("home_office")
    current_office = Office.__table__.alias("current_office")
    rows = (
        await session.execute(
            select(
                Asset,
                home_office.c.name,
                current_office.c.name,
                AssetCategory.name,
            )
            .join(home_office, home_office.c.id == Asset.home_office_id)
            .join(current_office, current_office.c.id == Asset.current_office_id)
            .join(AssetCategory, AssetCategory.id == Asset.category_id)
            .where(*conditions)
            .order_by(Asset.created_at.desc(), Asset.id)
            .limit(limit)
            .offset(offset)
        )
    ).all()

    items = [
        _build_summary(
            AssetRecord(
                asset=asset,
                home_office_name=home_name,
                current_office_name=current_name,
                category_name=category_name,
            )
        )
        for asset, home_name, current_name, category_name in rows
    ]
    return items, total


async def get_asset(
    session: AsyncSession,
    *,
    actor: User,
    asset_id: UUID,
) -> AssetDetailResponse:
    asset = await _load_asset(session, actor=actor, asset_id=asset_id)
    return _build_detail(await _record_for_asset(session, asset))


async def create_asset(
    session: AsyncSession,
    *,
    actor: User,
    payload: AssetCreateRequest,
) -> AssetDetailResponse:
    company_id = _company_id(actor)

    office = await get_company_office(
        session,
        company_id=company_id,
        office_id=payload.home_office_id,
    )
    if not office.is_active:
        raise ValidationFailedError(
            "Kantor asal tidak aktif.",
            code="OFFICE_INACTIVE",
            details={"home_office_id": str(office.id)},
        )
    assert_office_access(office.id, actor)

    category = await _get_category(
        session,
        company_id=company_id,
        category_id=payload.category_id,
    )

    decision = ConditionStatusValidator(actor.role).validate_create(
        condition=payload.condition,
        operational_status=payload.operational_status,
    )
    _validate_financials(
        is_depreciable=payload.is_depreciable,
        purchase_date=payload.purchase_date,
        purchase_price=payload.purchase_price,
        residual_value=payload.residual_value,
        useful_life_months=payload.useful_life_months,
    )

    if payload.asset_code is not None and payload.asset_code.strip():
        asset_code = _normalise_asset_code(payload.asset_code)
        await _assert_code_available(
            session,
            company_id=company_id,
            asset_code=asset_code,
        )
    else:
        asset_code = await _next_asset_code(
            session,
            company_id=company_id,
            office_code=office.code,
        )

    await EntitlementService(session).ensure_can_create(company_id, "assets")

    asset_id = uuid.uuid4()
    asset = Asset(
        id=asset_id,
        company_id=company_id,
        home_office_id=office.id,
        current_office_id=office.id,
        category_id=category.id,
        asset_code=asset_code,
        qr_payload=f"assettrack://assets/{asset_id}",
        asset_name=payload.asset_name.strip(),
        brand=_clean_optional_text(payload.brand),
        model=_clean_optional_text(payload.model),
        serial_number=_clean_optional_text(payload.serial_number),
        condition=decision.condition,
        operational_status=decision.operational_status,
        is_depreciable=payload.is_depreciable,
        depreciation_method="straight_line",
        purchase_date=payload.purchase_date,
        purchase_price=payload.purchase_price,
        residual_value=payload.residual_value,
        useful_life_months=payload.useful_life_months,
        depreciation_start_date=(payload.depreciation_start_date or payload.purchase_date),
        warranty_expiration=payload.warranty_expiration,
        description=_clean_optional_text(payload.description),
        created_by_user_id=actor.id,
    )
    session.add(asset)
    try:
        await session.flush()
    except IntegrityError as exc:
        raise ConflictError(
            "Kode aset sudah digunakan oleh aset aktif lain di perusahaan ini.",
            code="ASSET_CODE_TAKEN",
            details={"asset_code": asset_code},
        ) from exc
    await session.refresh(asset)

    _log_activity(
        session,
        asset=asset,
        actor=actor,
        action="ASSET_CREATED",
        description="Aset tetap didaftarkan.",
        new_values=_snapshot(asset),
    )
    await session.flush()

    record = AssetRecord(
        asset=asset,
        home_office_name=office.name,
        current_office_name=office.name,
        category_name=category.name,
    )
    return _build_detail(record)


async def update_asset(
    session: AsyncSession,
    *,
    actor: User,
    asset_id: UUID,
    payload: AssetUpdateRequest,
) -> AssetDetailResponse:
    company_id = _company_id(actor)
    asset = await _load_asset(session, actor=actor, asset_id=asset_id)
    if asset.archived_at is not None:
        raise ConflictError(
            "Aset yang sudah diarsipkan tidak dapat diubah.",
            code="ASSET_ARCHIVED",
            details={"asset_id": str(asset.id)},
        )

    provided = payload.model_fields_set
    old_values = _snapshot(asset)

    if "category_id" in provided:
        if payload.category_id is None:
            raise ValidationFailedError(
                "Kategori aset wajib diisi.",
                code="ASSET_CATEGORY_REQUIRED",
            )
        category = await _get_category(
            session,
            company_id=company_id,
            category_id=payload.category_id,
        )
        asset.category_id = category.id

    if "asset_code" in provided:
        if payload.asset_code is None or not payload.asset_code.strip():
            raise ValidationFailedError(
                "Kode aset tidak boleh kosong.",
                code="ASSET_CODE_REQUIRED",
            )
        asset_code = _normalise_asset_code(payload.asset_code)
        if asset_code != asset.asset_code:
            await _assert_code_available(
                session,
                company_id=company_id,
                asset_code=asset_code,
                exclude_asset_id=asset.id,
            )
            asset.asset_code = asset_code

    if "asset_name" in provided:
        name = (payload.asset_name or "").strip()
        if not name:
            raise ValidationFailedError(
                "Nama aset tidak boleh kosong.",
                code="ASSET_NAME_REQUIRED",
            )
        asset.asset_name = name

    for field in ("brand", "model", "serial_number", "description"):
        if field in provided:
            setattr(asset, field, _clean_optional_text(getattr(payload, field)))

    for field in ("purchase_date", "depreciation_start_date", "warranty_expiration"):
        if field in provided:
            setattr(asset, field, getattr(payload, field))

    if "is_depreciable" in provided and payload.is_depreciable is not None:
        asset.is_depreciable = payload.is_depreciable
    if "purchase_price" in provided:
        asset.purchase_price = payload.purchase_price
    if "residual_value" in provided:
        asset.residual_value = (
            payload.residual_value if payload.residual_value is not None else ZERO
        )
    if "useful_life_months" in provided:
        asset.useful_life_months = payload.useful_life_months

    decision = ConditionStatusValidator(actor.role).resolve(
        current_condition=asset.condition,
        current_status=asset.operational_status,
        requested_condition=(payload.condition if "condition" in provided else None),
        requested_status=(payload.operational_status if "operational_status" in provided else None),
    )
    asset.condition = decision.condition
    asset.operational_status = decision.operational_status

    _validate_financials(
        is_depreciable=asset.is_depreciable,
        purchase_date=asset.purchase_date,
        purchase_price=asset.purchase_price,
        residual_value=asset.residual_value,
        useful_life_months=asset.useful_life_months,
    )

    asset.updated_at = datetime.now(UTC)
    try:
        await session.flush()
    except IntegrityError as exc:
        raise ConflictError(
            "Kode aset sudah digunakan oleh aset aktif lain di perusahaan ini.",
            code="ASSET_CODE_TAKEN",
            details={"asset_code": asset.asset_code},
        ) from exc
    await session.refresh(asset)

    new_values = _snapshot(asset)
    attribute_changes = {
        field: {"old": old_values.get(field), "new": new_values.get(field)}
        for field in SNAPSHOT_FIELDS
        if field not in CONDITION_STATUS_FIELDS and old_values.get(field) != new_values.get(field)
    }
    status_changes = {
        field: {"old": old_values.get(field), "new": new_values.get(field)}
        for field in CONDITION_STATUS_FIELDS
        if old_values.get(field) != new_values.get(field)
    }

    if attribute_changes:
        _log_activity(
            session,
            asset=asset,
            actor=actor,
            action="ASSET_UPDATED",
            description="Atribut aset diperbarui.",
            old_values={field: change["old"] for field, change in attribute_changes.items()},
            new_values={field: change["new"] for field, change in attribute_changes.items()},
        )
    if status_changes:
        _log_activity(
            session,
            asset=asset,
            actor=actor,
            action="ASSET_CONDITION_STATUS_CHANGED",
            description="Kondisi/status operasional aset diperbarui.",
            old_values={field: change["old"] for field, change in status_changes.items()},
            new_values={field: change["new"] for field, change in status_changes.items()},
        )
    if attribute_changes or status_changes:
        await session.flush()

    return _build_detail(await _record_for_asset(session, asset))


async def archive_asset(
    session: AsyncSession,
    *,
    actor: User,
    asset_id: UUID,
) -> AssetDetailResponse:
    asset = await _load_asset(session, actor=actor, asset_id=asset_id)

    if asset.archived_at is not None:
        return _build_detail(await _record_for_asset(session, asset))

    if asset.operational_status is AssetOperationalStatus.BORROWED:
        raise ConflictError(
            "Aset yang sedang dipinjam tidak dapat diarsipkan. Selesaikan alur "
            "pengembalian peminjaman terlebih dahulu.",
            code="ASSET_BORROWED_CANNOT_ARCHIVE",
            details={
                "asset_id": str(asset.id),
                "operational_status": asset.operational_status.value,
            },
        )

    asset.archived_at = datetime.now(UTC)
    asset.updated_at = datetime.now(UTC)
    await session.flush()
    await session.refresh(asset)

    _log_activity(
        session,
        asset=asset,
        actor=actor,
        action="ASSET_ARCHIVED",
        description="Aset diarsipkan (soft delete).",
    )
    await session.flush()
    return _build_detail(await _record_for_asset(session, asset))


__all__ = [
    "AssetRecord",
    "archive_asset",
    "create_asset",
    "get_asset",
    "list_assets",
    "update_asset",
]
