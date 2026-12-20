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
    BorrowingExtensionStatus,
    BorrowingItem,
    BorrowingItemStatus,
    BorrowingRequest,
    BorrowingRequestStatus,
    BorrowingReturnCondition,
    Office,
    User,
)
from app.modules.assets.activity_log import record_activity
from app.modules.borrowings.entitlements import ensure_can_create_borrowing
from app.modules.borrowings.notifications import (
    company_admins,
    notify_users,
    office_admins,
    office_members,
    user_by_id,
)
from app.modules.borrowings.schemas import (
    BorrowingApproveRequest,
    BorrowingCreateRequest,
    BorrowingDetailResponse,
    BorrowingDirection,
    BorrowingExtensionCreateRequest,
    BorrowingExtensionDecisionRequest,
    BorrowingExtensionResponse,
    BorrowingHandoverRequest,
    BorrowingItemResponse,
    BorrowingReasonRequest,
    BorrowingReceiveRequest,
    BorrowingReturnConfirmRequest,
    BorrowingReturnRequest,
    BorrowingSummaryResponse,
)
from app.modules.depreciation.calculator import today_utc
from app.modules.depreciation.lifecycle import sync_depreciation_stop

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

TERMINAL_RETURN_STATUSES: frozenset[BorrowingItemStatus] = frozenset(
    {
        BorrowingItemStatus.RETURNED_GOOD,
        BorrowingItemStatus.RETURNED_DAMAGED,
        BorrowingItemStatus.LOST,
    }
)

PENDING_WAIT_DAYS = 7


def recompute_request_status(
    request: BorrowingRequest,
    items: list[BorrowingItem],
    *,
    now: datetime,
) -> BorrowingRequestStatus:
    """Derive ``borrowing_requests.status`` from the aggregate of its items."""
    if not items:
        return request.status
    statuses = {item.status for item in items}

    if statuses == {BorrowingItemStatus.REJECTED}:
        request.status = BorrowingRequestStatus.REJECTED
    elif statuses == {BorrowingItemStatus.CANCELLED}:
        request.status = BorrowingRequestStatus.CANCELLED
    elif statuses == {BorrowingItemStatus.EXPIRED}:
        request.status = BorrowingRequestStatus.EXPIRED
    elif BorrowingItemStatus.PENDING in statuses:
        request.status = BorrowingRequestStatus.PENDING_APPROVAL
    elif statuses.issubset(TERMINAL_ITEM_STATUSES):
        request.status = BorrowingRequestStatus.COMPLETED
        if request.completed_at is None:
            request.completed_at = now
    else:
        non_dropped = [
            item
            for item in items
            if item.status
            not in {
                BorrowingItemStatus.REJECTED,
                BorrowingItemStatus.CANCELLED,
                BorrowingItemStatus.EXPIRED,
            }
        ]
        non_dropped_statuses = {item.status for item in non_dropped}
        if non_dropped_statuses == {BorrowingItemStatus.APPROVED}:
            request.status = BorrowingRequestStatus.APPROVED
        elif non_dropped_statuses == {BorrowingItemStatus.READY_FOR_HANDOVER}:
            request.status = BorrowingRequestStatus.READY_FOR_HANDOVER
        else:
            active_loan = [
                item
                for item in non_dropped
                if item.status
                in {BorrowingItemStatus.BORROWED, BorrowingItemStatus.RETURN_REQUESTED}
            ]
            finished = [item for item in non_dropped if item.status in TERMINAL_RETURN_STATUSES]
            if active_loan:
                if (
                    all(item.status == BorrowingItemStatus.RETURN_REQUESTED for item in active_loan)
                    and not finished
                ):
                    request.status = BorrowingRequestStatus.RETURN_REQUESTED
                elif finished:
                    request.status = BorrowingRequestStatus.PARTIALLY_RETURNED
                elif (
                    request.status == BorrowingRequestStatus.OVERDUE
                    and request.expected_return_date < now.date()
                ):
                    request.status = BorrowingRequestStatus.OVERDUE
                else:
                    request.status = BorrowingRequestStatus.BORROWED
    request.updated_at = now
    return request.status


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


