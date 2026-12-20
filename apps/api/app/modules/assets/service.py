"""Asset registry CRUD scoped to the tenant, actor, and subscription plan.

Every mutation goes through this service so the HTTP layer stays thin and the
same rules apply to future importers/jobs:

- office scope for ``office_admin``/``inventory_manager``;
- entitlement guard (``max_assets`` + Soft Lock) before creating;
- central :class:`ConditionStatusValidator` for condition/status transitions;
- ``asset_code`` auto-generation and active-code uniqueness;
- soft archive (``archived_at``) instead of hard deletion;
- append-only ``asset_activity_logs`` entries for create/update/archive
  (financial parameter edits are logged as ``FINANCIAL_UPDATED``);
- ``depreciation_stopped_at`` kept in sync with ``retired``/``lost`` through
  :func:`app.modules.depreciation.lifecycle.sync_depreciation_stop`.
"""

from __future__ import annotations

import asyncio
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import OFFICE_SCOPED_ROLES, assert_office_access
from app.core.entitlements import EntitlementService
from app.core.errors import (
    AppError,
    ConflictError,
    ForbiddenError,
    NotFoundError,
    ValidationFailedError,
)
from app.core.scoping import get_company_office
from app.core.storage import S3Storage, StorageError
from app.db.models import (
    Asset,
    AssetCategory,
    AssetCondition,
    AssetOperationalStatus,
    AssetPhoto,
    Office,
    User,
)
from app.modules.assets.activity_log import (
    ASSET_ARCHIVED,
    ASSET_CONDITION_STATUS_CHANGED,
    ASSET_CREATED,
    ASSET_PHOTO_ADDED,
    ASSET_PHOTO_DELETED,
    ASSET_UPDATED,
    CONDITION_STATUS_FIELDS,
    FINANCIAL_FIELDS,
    FINANCIAL_UPDATED,
    SNAPSHOT_FIELDS,
    asset_snapshot,
    list_activity_logs,
    record_activity,
)
from app.modules.assets.condition_status import ConditionStatusValidator
from app.modules.assets.depreciation import compute_depreciation
from app.modules.assets.qr import build_qr_payload, parse_qr_payload
from app.modules.assets.schemas import (
    AssetActivityLogResponse,
    AssetCreateRequest,
    AssetDepreciationResponse,
    AssetDetailResponse,
    AssetPhotoResponse,
    AssetSummaryResponse,
    AssetUpdateRequest,
)
from app.modules.depreciation.calculator import today_utc
from app.modules.depreciation.lifecycle import sync_depreciation_stop

ZERO = Decimal("0.00")

PHOTO_MAX_BYTES = 5 * 1024 * 1024
PHOTO_MAX_PER_ASSET = 5


@dataclass(frozen=True, slots=True)
class ImageFormat:
    """A verified image format and the extension used for its object key."""

    content_type: str
    extension: str


JPEG = ImageFormat("image/jpeg", "jpg")
PNG = ImageFormat("image/png", "png")
WEBP = ImageFormat("image/webp", "webp")


def detect_image_format(data: bytes) -> ImageFormat | None:
    """Identify JPEG/PNG/WebP from magic bytes, never from client metadata.

    Only the file header is trusted: ``Content-Type`` and the filename extension
    are attacker-controlled and can claim an image while carrying an executable.
    """
    if data.startswith(b"\xff\xd8\xff"):
        return JPEG
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return PNG
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return WEBP
    return None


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


def _iso_date(value: date | None) -> str | None:
    return value.isoformat() if value is not None else None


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


def _photo_response(photo: AssetPhoto, url: str) -> AssetPhotoResponse:
    return AssetPhotoResponse(
        id=photo.id,
        asset_id=photo.asset_id,
        object_key=photo.object_key,
        url=url,
        content_type=photo.content_type,
        file_size_bytes=photo.file_size_bytes,
        sort_order=photo.sort_order,
        created_at=photo.created_at,
    )


def _storage_unavailable(exc: StorageError) -> AppError:
    return AppError(
        "Penyimpanan objek tidak tersedia. Coba lagi beberapa saat lagi.",
        status_code=502,
        code="STORAGE_UNAVAILABLE",
        details={"reason": str(exc)},
    )


async def _presign_photos(
    storage: S3Storage,
    photos: list[AssetPhoto],
) -> list[AssetPhotoResponse]:
    if not photos:
        return []
    try:
        urls = await asyncio.gather(
            *(storage.presigned_get_url(photo.object_key) for photo in photos)
        )
    except StorageError as exc:
        raise _storage_unavailable(exc) from exc
    return [_photo_response(photo, url) for photo, url in zip(photos, urls, strict=True)]


