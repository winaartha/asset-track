"""Inter-office multi-asset borrowing service (module 08)."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.background import BackgroundTasks

from app.core.dependencies import OFFICE_SCOPED_ROLES, assert_office_access
from app.core.email import EmailAdapter
from app.core.errors import (
    ConflictError,
    ForbiddenError,
    NotFoundError,
    ValidationFailedError,
)
from app.core.scoping import get_company_office
from app.db.models import (
    Asset,
    AssetCondition,
    AssetOperationalStatus,
    BorrowingExtension,
    BorrowingItem,
    BorrowingItemStatus,
    BorrowingRequest,
    BorrowingRequestStatus,
    Office,
    User,
)
from app.modules.assets.activity_log import record_activity
from app.modules.borrowings.entitlements import ensure_can_create_borrowing
from app.modules.borrowings.notifications import notify_users, office_admins
from app.modules.borrowings.schemas import (
    BorrowingCreateRequest,
    BorrowingDetailResponse,
    BorrowingDirection,
    BorrowingExtensionResponse,
    BorrowingItemResponse,
    BorrowingSummaryResponse,
)

#: Item statuses that reserve/allocate an asset (matches partial unique index).
ACTIVE_ITEM_STATUSES: tuple[BorrowingItemStatus, ...] = (
    BorrowingItemStatus.APPROVED,
    BorrowingItemStatus.READY_FOR_HANDOVER,
    BorrowingItemStatus.BORROWED,
    BorrowingItemStatus.RETURN_REQUESTED,
)

TERMINAL_ITEM_STATUSES: frozenset[BorrowingItemStatus] = frozenset(
    {
        BorrowingItemStatus.RETURNED_GOOD,
        BorrowingItemStatus.RETURNED_DAMAGED,
        BorrowingItemStatus.LOST,
        BorrowingItemStatus.REJECTED,
        BorrowingItemStatus.CANCELLED,
        BorrowingItemStatus.EXPIRED,
    }
)

PENDING_WAIT_DAYS = 7


def _company_id(actor: User) -> UUID:
    if actor.company_id is None:
        raise ForbiddenError(
            "Endpoint ini memerlukan konteks perusahaan.",
            code="TENANT_CONTEXT_REQUIRED",
        )
    return actor.company_id


def _assert_borrowing_read_access(request: BorrowingRequest, actor: User) -> None:
    if actor.role not in OFFICE_SCOPED_ROLES:
        return
    if actor.office_id is None or actor.office_id not in {
        request.source_office_id,
        request.target_office_id,
    }:
        raise ForbiddenError(
            "Anda hanya dapat mengakses peminjaman yang melibatkan kantor Anda.",
            code="OFFICE_ACCESS_DENIED",
            details={"office_id": str(actor.office_id) if actor.office_id else None},
        )


async def _load_borrowing(
    session: AsyncSession,
    *,
    company_id: UUID,
    borrowing_id: UUID,
    for_update: bool = False,
) -> BorrowingRequest:
    stmt = select(BorrowingRequest).where(
        BorrowingRequest.id == borrowing_id,
        BorrowingRequest.company_id == company_id,
    )
    if for_update:
        stmt = stmt.with_for_update()
    request = await session.scalar(stmt)
    if request is None:
        raise NotFoundError(
            "Permintaan peminjaman tidak ditemukan.",
            code="BORROWING_NOT_FOUND",
        )
    return request


async def _next_request_code(session: AsyncSession, *, company_id: UUID, now: datetime) -> str:
    prefix = f"BRW-{now.strftime('%Y%m')}"
    count = int(
        await session.scalar(
            select(func.count())
            .select_from(BorrowingRequest)
            .where(
                BorrowingRequest.company_id == company_id,
                BorrowingRequest.request_code.like(f"{prefix}-%"),
            )
        )
        or 0
    )
    for seq in range(count + 1, count + 20):
        candidate = f"{prefix}-{seq:04d}"
        exists = await session.scalar(
            select(BorrowingRequest.id).where(
                BorrowingRequest.company_id == company_id,
                BorrowingRequest.request_code == candidate,
            )
        )
        if exists is None:
            return candidate
    return f"{prefix}-{uuid.uuid4().hex[:6].upper()}"


async def _load_office_names(session: AsyncSession, office_ids: set[UUID]) -> dict[UUID, str]:
    if not office_ids:
        return {}
    rows = (
        await session.execute(select(Office.id, Office.name).where(Office.id.in_(office_ids)))
    ).all()
    return {office_id: name for office_id, name in rows}


async def _load_user_names(session: AsyncSession, user_ids: set[UUID]) -> dict[UUID, str]:
    if not user_ids:
        return {}
    rows = (await session.execute(select(User.id, User.name).where(User.id.in_(user_ids)))).all()
    return {user_id: name for user_id, name in rows}


def _count_items(items: list[BorrowingItem]) -> tuple[int, int]:
    total = len(items)
    active = sum(1 for item in items if item.status in ACTIVE_ITEM_STATUSES)
    return total, active


async def build_detail(
    session: AsyncSession,
    request: BorrowingRequest,
) -> BorrowingDetailResponse:
    """Assemble ``BorrowingDetailResponse`` from an already-loaded header."""
    item_rows = (
        await session.execute(
            select(BorrowingItem, Asset)
            .join(Asset, Asset.id == BorrowingItem.asset_id)
            .where(
                BorrowingItem.company_id == request.company_id,
                BorrowingItem.borrowing_request_id == request.id,
            )
            .order_by(BorrowingItem.created_at.asc(), BorrowingItem.id.asc())
        )
    ).all()

    extensions = list(
        (
            await session.scalars(
                select(BorrowingExtension)
                .where(
                    BorrowingExtension.company_id == request.company_id,
                    BorrowingExtension.borrowing_request_id == request.id,
                )
                .order_by(BorrowingExtension.created_at.asc(), BorrowingExtension.id.asc())
            )
        ).all()
    )

    office_names = await _load_office_names(
        session, {request.source_office_id, request.target_office_id}
    )
    user_ids: set[UUID] = set()
    for uid in (
        request.requested_by_user_id,
        request.approved_by_user_id,
        request.received_by_user_id,
    ):
        if uid is not None:
            user_ids.add(uid)
    for ext in extensions:
        if ext.requested_by_user_id is not None:
            user_ids.add(ext.requested_by_user_id)
        if ext.reviewed_by_user_id is not None:
            user_ids.add(ext.reviewed_by_user_id)
    user_names = await _load_user_names(session, user_ids)

    items = [item for item, _asset in item_rows]
    item_count, active_item_count = _count_items(items)

    return BorrowingDetailResponse(
        id=request.id,
        company_id=request.company_id,
        request_code=request.request_code,
        source_office_id=request.source_office_id,
        source_office_name=office_names.get(request.source_office_id, ""),
        target_office_id=request.target_office_id,
        target_office_name=office_names.get(request.target_office_id, ""),
        requested_by_user_id=request.requested_by_user_id,
        requested_by_name=(
            user_names.get(request.requested_by_user_id) if request.requested_by_user_id else None
        ),
        status=request.status,
        requested_start_date=request.requested_start_date,
        expected_return_date=request.expected_return_date,
        item_count=item_count,
        active_item_count=active_item_count,
        created_at=request.created_at,
        updated_at=request.updated_at,
        reason=request.reason,
        handover_notes=request.handover_notes,
        rejection_reason=request.rejection_reason,
        approved_by_user_id=request.approved_by_user_id,
        approved_by_name=(
            user_names.get(request.approved_by_user_id) if request.approved_by_user_id else None
        ),
        approved_at=request.approved_at,
        ready_at=request.ready_at,
        received_by_user_id=request.received_by_user_id,
        received_by_name=(
            user_names.get(request.received_by_user_id) if request.received_by_user_id else None
        ),
        received_at=request.received_at,
        completed_at=request.completed_at,
        expires_at=request.expires_at,
        items=[
            BorrowingItemResponse(
                id=item.id,
                asset_id=item.asset_id,
                asset_code=asset.asset_code,
                asset_name=asset.asset_name,
                asset_condition=asset.condition,
                asset_operational_status=asset.operational_status,
                status=item.status,
                return_requested_at=item.return_requested_at,
                returned_at=item.returned_at,
                return_condition=item.return_condition,
                return_notes=item.return_notes,
                rejection_reason=item.rejection_reason,
            )
            for item, asset in item_rows
        ],
        extensions=[
            BorrowingExtensionResponse(
                id=ext.id,
                borrowing_request_id=ext.borrowing_request_id,
                requested_by_user_id=ext.requested_by_user_id,
                requested_by_name=(
                    user_names.get(ext.requested_by_user_id) if ext.requested_by_user_id else None
                ),
                reviewed_by_user_id=ext.reviewed_by_user_id,
                reviewed_by_name=(
                    user_names.get(ext.reviewed_by_user_id) if ext.reviewed_by_user_id else None
                ),
                previous_expected_return_date=ext.previous_expected_return_date,
                requested_expected_return_date=ext.requested_expected_return_date,
                reason=ext.reason,
                status=ext.status,
                review_notes=ext.review_notes,
                reviewed_at=ext.reviewed_at,
                created_at=ext.created_at,
            )
            for ext in extensions
        ],
    )


async def create_borrowing(
    session: AsyncSession,
    *,
    actor: User,
    payload: BorrowingCreateRequest,
    email: EmailAdapter | None = None,
    background_tasks: BackgroundTasks | None = None,
) -> BorrowingDetailResponse:
    """Create a multi-asset ``pending_approval`` borrowing request (task 2.2)."""
    company_id = _company_id(actor)
    await ensure_can_create_borrowing(session, company_id)

    if payload.source_office_id == payload.target_office_id:
        raise ValidationFailedError(
            "Kantor asal dan kantor peminjam tidak boleh sama.",
            code="SAME_OFFICE_BORROWING",
        )
    if payload.expected_return_date < payload.requested_start_date:
        raise ValidationFailedError(
            "Tanggal kembali tidak boleh lebih awal dari tanggal mulai pinjam.",
            code="INVALID_BORROWING_DATES",
        )
    reason = payload.reason.strip()
    if not reason:
        raise ValidationFailedError(
            "Alasan peminjaman wajib diisi.",
            code="INVALID_BORROWING_REASON",
        )

    # Office-scoped roles can only borrow on behalf of their own office.
    assert_office_access(payload.target_office_id, actor)

    source_office = await get_company_office(
        session, company_id=company_id, office_id=payload.source_office_id
    )
    target_office = await get_company_office(
        session, company_id=company_id, office_id=payload.target_office_id
    )
    if not source_office.is_active or not target_office.is_active:
        raise ValidationFailedError(
            "Kantor asal dan kantor peminjam harus berstatus aktif.",
            code="OFFICE_INACTIVE",
        )

    unique_asset_ids = list(dict.fromkeys(payload.asset_ids))
    if len(unique_asset_ids) != len(payload.asset_ids):
        raise ValidationFailedError(
            "Daftar aset tidak boleh mengandung duplikat.",
            code="DUPLICATE_ASSET_IDS",
        )

    assets = list(
        (
            await session.scalars(
                select(Asset).where(
                    Asset.company_id == company_id,
                    Asset.id.in_(unique_asset_ids),
                )
            )
        ).all()
    )
    assets_by_id = {asset.id: asset for asset in assets}
    missing = [str(aid) for aid in unique_asset_ids if aid not in assets_by_id]
    if missing:
        raise NotFoundError(
            "Satu atau lebih aset tidak ditemukan.",
            code="ASSET_NOT_FOUND",
            details={"asset_ids": missing},
        )

    ordered_assets = [assets_by_id[aid] for aid in unique_asset_ids]
    for asset in ordered_assets:
        if asset.archived_at is not None:
            raise ValidationFailedError(
                f"Aset {asset.asset_code} sudah diarsipkan dan tidak dapat dipinjam.",
                code="ASSET_ARCHIVED",
                details={"asset_id": str(asset.id)},
            )
        if asset.home_office_id != source_office.id or asset.current_office_id != source_office.id:
            raise ValidationFailedError(
                f"Aset {asset.asset_code} tidak berada di kantor asal yang dipilih.",
                code="ASSET_OFFICE_MISMATCH",
                details={"asset_id": str(asset.id)},
            )
        if (
            asset.operational_status != AssetOperationalStatus.AVAILABLE
            or asset.condition != AssetCondition.GOOD
        ):
            raise ConflictError(
                f"Aset {asset.asset_code} tidak tersedia atau kondisinya tidak baik.",
                code="ASSET_NOT_BORROWABLE",
                details={
                    "asset_id": str(asset.id),
                    "condition": asset.condition.value,
                    "operational_status": asset.operational_status.value,
                },
            )

    allocated_ids = list(
        (
            await session.scalars(
                select(BorrowingItem.asset_id).where(
                    BorrowingItem.company_id == company_id,
                    BorrowingItem.asset_id.in_(unique_asset_ids),
                    BorrowingItem.status.in_(ACTIVE_ITEM_STATUSES),
                )
            )
        ).all()
    )
    if allocated_ids:
        raise ConflictError(
            "Satu atau lebih aset sedang teralokasi pada peminjaman aktif lain.",
            code="ASSET_ALREADY_ALLOCATED",
            details={"asset_ids": [str(aid) for aid in allocated_ids]},
        )

    now = datetime.now(UTC)
    request_code = await _next_request_code(session, company_id=company_id, now=now)
    wait_deadline = now.date() + timedelta(days=PENDING_WAIT_DAYS)
    expires_at = min(payload.requested_start_date, wait_deadline)

    request = BorrowingRequest(
        id=uuid.uuid4(),
        company_id=company_id,
        request_code=request_code,
        source_office_id=source_office.id,
        target_office_id=target_office.id,
        requested_by_user_id=actor.id,
        status=BorrowingRequestStatus.PENDING_APPROVAL,
        requested_start_date=payload.requested_start_date,
        expected_return_date=payload.expected_return_date,
        reason=reason,
        expires_at=expires_at,
        created_at=now,
        updated_at=now,
    )
    session.add(request)
    await session.flush()

    for asset in ordered_assets:
        session.add(
            BorrowingItem(
                id=uuid.uuid4(),
                company_id=company_id,
                borrowing_request_id=request.id,
                asset_id=asset.id,
                status=BorrowingItemStatus.PENDING,
                created_at=now,
                updated_at=now,
            )
        )
        record_activity(
            session,
            asset=asset,
            actor=actor,
            action="BORROWING_REQUESTED",
            description=(
                f"Pengajuan peminjaman {request.request_code} dari {source_office.name} "
                f"ke {target_office.name}."
            ),
            new_values={
                "borrowing_request_id": str(request.id),
                "request_code": request.request_code,
                "target_office_id": str(target_office.id),
            },
        )
    await session.flush()

    recipients = await office_admins(session, company_id=company_id, office_id=source_office.id)
    await notify_users(
        session,
        company_id=company_id,
        users=recipients,
        event_type="borrowing_request",
        title=f"Pengajuan peminjaman baru ({request.request_code})",
        body=(
            f"{target_office.name} mengajukan peminjaman {len(ordered_assets)} aset "
            f"dari {source_office.name}."
        ),
        reference_id=request.id,
        email=email,
        background_tasks=background_tasks,
    )
    await session.flush()
    return await build_detail(session, request)


async def list_borrowings(
    session: AsyncSession,
    *,
    actor: User,
    limit: int,
    offset: int,
    direction: BorrowingDirection = "all",
    status_filter: BorrowingRequestStatus | None = None,
    office_id: UUID | None = None,
    q: str | None = None,
) -> tuple[list[BorrowingSummaryResponse], int]:
    """List borrowing requests scoped to the actor's role and office."""
    company_id = _company_id(actor)
    conditions = [BorrowingRequest.company_id == company_id]

    if actor.role in OFFICE_SCOPED_ROLES:
        if office_id is not None:
            assert_office_access(office_id, actor)
        scoped_office = actor.office_id
        if scoped_office is None:
            return [], 0
        if direction == "incoming":
            conditions.append(BorrowingRequest.source_office_id == scoped_office)
        elif direction == "outgoing":
            conditions.append(BorrowingRequest.target_office_id == scoped_office)
        else:
            conditions.append(
                or_(
                    BorrowingRequest.source_office_id == scoped_office,
                    BorrowingRequest.target_office_id == scoped_office,
                )
            )
    elif office_id is not None:
        if direction == "incoming":
            conditions.append(BorrowingRequest.source_office_id == office_id)
        elif direction == "outgoing":
            conditions.append(BorrowingRequest.target_office_id == office_id)
        else:
            conditions.append(
                or_(
                    BorrowingRequest.source_office_id == office_id,
                    BorrowingRequest.target_office_id == office_id,
                )
            )

    if status_filter is not None:
        conditions.append(BorrowingRequest.status == status_filter)
    if q is not None and q.strip():
        pattern = f"%{q.strip()}%"
        conditions.append(
            or_(
                BorrowingRequest.request_code.ilike(pattern),
                BorrowingRequest.reason.ilike(pattern),
            )
        )

    total = int(
        await session.scalar(select(func.count()).select_from(BorrowingRequest).where(*conditions))
        or 0
    )
    if total == 0:
        return [], 0

    requests = list(
        (
            await session.scalars(
                select(BorrowingRequest)
                .where(*conditions)
                .order_by(BorrowingRequest.created_at.desc(), BorrowingRequest.id.desc())
                .limit(limit)
                .offset(offset)
            )
        ).all()
    )

    request_ids = [req.id for req in requests]
    items_by_req: dict[UUID, list[BorrowingItem]] = {rid: [] for rid in request_ids}
    all_items = (
        await session.scalars(
            select(BorrowingItem).where(
                BorrowingItem.company_id == company_id,
                BorrowingItem.borrowing_request_id.in_(request_ids),
            )
        )
    ).all()
    for item in all_items:
        items_by_req[item.borrowing_request_id].append(item)

    office_ids = {req.source_office_id for req in requests} | {
        req.target_office_id for req in requests
    }
    user_ids = {
        req.requested_by_user_id for req in requests if req.requested_by_user_id is not None
    }
    office_names = await _load_office_names(session, office_ids)
    user_names = await _load_user_names(session, user_ids)

    summaries: list[BorrowingSummaryResponse] = []
    for req in requests:
        item_count, active_item_count = _count_items(items_by_req[req.id])
        summaries.append(
            BorrowingSummaryResponse(
                id=req.id,
                company_id=req.company_id,
                request_code=req.request_code,
                source_office_id=req.source_office_id,
                source_office_name=office_names.get(req.source_office_id, ""),
                target_office_id=req.target_office_id,
                target_office_name=office_names.get(req.target_office_id, ""),
                requested_by_user_id=req.requested_by_user_id,
                requested_by_name=(
                    user_names.get(req.requested_by_user_id) if req.requested_by_user_id else None
                ),
                status=req.status,
                requested_start_date=req.requested_start_date,
                expected_return_date=req.expected_return_date,
                item_count=item_count,
                active_item_count=active_item_count,
                created_at=req.created_at,
                updated_at=req.updated_at,
            )
        )
    return summaries, total


async def get_borrowing(
    session: AsyncSession,
    *,
    actor: User,
    borrowing_id: UUID,
) -> BorrowingDetailResponse:
    """Return full borrowing details if the actor has access."""
    company_id = _company_id(actor)
    request = await _load_borrowing(session, company_id=company_id, borrowing_id=borrowing_id)
    _assert_borrowing_read_access(request, actor)
    return await build_detail(session, request)


__all__ = [
    "ACTIVE_ITEM_STATUSES",
    "PENDING_WAIT_DAYS",
    "TERMINAL_ITEM_STATUSES",
    "build_detail",
    "create_borrowing",
    "get_borrowing",
    "list_borrowings",
]