async def approve_borrowing(
    session: AsyncSession,
    *,
    actor: User,
    borrowing_id: UUID,
    payload: BorrowingApproveRequest | None = None,
    email: EmailAdapter | None = None,
    background_tasks: BackgroundTasks | None = None,
) -> BorrowingDetailResponse:
    """Approve a pending borrowing with ordered ``SELECT ... FOR UPDATE`` locking (task 2.3).

    Locks ``assets`` in ascending ``id`` order to prevent deadlocks, ensures no
    other active allocation exists for any asset, promotes the request's pending
    items to ``approved`` (leaving ``assets.operational_status`` untouched until
    physical receipt), and automatically rejects competing ``pending`` items on
    other requests with conflict notifications.
    """
    company_id = _company_id(actor)
    # Read without locking first so we always acquire locks in the global order
    # assets (ORDER BY id ASC) -> borrowing_requests -> borrowing_items,
    # preventing deadlocks when two concurrent approvals compete for the same asset.
    preview_request = await _load_borrowing(
        session, company_id=company_id, borrowing_id=borrowing_id, for_update=False
    )
    assert_office_access(preview_request.source_office_id, actor)

    if preview_request.status != BorrowingRequestStatus.PENDING_APPROVAL:
        raise ConflictError(
            "Hanya permintaan berstatus menunggu persetujuan yang dapat disetujui.",
            code="INVALID_BORROWING_TRANSITION",
            details={"current_status": preview_request.status.value},
        )

    preview_asset_ids = sorted(
        set(
            (
                await session.scalars(
                    select(BorrowingItem.asset_id).where(
                        BorrowingItem.company_id == company_id,
                        BorrowingItem.borrowing_request_id == preview_request.id,
                        BorrowingItem.status == BorrowingItemStatus.PENDING,
                    )
                )
            ).all()
        )
    )
    if not preview_asset_ids:
        raise ConflictError(
            "Tidak ada item berstatus pending pada permintaan ini.",
            code="INVALID_BORROWING_TRANSITION",
        )

    # 1. Global first lock: lock target assets deterministically in ascending id order.
    locked_assets = list(
        (
            await session.scalars(
                select(Asset)
                .where(
                    Asset.company_id == company_id,
                    Asset.id.in_(preview_asset_ids),
                )
                .order_by(Asset.id.asc())
                .with_for_update()
            )
        ).all()
    )
    assets_by_id = {asset.id: asset for asset in locked_assets}

    # 2. Now re-fetch and lock the request & its items after holding the asset locks.
    await session.refresh(preview_request)
    request = await _load_borrowing(
        session, company_id=company_id, borrowing_id=borrowing_id, for_update=True
    )
    if request.status != BorrowingRequestStatus.PENDING_APPROVAL:
        raise ConflictError(
            "Hanya permintaan berstatus menunggu persetujuan yang dapat disetujui.",
            code="INVALID_BORROWING_TRANSITION",
            details={"current_status": request.status.value},
        )

    items = list(
        (
            await session.scalars(
                select(BorrowingItem)
                .where(
                    BorrowingItem.company_id == company_id,
                    BorrowingItem.borrowing_request_id == request.id,
                )
                .order_by(BorrowingItem.id.asc())
                .with_for_update()
            )
        ).all()
    )
    pending_items = [item for item in items if item.status == BorrowingItemStatus.PENDING]
    if not pending_items:
        raise ConflictError(
            "Tidak ada item berstatus pending pada permintaan ini.",
            code="INVALID_BORROWING_TRANSITION",
        )

    ordered_asset_ids = sorted({item.asset_id for item in pending_items})
    for aid in ordered_asset_ids:
        asset = assets_by_id.get(aid)
        if asset is None or asset.archived_at is not None:
            raise ConflictError(
                "Aset tidak lagi tersedia untuk disetujui.",
                code="ASSET_NOT_BORROWABLE",
                details={"asset_id": str(aid)},
            )
        if (
            asset.home_office_id != request.source_office_id
            or asset.current_office_id != request.source_office_id
            or asset.operational_status != AssetOperationalStatus.AVAILABLE
            or asset.condition != AssetCondition.GOOD
        ):
            raise ConflictError(
                f"Aset {asset.asset_code} tidak lagi tersedia dalam kondisi baik.",
                code="ASSET_NOT_BORROWABLE",
                details={"asset_id": str(asset.id)},
            )

    conflicting_active = list(
        (
            await session.scalars(
                select(BorrowingItem.asset_id).where(
                    BorrowingItem.company_id == company_id,
                    BorrowingItem.asset_id.in_(ordered_asset_ids),
                    BorrowingItem.status.in_(ACTIVE_ITEM_STATUSES),
                )
            )
        ).all()
    )
    if conflicting_active:
        raise ConflictError(
            "Satu atau lebih aset sudah dialokasikan ke permintaan lain.",
            code="ASSET_ALREADY_ALLOCATED",
            details={"asset_ids": [str(aid) for aid in conflicting_active]},
        )

    now = datetime.now(UTC)
    notes = payload.notes.strip() if payload and payload.notes else None
    for item in pending_items:
        item.status = BorrowingItemStatus.APPROVED
        item.updated_at = now
        asset = assets_by_id[item.asset_id]
        record_activity(
            session,
            asset=asset,
            actor=actor,
            action="BORROWING_APPROVED",
            description=(
                f"Peminjaman {request.request_code} disetujui."
                + (f" Catatan: {notes}" if notes else "")
            ),
            new_values={
                "borrowing_request_id": str(request.id),
                "request_code": request.request_code,
            },
        )

    request.approved_by_user_id = actor.id
    request.approved_at = now
    recompute_request_status(request, items, now=now)
    await session.flush()

    # Auto-reject competing pending items on other requests for the same assets.
    competing_items = list(
        (
            await session.scalars(
                select(BorrowingItem)
                .where(
                    BorrowingItem.company_id == company_id,
                    BorrowingItem.borrowing_request_id != request.id,
                    BorrowingItem.asset_id.in_(ordered_asset_ids),
                    BorrowingItem.status == BorrowingItemStatus.PENDING,
                )
                .order_by(BorrowingItem.borrowing_request_id.asc(), BorrowingItem.id.asc())
                .with_for_update()
            )
        ).all()
    )

    affected_request_ids = sorted({item.borrowing_request_id for item in competing_items})
    conflict_reason = f"Aset telah disetujui untuk permintaan {request.request_code}."
    for comp_item in competing_items:
        comp_item.status = BorrowingItemStatus.REJECTED
        comp_item.rejection_reason = conflict_reason
        comp_item.updated_at = now

    if affected_request_ids:
        await session.flush()
        competing_requests = list(
            (
                await session.scalars(
                    select(BorrowingRequest)
                    .where(
                        BorrowingRequest.company_id == company_id,
                        BorrowingRequest.id.in_(affected_request_ids),
                    )
                    .order_by(BorrowingRequest.id.asc())
                    .with_for_update()
                )
            ).all()
        )
        for comp_req in competing_requests:
            comp_req_items = list(
                (
                    await session.scalars(
                        select(BorrowingItem).where(
                            BorrowingItem.company_id == company_id,
                            BorrowingItem.borrowing_request_id == comp_req.id,
                        )
                    )
                ).all()
            )
            new_status = recompute_request_status(comp_req, comp_req_items, now=now)
            if new_status == BorrowingRequestStatus.REJECTED:
                comp_req.rejection_reason = (
                    f"Seluruh aset pada permintaan ini telah dialokasikan ke "
                    f"{request.request_code}."
                )
            recipients = await user_by_id(
                session, company_id=company_id, user_id=comp_req.requested_by_user_id
            )
            recipients.extend(
                await office_admins(
                    session, company_id=company_id, office_id=comp_req.target_office_id
                )
            )
            await notify_users(
                session,
                company_id=company_id,
                users=recipients,
                event_type="borrowing_conflict_rejected",
                title=f"Konflik peminjaman ({comp_req.request_code})",
                body=(
                    f"Sebagian atau seluruh aset pada {comp_req.request_code} ditolak otomatis "
                    f"karena telah disetujui untuk {request.request_code}."
                ),
                reference_id=comp_req.id,
                email=email,
                background_tasks=background_tasks,
            )

    approver_recipients = await user_by_id(
        session, company_id=company_id, user_id=request.requested_by_user_id
    )
    approver_recipients.extend(
        await office_admins(session, company_id=company_id, office_id=request.target_office_id)
    )
    await notify_users(
        session,
        company_id=company_id,
        users=approver_recipients,
        event_type="borrowing_approved",
        title=f"Peminjaman disetujui ({request.request_code})",
        body=f"Permintaan peminjaman {request.request_code} telah disetujui oleh kantor asal.",
        reference_id=request.id,
        email=email,
        background_tasks=background_tasks,
    )
    await session.flush()
    return await build_detail(session, request)