async def _photos_for_assets(
    session: AsyncSession,
    storage: S3Storage,
    *,
    company_id: UUID,
    asset_ids: list[UUID],
) -> dict[UUID, list[AssetPhotoResponse]]:
    """Load and presign every photo for the given assets in two round-trips."""
    if not asset_ids:
        return {}
    photos = list(
        await session.scalars(
            select(AssetPhoto)
            .where(
                AssetPhoto.company_id == company_id,
                AssetPhoto.asset_id.in_(asset_ids),
            )
            .order_by(
                AssetPhoto.asset_id,
                AssetPhoto.sort_order,
                AssetPhoto.created_at,
                AssetPhoto.id,
            )
        )
    )
    responses = await _presign_photos(storage, photos)
    grouped: dict[UUID, list[AssetPhotoResponse]] = {}
    for response in responses:
        grouped.setdefault(response.asset_id, []).append(response)
    return grouped


def _build_summary(
    record: AssetRecord,
    *,
    primary_photo_url: str | None = None,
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
        primary_photo_url=primary_photo_url,
        archived_at=asset.archived_at,
        created_at=asset.created_at,
        updated_at=asset.updated_at,
    )


def _build_detail(
    record: AssetRecord,
    *,
    photos: list[AssetPhotoResponse],
    depreciation: AssetDepreciationResponse | None = None,
) -> AssetDetailResponse:
    asset = record.asset
    snapshot = depreciation or compute_depreciation(asset)
    summary = _build_summary(
        record,
        primary_photo_url=photos[0].url if photos else None,
        depreciation=snapshot,
    )
    return AssetDetailResponse(
        **summary.model_dump(),
        description=asset.description,
        warranty_expiration=asset.warranty_expiration,
        depreciation=snapshot,
        photos=photos,
    )


async def _detail_for_asset(
    session: AsyncSession,
    storage: S3Storage,
    *,
    asset: Asset,
) -> AssetDetailResponse:
    record = await _record_for_asset(session, asset)
    grouped = await _photos_for_assets(
        session,
        storage,
        company_id=asset.company_id,
        asset_ids=[asset.id],
    )
    return _build_detail(record, photos=grouped.get(asset.id, []))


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
    storage: S3Storage,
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

    photos_by_asset = await _photos_for_assets(
        session,
        storage,
        company_id=company_id,
        asset_ids=[asset.id for asset, *_ in rows],
    )
    items = [
        _build_summary(
            AssetRecord(
                asset=asset,
                home_office_name=home_name,
                current_office_name=current_name,
                category_name=category_name,
            ),
            primary_photo_url=(
                photos[0].url if (photos := photos_by_asset.get(asset.id)) else None
            ),
        )
        for asset, home_name, current_name, category_name in rows
    ]
    return items, total


async def get_asset(
    session: AsyncSession,
    *,
    actor: User,
    asset_id: UUID,
    storage: S3Storage,
) -> AssetDetailResponse:
    asset = await _load_asset(session, actor=actor, asset_id=asset_id)
    return await _detail_for_asset(session, storage, asset=asset)


async def get_asset_by_qr(
    session: AsyncSession,
    *,
    actor: User,
    payload: str,
    storage: S3Storage,
) -> AssetDetailResponse:
    """Resolve a scanned QR payload to an active asset of the actor's company.

    Unknown, malformed, archived, and other-tenant payloads all raise the same
    ``404 ASSET_NOT_FOUND`` so the endpoint never reveals whether a token
    exists elsewhere. The lookup matches the stored ``qr_payload`` (unique
    index) and is filtered by ``company_id`` on top of ``TenantSession`` RLS.
    Office-scoped roles keep the same ``403`` boundary as ``GET /assets/{id}``.
    """
    company_id = _company_id(actor)
    not_found = NotFoundError("Aset tidak ditemukan di perusahaan Anda.", code="ASSET_NOT_FOUND")

    asset_id = parse_qr_payload(payload)
    if asset_id is None:
        raise not_found

    asset = await session.scalar(
        select(Asset).where(
            Asset.qr_payload == build_qr_payload(asset_id),
            Asset.company_id == company_id,
            Asset.archived_at.is_(None),
        )
    )
    if asset is None:
        raise not_found

    _assert_asset_access(asset, actor)
    return await _detail_for_asset(session, storage, asset=asset)