async def reject_borrowing(
    session: AsyncSession,
    *,
    actor: User,
    borrowing_id: UUID,
    payload: BorrowingReasonRequest,
    email: EmailAdapter | None = None,
    background_tasks: BackgroundTasks | None = None,
) -> BorrowingDetailResponse:
    """Reject a ``pending_approval`` borrowing request (task 2.4)."""
    company_id = _company_id(actor)
    reason = payload.reason.strip()
    if not reason:
        raise ValidationFailedError("Alasan penolakan wajib diisi.", code="INVALID_REASON")

    request = await _load_borrowing(
        session, company_id=company_id, borrowing_id=borrowing_id, for_update=True
    )
    assert_office_access(request.source_office_id, actor)
    if request.status != BorrowingRequestStatus.PENDING_APPROVAL:
        raise ConflictError(
            "Hanya permintaan berstatus menunggu persetujuan yang dapat ditolak.",
            code="INVALID_BORROWING_TRANSITION",
            details={"current_status": request.status.value},
        )

    items = list(
        (
            await session.scalars(
                select(BorrowingItem)
                .where(
                    BorrowingItem.company_id == company_id,
                    BorrowingItem.borrowing_request_id == request.id,
                )
                .with_for_update()
            )
        ).all()
    )
    asset_ids = [item.asset_id for item in items]
    assets_by_id = {
        asset.id: asset
        for asset in (await session.scalars(select(Asset).where(Asset.id.in_(asset_ids)))).all()
    }
    now = datetime.now(UTC)
    for item in items:
        if item.status == BorrowingItemStatus.PENDING:
            item.status = BorrowingItemStatus.REJECTED
            item.rejection_reason = reason
            item.updated_at = now
            asset = assets_by_id.get(item.asset_id)
            if asset is not None:
                record_activity(
                    session,
                    asset=asset,
                    actor=actor,
                    action="BORROWING_REJECTED",
                    description=f"Peminjaman {request.request_code} ditolak: {reason}",
                    new_values={
                        "borrowing_request_id": str(request.id),
                        "reason": reason,
                    },
                )

    request.rejection_reason = reason
    recompute_request_status(request, items, now=now)
    await session.flush()

    recipients = await user_by_id(
        session, company_id=company_id, user_id=request.requested_by_user_id
    )
    recipients.extend(
        await office_admins(session, company_id=company_id, office_id=request.target_office_id)
    )
    await notify_users(
        session,
        company_id=company_id,
        users=recipients,
        event_type="borrowing_rejected",
        title=f"Peminjaman ditolak ({request.request_code})",
        body=f"Permintaan peminjaman {request.request_code} ditolak: {reason}",
        reference_id=request.id,
        email=email,
        background_tasks=background_tasks,
    )
    await session.flush()
    return await build_detail(session, request)


async def cancel_borrowing(
    session: AsyncSession,
    *,
    actor: User,
    borrowing_id: UUID,
    payload: BorrowingReasonRequest,
    email: EmailAdapter | None = None,
    background_tasks: BackgroundTasks | None = None,
) -> BorrowingDetailResponse:
    """Cancel a borrowing request before physical handover (task 2.4)."""
    company_id = _company_id(actor)
    reason = payload.reason.strip()
    if not reason:
        raise ValidationFailedError("Alasan pembatalan wajib diisi.", code="INVALID_REASON")

    request = await _load_borrowing(
        session, company_id=company_id, borrowing_id=borrowing_id, for_update=True
    )
    assert_office_access(request.target_office_id, actor)
    cancellable = {
        BorrowingRequestStatus.PENDING_APPROVAL,
        BorrowingRequestStatus.APPROVED,
        BorrowingRequestStatus.READY_FOR_HANDOVER,
    }
    if request.status not in cancellable:
        raise ConflictError(
            "Permintaan hanya dapat dibatalkan sebelum serah terima fisik.",
            code="INVALID_BORROWING_TRANSITION",
            details={"current_status": request.status.value},
        )

    items = list(
        (
            await session.scalars(
                select(BorrowingItem)
                .where(
                    BorrowingItem.company_id == company_id,
                    BorrowingItem.borrowing_request_id == request.id,
                )
                .with_for_update()
            )
        ).all()
    )
    asset_ids = [item.asset_id for item in items]
    assets_by_id = {
        asset.id: asset
        for asset in (await session.scalars(select(Asset).where(Asset.id.in_(asset_ids)))).all()
    }
    now = datetime.now(UTC)
    for item in items:
        if item.status in {
            BorrowingItemStatus.PENDING,
            BorrowingItemStatus.APPROVED,
            BorrowingItemStatus.READY_FOR_HANDOVER,
        }:
            item.status = BorrowingItemStatus.CANCELLED
            item.rejection_reason = reason
            item.updated_at = now
            asset = assets_by_id.get(item.asset_id)
            if asset is not None:
                record_activity(
                    session,
                    asset=asset,
                    actor=actor,
                    action="BORROWING_CANCELLED",
                    description=f"Peminjaman {request.request_code} dibatalkan: {reason}",
                    new_values={
                        "borrowing_request_id": str(request.id),
                        "reason": reason,
                    },
                )

    request.rejection_reason = reason
    request.status = BorrowingRequestStatus.CANCELLED
    request.updated_at = now
    await session.flush()

    recipients = await office_admins(
        session, company_id=company_id, office_id=request.source_office_id
    )
    await notify_users(
        session,
        company_id=company_id,
        users=recipients,
        event_type="borrowing_cancelled",
        title=f"Peminjaman dibatalkan ({request.request_code})",
        body=f"Permintaan peminjaman {request.request_code} dibatalkan oleh pemohon: {reason}",
        reference_id=request.id,
        email=email,
        background_tasks=background_tasks,
    )
    await session.flush()
    return await build_detail(session, request)


async def mark_borrowing_ready(
    session: AsyncSession,
    *,
    actor: User,
    borrowing_id: UUID,
    payload: BorrowingHandoverRequest | None = None,
    email: EmailAdapter | None = None,
    background_tasks: BackgroundTasks | None = None,
) -> BorrowingDetailResponse:
    """Mark an ``approved`` borrowing as ``ready_for_handover`` by source office (task 2.4)."""
    company_id = _company_id(actor)
    request = await _load_borrowing(
        session, company_id=company_id, borrowing_id=borrowing_id, for_update=True
    )
    assert_office_access(request.source_office_id, actor)
    if request.status != BorrowingRequestStatus.APPROVED:
        raise ConflictError(
            "Hanya permintaan berstatus disetujui yang dapat ditandai siap serah terima.",
            code="INVALID_BORROWING_TRANSITION",
            details={"current_status": request.status.value},
        )

    items = list(
        (
            await session.scalars(
                select(BorrowingItem)
                .where(
                    BorrowingItem.company_id == company_id,
                    BorrowingItem.borrowing_request_id == request.id,
                )
                .with_for_update()
            )
        ).all()
    )
    approved_items = [item for item in items if item.status == BorrowingItemStatus.APPROVED]
    if not approved_items:
        raise ConflictError(
            "Tidak ada item berstatus approved untuk disiapkan.",
            code="INVALID_BORROWING_TRANSITION",
        )

    assets_by_id = {
        asset.id: asset
        for asset in (
            await session.scalars(
                select(Asset).where(Asset.id.in_([i.asset_id for i in approved_items]))
            )
        ).all()
    }
    now = datetime.now(UTC)
    notes = payload.handover_notes.strip() if payload and payload.handover_notes else None
    for item in approved_items:
        item.status = BorrowingItemStatus.READY_FOR_HANDOVER
        item.updated_at = now
        asset = assets_by_id.get(item.asset_id)
        if asset is not None:
            record_activity(
                session,
                asset=asset,
                actor=actor,
                action="BORROWING_READY_FOR_HANDOVER",
                description=(
                    f"Aset pada {request.request_code} siap diserahkan."
                    + (f" Catatan: {notes}" if notes else "")
                ),
                new_values={"borrowing_request_id": str(request.id)},
            )

    if notes is not None:
        request.handover_notes = notes
    request.ready_at = now
    recompute_request_status(request, items, now=now)
    await session.flush()

    recipients = await user_by_id(
        session, company_id=company_id, user_id=request.requested_by_user_id
    )
    recipients.extend(
        await office_members(session, company_id=company_id, office_id=request.target_office_id)
    )
    await notify_users(
        session,
        company_id=company_id,
        users=recipients,
        event_type="borrowing_ready_for_handover",
        title=f"Aset siap diserahkan ({request.request_code})",
        body=f"Aset pada peminjaman {request.request_code} siap diambil/diterima.",
        reference_id=request.id,
        email=email,
        background_tasks=background_tasks,
    )
    await session.flush()
    return await build_detail(session, request)