async def list_asset_activity_logs(
    session: AsyncSession,
    *,
    actor: User,
    asset_id: UUID,
    limit: int,
    offset: int,
) -> tuple[list[AssetActivityLogResponse], int]:
    """Return the newest-first history of one asset the actor may access."""
    asset = await _load_asset(session, actor=actor, asset_id=asset_id)
    return await list_activity_logs(
        session,
        company_id=asset.company_id,
        asset_id=asset.id,
        limit=limit,
        offset=offset,
    )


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
        qr_payload=build_qr_payload(asset_id),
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

    # An asset registered directly as retired/lost is frozen from day one.
    sync_depreciation_stop(asset, previous_status=None, on_date=today_utc())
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

    record_activity(
        session,
        asset=asset,
        actor=actor,
        action=ASSET_CREATED,
        description="Aset tetap didaftarkan.",
        new_values=asset_snapshot(asset),
    )
    await session.flush()

    record = AssetRecord(
        asset=asset,
        home_office_name=office.name,
        current_office_name=office.name,
        category_name=category.name,
    )
    return _build_detail(record, photos=[])


async def update_asset(
    session: AsyncSession,
    *,
    actor: User,
    asset_id: UUID,
    storage: S3Storage,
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
    old_values = asset_snapshot(asset)
    previous_status = asset.operational_status
    previous_stopped_at = asset.depreciation_stopped_at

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
    sync_depreciation_stop(asset, previous_status=previous_status, on_date=today_utc())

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

    new_values = asset_snapshot(asset)
    changed_fields = [
        field for field in SNAPSHOT_FIELDS if old_values.get(field) != new_values.get(field)
    ]
    status_fields = [field for field in changed_fields if field in CONDITION_STATUS_FIELDS]
    financial_fields = [field for field in changed_fields if field in FINANCIAL_FIELDS]
    attribute_fields = [
        field
        for field in changed_fields
        if field not in CONDITION_STATUS_FIELDS and field not in FINANCIAL_FIELDS
    ]

    # Each changed field is logged exactly once, under the event that owns it.
    events: list[tuple[str, str, dict, dict]] = []
    if attribute_fields:
        events.append(
            (
                ASSET_UPDATED,
                "Atribut aset diperbarui.",
                {field: old_values.get(field) for field in attribute_fields},
                {field: new_values.get(field) for field in attribute_fields},
            )
        )

    if financial_fields:
        events.append(
            (
                FINANCIAL_UPDATED,
                "Parameter finansial/penyusutan diperbarui; nilai buku dihitung ulang.",
                {field: old_values.get(field) for field in financial_fields},
                {field: new_values.get(field) for field in financial_fields},
            )
        )

    if status_fields:
        status_old = {field: old_values.get(field) for field in status_fields}
        status_new = {field: new_values.get(field) for field in status_fields}

        if asset.depreciation_stopped_at != previous_stopped_at:
            status_old["depreciation_stopped_at"] = _iso_date(previous_stopped_at)
            status_new["depreciation_stopped_at"] = _iso_date(asset.depreciation_stopped_at)

        events.append(
            (
                ASSET_CONDITION_STATUS_CHANGED,
                "Kondisi/status operasional aset diperbarui.",
                status_old,
                status_new,
            )
        )

    for action, description, event_old, event_new in events:
        record_activity(
            session,
            asset=asset,
            actor=actor,
            action=action,
            description=description,
            old_values=event_old,
            new_values=event_new,
        )

    if events:
        await session.flush()

    return await _detail_for_asset(session, storage, asset=asset)


async def archive_asset(
    session: AsyncSession,
    *,
    actor: User,
    asset_id: UUID,
    storage: S3Storage,
) -> AssetDetailResponse:
    asset = await _load_asset(session, actor=actor, asset_id=asset_id)

    if asset.archived_at is not None:
        return await _detail_for_asset(session, storage, asset=asset)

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

    record_activity(
        session,
        asset=asset,
        actor=actor,
        action=ASSET_ARCHIVED,
        description="Aset diarsipkan (soft delete).",
    )
    await session.flush()
    return await _detail_for_asset(session, storage, asset=asset)


async def add_asset_photo(
    session: AsyncSession,
    *,
    actor: User,
    asset_id: UUID,
    storage: S3Storage,
    data: bytes,
) -> AssetPhotoResponse:
    """Validate and store one JPEG/PNG/WebP photo for an asset."""
    asset = await _load_asset(session, actor=actor, asset_id=asset_id)
    if asset.archived_at is not None:
        raise ConflictError(
            "Foto tidak dapat diunggah ke aset yang sudah diarsipkan.",
            code="ASSET_ARCHIVED",
            details={"asset_id": str(asset.id)},
        )

    size = len(data)
    if size == 0:
        raise ValidationFailedError("File foto kosong.", code="ASSET_PHOTO_EMPTY")
    if size > PHOTO_MAX_BYTES:
        raise AppError(
            "Ukuran foto melebihi batas 5 MB.",
            status_code=413,
            code="ASSET_PHOTO_TOO_LARGE",
            details={"max_bytes": PHOTO_MAX_BYTES, "size_bytes": size},
        )

    image_format = detect_image_format(data)
    if image_format is None:
        raise ValidationFailedError(
            "Format foto harus JPEG, PNG, atau WebP.",
            code="ASSET_PHOTO_INVALID_TYPE",
            details={"allowed": [JPEG.content_type, PNG.content_type, WEBP.content_type]},
        )

    photo_id = uuid.uuid4()
    object_key = f"{asset.company_id}/assets/{asset.id}/{photo_id}.{image_format.extension}"
    try:
        await storage.upload(
            object_key,
            data,
            content_type=image_format.content_type,
        )
    except StorageError as exc:
        raise _storage_unavailable(exc) from exc

    # Serialise the "at most 5 photos" check on the parent asset row. The
    # object is already uploaded so this lock is held only for DB work; if the
    # limit is hit we compensate by deleting the orphaned object.
    await session.execute(select(Asset.id).where(Asset.id == asset.id).with_for_update())
    existing_orders = list(
        await session.scalars(
            select(AssetPhoto.sort_order).where(
                AssetPhoto.company_id == asset.company_id,
                AssetPhoto.asset_id == asset.id,
            )
        )
    )
    existing = len(existing_orders)
    if existing >= PHOTO_MAX_PER_ASSET:
        try:
            await storage.delete(object_key)
        except StorageError:
            pass
        raise ConflictError(
            "Aset sudah memiliki 5 foto. Hapus salah satu foto sebelum mengunggah yang baru.",
            code="ASSET_PHOTO_LIMIT_REACHED",
            details={
                "max_photos": PHOTO_MAX_PER_ASSET,
                "current_photos": existing,
            },
        )

    photo = AssetPhoto(
        id=photo_id,
        company_id=asset.company_id,
        asset_id=asset.id,
        object_key=object_key,
        content_type=image_format.content_type,
        file_size_bytes=size,
        sort_order=(max(existing_orders) + 1 if existing_orders else 0),
        uploaded_by_user_id=actor.id,
    )
    session.add(photo)
    try:
        await session.flush()
    except IntegrityError as exc:
        try:
            await storage.delete(object_key)
        except StorageError:
            pass
        raise ConflictError(
            "Foto aset gagal disimpan.",
            code="ASSET_PHOTO_CONFLICT",
        ) from exc
    await session.refresh(photo)

    record_activity(
        session,
        asset=asset,
        actor=actor,
        action=ASSET_PHOTO_ADDED,
        description="Foto aset diunggah.",
        new_values={
            "photo_id": str(photo.id),
            "object_key": photo.object_key,
            "content_type": photo.content_type,
            "file_size_bytes": photo.file_size_bytes,
            "sort_order": photo.sort_order,
        },
    )
    await session.flush()

    responses = await _presign_photos(storage, [photo])
    return responses[0]


async def delete_asset_photo(
    session: AsyncSession,
    *,
    actor: User,
    asset_id: UUID,
    photo_id: UUID,
    storage: S3Storage,
) -> None:
    """Delete one photo from object storage and the database."""
    asset = await _load_asset(session, actor=actor, asset_id=asset_id)
    if asset.archived_at is not None:
        raise ConflictError(
            "Foto aset yang sudah diarsipkan tidak dapat dihapus.",
            code="ASSET_ARCHIVED",
            details={"asset_id": str(asset.id)},
        )

    photo = await session.scalar(
        select(AssetPhoto).where(
            AssetPhoto.id == photo_id,
            AssetPhoto.asset_id == asset.id,
            AssetPhoto.company_id == asset.company_id,
        )
    )
    if photo is None:
        raise NotFoundError(
            "Foto aset tidak ditemukan.",
            code="ASSET_PHOTO_NOT_FOUND",
        )

    # Delete the object first so a failure cannot leave a DB row pointing at a
    # missing object.
    try:
        await storage.delete(photo.object_key)
    except StorageError as exc:
        raise _storage_unavailable(exc) from exc

    photo_values = {
        "photo_id": str(photo.id),
        "object_key": photo.object_key,
        "content_type": photo.content_type,
        "file_size_bytes": photo.file_size_bytes,
        "sort_order": photo.sort_order,
    }
    await session.delete(photo)
    record_activity(
        session,
        asset=asset,
        actor=actor,
        action=ASSET_PHOTO_DELETED,
        description="Foto aset dihapus.",
        old_values=photo_values,
    )
    await session.flush()


__all__ = [
    "AssetRecord",
    "PHOTO_MAX_BYTES",
    "PHOTO_MAX_PER_ASSET",
    "add_asset_photo",
    "archive_asset",
    "create_asset",
    "delete_asset_photo",
    "detect_image_format",
    "get_asset",
    "list_asset_activity_logs",
    "list_assets",
    "update_asset",
]