async def confirm_borrowing_receive(
    session: AsyncSession,
    *,
    actor: User,
    borrowing_id: UUID,
    payload: BorrowingReceiveRequest | None = None,
    email: EmailAdapter | None = None,
    background_tasks: BackgroundTasks | None = None,
) -> BorrowingDetailResponse:
    """Confirm physical receipt at target office: move ``current_office_id`` & set ``borrowed``."""
    company_id = _company_id(actor)
    request = await _load_borrowing(
        session, company_id=company_id, borrowing_id=borrowing_id, for_update=True
    )
    assert_office_access(request.target_office_id, actor)
    if request.status != BorrowingRequestStatus.READY_FOR_HANDOVER:
        raise ConflictError(
            "Konfirmasi penerimaan hanya dapat dilakukan saat status siap serah terima.",
            code="INVALID_BORROWING_TRANSITION",
            details={"current_status": request.status.value},
        )

    items = list(
        (
            await session.scalars(
                select(BorrowingItem)
                .where(
                    BorrowingItem.company_id == company_id,
                    BorrowingItem.borrowing_request_id == request.id,
                )
                .with_for_update()
            )
        ).all()
    )
    ready_items = [item for item in items if item.status == BorrowingItemStatus.READY_FOR_HANDOVER]
    if not ready_items:
        raise ConflictError(
            "Tidak ada item yang siap diterima pada permintaan ini.",
            code="INVALID_BORROWING_TRANSITION",
        )

    ready_asset_ids = {item.asset_id for item in ready_items}
    if payload and payload.scanned_asset_ids:
        invalid_scanned = [
            str(aid) for aid in payload.scanned_asset_ids if aid not in ready_asset_ids
        ]
        if invalid_scanned:
            raise ValidationFailedError(
                "Satu atau lebih aset hasil pindai QR tidak termasuk dalam peminjaman ini.",
                code="INVALID_SCANNED_ASSETS",
                details={"asset_ids": invalid_scanned},
            )

    ordered_asset_ids = sorted(ready_asset_ids)
    locked_assets = list(
        (
            await session.scalars(
                select(Asset)
                .where(Asset.company_id == company_id, Asset.id.in_(ordered_asset_ids))
                .order_by(Asset.id.asc())
                .with_for_update()
            )
        ).all()
    )
    assets_by_id = {asset.id: asset for asset in locked_assets}
    now = datetime.now(UTC)
    notes = payload.notes.strip() if payload and payload.notes else None

    for item in ready_items:
        asset = assets_by_id[item.asset_id]
        old_office = str(asset.current_office_id)
        old_status = asset.operational_status.value
        item.status = BorrowingItemStatus.BORROWED
        item.updated_at = now
        asset.operational_status = AssetOperationalStatus.BORROWED
        asset.current_office_id = request.target_office_id
        asset.updated_at = now
        record_activity(
            session,
            asset=asset,
            actor=actor,
            action="BORROWING_RECEIVED",
            description=(
                f"Aset diterima oleh kantor peminjam pada {request.request_code}."
                + (f" Catatan: {notes}" if notes else "")
            ),
            old_values={
                "current_office_id": old_office,
                "operational_status": old_status,
            },
            new_values={
                "current_office_id": str(asset.current_office_id),
                "operational_status": asset.operational_status.value,
                "borrowing_request_id": str(request.id),
            },
        )

    request.received_by_user_id = actor.id
    request.received_at = now
    recompute_request_status(request, items, now=now)
    await session.flush()

    recipients = await office_admins(
        session, company_id=company_id, office_id=request.source_office_id
    )
    await notify_users(
        session,
        company_id=company_id,
        users=recipients,
        event_type="borrowing_received",
        title=f"Aset diterima peminjam ({request.request_code})",
        body=f"Kantor peminjam telah mengonfirmasi penerimaan aset pada {request.request_code}.",
        reference_id=request.id,
        email=email,
        background_tasks=background_tasks,
    )
    await session.flush()
    return await build_detail(session, request)


async def request_borrowing_extension(
    session: AsyncSession,
    *,
    actor: User,
    borrowing_id: UUID,
    payload: BorrowingExtensionCreateRequest,
    email: EmailAdapter | None = None,
    background_tasks: BackgroundTasks | None = None,
) -> BorrowingDetailResponse:
    """Request a later ``expected_return_date`` on an active loan (task 2.5)."""
    company_id = _company_id(actor)
    reason = payload.reason.strip()
    if not reason:
        raise ValidationFailedError("Alasan perpanjangan wajib diisi.", code="INVALID_REASON")

    request = await _load_borrowing(
        session, company_id=company_id, borrowing_id=borrowing_id, for_update=True
    )
    assert_office_access(request.target_office_id, actor)
    extendable = {
        BorrowingRequestStatus.BORROWED,
        BorrowingRequestStatus.OVERDUE,
        BorrowingRequestStatus.PARTIALLY_RETURNED,
    }
    if request.status not in extendable:
        raise ConflictError(
            "Perpanjangan hanya dapat diajukan untuk peminjaman yang sedang aktif.",
            code="INVALID_BORROWING_TRANSITION",
            details={"current_status": request.status.value},
        )
    if payload.new_expected_return_date <= request.expected_return_date:
        raise ValidationFailedError(
            "Tanggal pengembalian baru harus lebih lambat dari tanggal kembali saat ini.",
            code="INVALID_EXTENSION_DATE",
        )

    existing_pending = await session.scalar(
        select(BorrowingExtension.id).where(
            BorrowingExtension.company_id == company_id,
            BorrowingExtension.borrowing_request_id == request.id,
            BorrowingExtension.status == BorrowingExtensionStatus.PENDING,
        )
    )
    if existing_pending is not None:
        raise ConflictError(
            "Masih ada pengajuan perpanjangan yang menunggu persetujuan.",
            code="EXTENSION_ALREADY_PENDING",
        )

    now = datetime.now(UTC)
    extension = BorrowingExtension(
        id=uuid.uuid4(),
        company_id=company_id,
        borrowing_request_id=request.id,
        requested_by_user_id=actor.id,
        previous_expected_return_date=request.expected_return_date,
        requested_expected_return_date=payload.new_expected_return_date,
        reason=reason,
        status=BorrowingExtensionStatus.PENDING,
        created_at=now,
    )
    session.add(extension)
    request.updated_at = now
    await session.flush()

    recipients = await office_admins(
        session, company_id=company_id, office_id=request.source_office_id
    )
    await notify_users(
        session,
        company_id=company_id,
        users=recipients,
        event_type="borrowing_extension_requested",
        title=f"Pengajuan perpanjangan ({request.request_code})",
        body=(
            f"Peminjam mengajukan perpanjangan {request.request_code} hingga "
            f"{payload.new_expected_return_date.isoformat()}."
        ),
        reference_id=request.id,
        email=email,
        background_tasks=background_tasks,
    )
    await session.flush()
    return await build_detail(session, request)


async def approve_borrowing_extension(
    session: AsyncSession,
    *,
    actor: User,
    borrowing_id: UUID,
    payload: BorrowingExtensionDecisionRequest,
    email: EmailAdapter | None = None,
    background_tasks: BackgroundTasks | None = None,
) -> BorrowingDetailResponse:
    """Approve or reject a pending due-date extension by source office (task 2.5)."""
    company_id = _company_id(actor)
    request = await _load_borrowing(
        session, company_id=company_id, borrowing_id=borrowing_id, for_update=True
    )
    assert_office_access(request.source_office_id, actor)

    stmt = select(BorrowingExtension).where(
        BorrowingExtension.company_id == company_id,
        BorrowingExtension.borrowing_request_id == request.id,
    )
    if payload.extension_id is not None:
        stmt = stmt.where(BorrowingExtension.id == payload.extension_id)
    else:
        stmt = stmt.where(BorrowingExtension.status == BorrowingExtensionStatus.PENDING).order_by(
            BorrowingExtension.created_at.desc()
        )
    extension = await session.scalar(stmt.with_for_update())
    if extension is None:
        raise NotFoundError(
            "Pengajuan perpanjangan tidak ditemukan.",
            code="EXTENSION_NOT_FOUND",
        )
    if extension.status != BorrowingExtensionStatus.PENDING:
        raise ConflictError(
            "Pengajuan perpanjangan ini sudah diproses sebelumnya.",
            code="EXTENSION_NOT_PENDING",
        )

    now = datetime.now(UTC)
    notes = payload.review_notes.strip() if payload.review_notes else None
    extension.reviewed_by_user_id = actor.id
    extension.reviewed_at = now
    extension.review_notes = notes

    if payload.approve:
        extension.status = BorrowingExtensionStatus.APPROVED
        request.expected_return_date = extension.requested_expected_return_date
        items = list(
            (
                await session.scalars(
                    select(BorrowingItem).where(
                        BorrowingItem.company_id == company_id,
                        BorrowingItem.borrowing_request_id == request.id,
                    )
                )
            ).all()
        )
        recompute_request_status(request, items, now=now)
        event_type = "borrowing_extension_approved"
        title = f"Perpanjangan disetujui ({request.request_code})"
        body = (
            f"Tanggal kembali {request.request_code} diperpanjang hingga "
            f"{request.expected_return_date.isoformat()}."
        )
    else:
        extension.status = BorrowingExtensionStatus.REJECTED
        request.updated_at = now
        event_type = "borrowing_extension_rejected"
        title = f"Perpanjangan ditolak ({request.request_code})"
        body = f"Pengajuan perpanjangan {request.request_code} ditolak oleh kantor asal."

    await session.flush()
    recipients = await user_by_id(
        session, company_id=company_id, user_id=extension.requested_by_user_id
    )
    recipients.extend(
        await office_admins(session, company_id=company_id, office_id=request.target_office_id)
    )
    await notify_users(
        session,
        company_id=company_id,
        users=recipients,
        event_type=event_type,
        title=title,
        body=body,
        reference_id=request.id,
        email=email,
        background_tasks=background_tasks,
    )
    await session.flush()
    return await build_detail(session, request)


async def request_borrowing_return(
    session: AsyncSession,
    *,
    actor: User,
    borrowing_id: UUID,
    payload: BorrowingReturnRequest,
    email: EmailAdapter | None = None,
    background_tasks: BackgroundTasks | None = None,
) -> BorrowingDetailResponse:
    """Initiate full or partial return per item (allowed even during Soft Lock)."""
    company_id = _company_id(actor)
    request = await _load_borrowing(
        session, company_id=company_id, borrowing_id=borrowing_id, for_update=True
    )
    assert_office_access(request.target_office_id, actor)
    returnable_header = {
        BorrowingRequestStatus.BORROWED,
        BorrowingRequestStatus.OVERDUE,
        BorrowingRequestStatus.PARTIALLY_RETURNED,
        BorrowingRequestStatus.RETURN_REQUESTED,
    }
    if request.status not in returnable_header:
        raise ConflictError(
            "Pengembalian hanya dapat diajukan pada peminjaman aktif.",
            code="INVALID_BORROWING_TRANSITION",
            details={"current_status": request.status.value},
        )

    items = list(
        (
            await session.scalars(
                select(BorrowingItem)
                .where(
                    BorrowingItem.company_id == company_id,
                    BorrowingItem.borrowing_request_id == request.id,
                )
                .with_for_update()
            )
        ).all()
    )
    items_by_id = {item.id: item for item in items}
    unique_ids = list(dict.fromkeys(payload.item_ids))
    missing = [str(iid) for iid in unique_ids if iid not in items_by_id]
    if missing:
        raise NotFoundError(
            "Item peminjaman tidak ditemukan.",
            code="BORROWING_ITEM_NOT_FOUND",
            details={"item_ids": missing},
        )

    selected = [items_by_id[iid] for iid in unique_ids]
    for item in selected:
        if item.status != BorrowingItemStatus.BORROWED:
            raise ConflictError(
                "Hanya item berstatus dipinjam yang dapat diajukan pengembaliannya.",
                code="INVALID_BORROWING_TRANSITION",
                details={"item_id": str(item.id), "item_status": item.status.value},
            )

    assets_by_id = {
        asset.id: asset
        for asset in (
            await session.scalars(
                select(Asset).where(Asset.id.in_([item.asset_id for item in selected]))
            )
        ).all()
    }
    now = datetime.now(UTC)
    notes = payload.notes.strip() if payload.notes else None
    for item in selected:
        item.status = BorrowingItemStatus.RETURN_REQUESTED
        item.return_requested_at = now
        item.return_requested_by_user_id = actor.id
        if notes is not None:
            item.return_notes = notes
        item.updated_at = now
        asset = assets_by_id.get(item.asset_id)
        if asset is not None:
            record_activity(
                session,
                asset=asset,
                actor=actor,
                action="BORROWING_RETURN_REQUESTED",
                description=(
                    f"Pengembalian diajukan untuk {request.request_code}."
                    + (f" Catatan: {notes}" if notes else "")
                ),
                new_values={"borrowing_request_id": str(request.id)},
            )

    recompute_request_status(request, items, now=now)
    await session.flush()

    recipients = await office_admins(
        session, company_id=company_id, office_id=request.source_office_id
    )
    await notify_users(
        session,
        company_id=company_id,
        users=recipients,
        event_type="borrowing_return_requested",
        title=f"Pengembalian aset diajukan ({request.request_code})",
        body=(
            f"Kantor peminjam mengajukan pengembalian {len(selected)} aset "
            f"pada {request.request_code}."
        ),
        reference_id=request.id,
        email=email,
        background_tasks=background_tasks,
    )
    await session.flush()
    return await build_detail(session, request)


async def confirm_borrowing_return(
    session: AsyncSession,
    *,
    actor: User,
    borrowing_id: UUID,
    payload: BorrowingReturnConfirmRequest,
    email: EmailAdapter | None = None,
    background_tasks: BackgroundTasks | None = None,
) -> BorrowingDetailResponse:
    """Confirm physical return with per-item condition inspection (task 2.5)."""
    company_id = _company_id(actor)
    request = await _load_borrowing(
        session, company_id=company_id, borrowing_id=borrowing_id, for_update=True
    )
    assert_office_access(request.source_office_id, actor)
    confirmable_header = {
        BorrowingRequestStatus.BORROWED,
        BorrowingRequestStatus.OVERDUE,
        BorrowingRequestStatus.PARTIALLY_RETURNED,
        BorrowingRequestStatus.RETURN_REQUESTED,
    }
    if request.status not in confirmable_header:
        raise ConflictError(
            "Konfirmasi pengembalian hanya dapat dilakukan pada peminjaman aktif.",
            code="INVALID_BORROWING_TRANSITION",
            details={"current_status": request.status.value},
        )

    items = list(
        (
            await session.scalars(
                select(BorrowingItem)
                .where(
                    BorrowingItem.company_id == company_id,
                    BorrowingItem.borrowing_request_id == request.id,
                )
                .with_for_update()
            )
        ).all()
    )
    items_by_id = {item.id: item for item in items}

    seen_ids: set[UUID] = set()
    for insp in payload.items:
        if insp.borrowing_item_id in seen_ids:
            raise ValidationFailedError(
                "Item inspeksi tidak boleh duplikat.", code="DUPLICATE_ITEM_IDS"
            )
        seen_ids.add(insp.borrowing_item_id)
        item = items_by_id.get(insp.borrowing_item_id)
        if item is None:
            raise NotFoundError(
                "Item peminjaman tidak ditemukan.",
                code="BORROWING_ITEM_NOT_FOUND",
                details={"item_id": str(insp.borrowing_item_id)},
            )
        if item.status not in {
            BorrowingItemStatus.RETURN_REQUESTED,
            BorrowingItemStatus.BORROWED,
        }:
            raise ConflictError(
                "Item ini tidak sedang dalam proses pengembalian atau dipinjam.",
                code="INVALID_BORROWING_TRANSITION",
                details={"item_id": str(item.id), "item_status": item.status.value},
            )

    ordered_asset_ids = sorted(
        {items_by_id[insp.borrowing_item_id].asset_id for insp in payload.items}
    )
    locked_assets = list(
        (
            await session.scalars(
                select(Asset)
                .where(Asset.company_id == company_id, Asset.id.in_(ordered_asset_ids))
                .order_by(Asset.id.asc())
                .with_for_update()
            )
        ).all()
    )
    assets_by_id = {asset.id: asset for asset in locked_assets}

    now = datetime.now(UTC)
    on_date = today_utc()
    lost_assets: list[Asset] = []

    for insp in payload.items:
        item = items_by_id[insp.borrowing_item_id]
        asset = assets_by_id[item.asset_id]
        notes = insp.notes.strip() if insp.notes else None
        old_values = {
            "condition": asset.condition.value,
            "operational_status": asset.operational_status.value,
            "current_office_id": str(asset.current_office_id),
            "depreciation_stopped_at": (
                asset.depreciation_stopped_at.isoformat() if asset.depreciation_stopped_at else None
            ),
        }

        item.returned_at = now
        item.return_confirmed_by_user_id = actor.id
        item.return_condition = insp.condition
        if notes is not None:
            item.return_notes = notes
        item.updated_at = now

        if insp.condition == BorrowingReturnCondition.GOOD:
            item.status = BorrowingItemStatus.RETURNED_GOOD
            asset.condition = AssetCondition.GOOD
            asset.operational_status = AssetOperationalStatus.AVAILABLE
            asset.current_office_id = request.source_office_id
            action = "BORROWING_RETURNED"
            desc = f"Aset dikembalikan dalam kondisi baik ({request.request_code})."
        elif insp.condition == BorrowingReturnCondition.DAMAGED:
            item.status = BorrowingItemStatus.RETURNED_DAMAGED
            asset.condition = AssetCondition.DAMAGED
            asset.operational_status = AssetOperationalStatus.UNDER_MAINTENANCE
            asset.current_office_id = request.source_office_id
            action = "BORROWING_RETURNED"
            desc = f"Aset dikembalikan dalam kondisi rusak ({request.request_code})."
        else:  # LOST
            previous_status = asset.operational_status
            item.status = BorrowingItemStatus.LOST
            asset.operational_status = AssetOperationalStatus.LOST
            sync_depreciation_stop(asset, previous_status=previous_status, on_date=on_date)
            lost_assets.append(asset)
            action = "BORROWING_ASSET_LOST"
            desc = f"Aset dilaporkan hilang saat peminjaman ({request.request_code})."

        asset.updated_at = now
        if notes:
            desc = f"{desc} Catatan: {notes}"
        record_activity(
            session,
            asset=asset,
            actor=actor,
            action=action,
            description=desc,
            old_values=old_values,
            new_values={
                "condition": asset.condition.value,
                "operational_status": asset.operational_status.value,
                "current_office_id": str(asset.current_office_id),
                "depreciation_stopped_at": (
                    asset.depreciation_stopped_at.isoformat()
                    if asset.depreciation_stopped_at
                    else None
                ),
                "borrowing_request_id": str(request.id),
            },
        )

    recompute_request_status(request, items, now=now)
    await session.flush()

    borrower_recipients = await user_by_id(
        session, company_id=company_id, user_id=request.requested_by_user_id
    )
    borrower_recipients.extend(
        await office_admins(session, company_id=company_id, office_id=request.target_office_id)
    )
    await notify_users(
        session,
        company_id=company_id,
        users=borrower_recipients,
        event_type="borrowing_returned",
        title=f"Pengembalian dikonfirmasi ({request.request_code})",
        body=(
            f"Kantor asal mengonfirmasi pengembalian {len(payload.items)} aset "
            f"pada {request.request_code}."
        ),
        reference_id=request.id,
        email=email,
        background_tasks=background_tasks,
    )

    if lost_assets:
        lost_codes = ", ".join(asset.asset_code for asset in lost_assets)
        alert_recipients = await office_admins(
            session, company_id=company_id, office_id=request.source_office_id
        )
        alert_recipients.extend(await company_admins(session, company_id=company_id))
        await notify_users(
            session,
            company_id=company_id,
            users=alert_recipients,
            event_type="borrowing_asset_lost",
            title=f"Aset hilang saat peminjaman ({request.request_code})",
            body=(
                f"Aset {lost_codes} pada peminjaman {request.request_code} dilaporkan hilang "
                "dan penyusutannya dihentikan."
            ),
            reference_id=request.id,
            email=email,
            background_tasks=background_tasks,
        )

    await session.flush()
    return await build_detail(session, request)


__all__ = [
    "ACTIVE_ITEM_STATUSES",
    "PENDING_WAIT_DAYS",
    "TERMINAL_ITEM_STATUSES",
    "TERMINAL_RETURN_STATUSES",
    "approve_borrowing",
    "approve_borrowing_extension",
    "build_detail",
    "cancel_borrowing",
    "confirm_borrowing_receive",
    "confirm_borrowing_return",
    "create_borrowing",
    "get_borrowing",
    "list_borrowings",
    "mark_borrowing_ready",
    "recompute_request_status",
    "reject_borrowing",
    "request_borrowing_extension",
    "request_borrowing_return",
]
