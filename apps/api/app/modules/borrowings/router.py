"""Contract-first router skeleton for ``/api/v1/borrowings/*`` (module 08)."""

from __future__ import annotations

from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Body, Depends, Query, status

from app.core.config import get_settings
from app.core.dependencies import TenantSession, require_roles
from app.core.email import EmailAdapter, get_email_adapter
from app.core.errors import ForbiddenError
from app.core.pagination import PaginatedResponse, PaginationParams, pagination_params
from app.db.models import BorrowingRequestStatus, User, UserRole
from app.modules.borrowings import lifecycle, service
from app.modules.borrowings.schemas import (
    BorrowingApproveRequest,
    BorrowingCreateRequest,
    BorrowingDetailResponse,
    BorrowingDirection,
    BorrowingExtensionCreateRequest,
    BorrowingExtensionDecisionRequest,
    BorrowingHandoverRequest,
    BorrowingLifecycleJobResponse,
    BorrowingReasonRequest,
    BorrowingReceiveRequest,
    BorrowingReturnConfirmRequest,
    BorrowingReturnRequest,
    BorrowingSummaryResponse,
)

router = APIRouter(prefix="/borrowings", tags=["borrowings"])

BorrowingMember = Annotated[
    User,
    Depends(
        require_roles(
            UserRole.COMPANY_OWNER,
            UserRole.COMPANY_ADMIN,
            UserRole.OFFICE_ADMIN,
            UserRole.INVENTORY_MANAGER,
        )
    ),
]

BorrowingApprover = Annotated[
    User,
    Depends(
        require_roles(
            UserRole.COMPANY_OWNER,
            UserRole.COMPANY_ADMIN,
            UserRole.OFFICE_ADMIN,
        )
    ),
]

BorrowingLifecycleAdmin = Annotated[
    User,
    Depends(
        require_roles(
            UserRole.COMPANY_OWNER,
            UserRole.COMPANY_ADMIN,
        )
    ),
]


EmailDep = Annotated[EmailAdapter, Depends(get_email_adapter)]


@router.get(
    "",
    response_model=PaginatedResponse[BorrowingSummaryResponse],
    summary="Daftar permintaan peminjaman antarkantor",
)
async def list_borrowings(
    actor: BorrowingMember,
    session: TenantSession,
    pagination: Annotated[PaginationParams, Depends(pagination_params)],
    direction: BorrowingDirection = Query(default="all"),
    status_filter: BorrowingRequestStatus | None = Query(default=None, alias="status"),
    office_id: UUID | None = Query(default=None),
    q: str | None = Query(default=None, max_length=120),
) -> PaginatedResponse[BorrowingSummaryResponse]:
    items, total = await service.list_borrowings(
        session,
        actor=actor,
        limit=pagination.limit,
        offset=pagination.offset,
        direction=direction,
        status_filter=status_filter,
        office_id=office_id,
        q=q,
    )
    return PaginatedResponse[BorrowingSummaryResponse](
        items=items,
        total=total,
        limit=pagination.limit,
        offset=pagination.offset,
    )


@router.post(
    "",
    response_model=BorrowingDetailResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Ajukan permintaan peminjaman multi-aset antarkantor",
)
async def create_borrowing(
    actor: BorrowingMember,
    session: TenantSession,
    payload: BorrowingCreateRequest,
    background_tasks: BackgroundTasks,
    email: EmailDep,
) -> BorrowingDetailResponse:
    return await service.create_borrowing(
        session,
        actor=actor,
        payload=payload,
        email=email,
        background_tasks=background_tasks,
    )


@router.post(
    "/run-lifecycle",
    response_model=BorrowingLifecycleJobResponse,
    summary="Jalankan evaluasi expired, overdue, dan pengingat jatuh tempo",
)
async def run_borrowing_lifecycle(
    actor: BorrowingLifecycleAdmin,
    session: TenantSession,
    background_tasks: BackgroundTasks,
    email: EmailDep,
    as_of_date: date | None = Query(default=None),
) -> BorrowingLifecycleJobResponse:
    if get_settings().environment.lower() == "production":
        raise ForbiddenError(
            "Endpoint trigger lifecycle peminjaman tidak aktif di lingkungan production.",
            code="LIFECYCLE_TRIGGER_DISABLED",
        )
    return await lifecycle.run_borrowing_lifecycle(
        session,
        as_of_date=as_of_date,
        company_id=actor.company_id,
        email=email,
        background_tasks=background_tasks,
    )


@router.get(
    "/{borrowing_id}",
    response_model=BorrowingDetailResponse,
    summary="Detail permintaan peminjaman beserta item dan riwayat perpanjangan",
)
async def get_borrowing(
    borrowing_id: UUID,
    actor: BorrowingMember,
    session: TenantSession,
) -> BorrowingDetailResponse:
    return await service.get_borrowing(session, actor=actor, borrowing_id=borrowing_id)


@router.post(
    "/{borrowing_id}/approve",
    response_model=BorrowingDetailResponse,
    summary="Setujui peminjaman dengan penguncian aset atomik dan auto-reject kompetitor",
)
async def approve_borrowing(
    borrowing_id: UUID,
    actor: BorrowingApprover,
    session: TenantSession,
    background_tasks: BackgroundTasks,
    email: EmailDep,
    payload: Annotated[BorrowingApproveRequest | None, Body()] = None,
) -> BorrowingDetailResponse:
    return await service.approve_borrowing(
        session,
        actor=actor,
        borrowing_id=borrowing_id,
        payload=payload,
        email=email,
        background_tasks=background_tasks,
    )


@router.post(
    "/{borrowing_id}/reject",
    response_model=BorrowingDetailResponse,
    summary="Tolak permintaan peminjaman",
)
async def reject_borrowing(
    borrowing_id: UUID,
    actor: BorrowingApprover,
    session: TenantSession,
    payload: BorrowingReasonRequest,
    background_tasks: BackgroundTasks,
    email: EmailDep,
) -> BorrowingDetailResponse:
    return await service.reject_borrowing(
        session,
        actor=actor,
        borrowing_id=borrowing_id,
        payload=payload,
        email=email,
        background_tasks=background_tasks,
    )


@router.post(
    "/{borrowing_id}/cancel",
    response_model=BorrowingDetailResponse,
    summary="Batalkan permintaan peminjaman sebelum serah terima",
)
async def cancel_borrowing(
    borrowing_id: UUID,
    actor: BorrowingMember,
    session: TenantSession,
    payload: BorrowingReasonRequest,
    background_tasks: BackgroundTasks,
    email: EmailDep,
) -> BorrowingDetailResponse:
    return await service.cancel_borrowing(
        session,
        actor=actor,
        borrowing_id=borrowing_id,
        payload=payload,
        email=email,
        background_tasks=background_tasks,
    )


@router.post(
    "/{borrowing_id}/mark-ready",
    response_model=BorrowingDetailResponse,
    summary="Tandai aset siap diserahkan oleh kantor asal",
)
async def mark_borrowing_ready(
    borrowing_id: UUID,
    actor: BorrowingMember,
    session: TenantSession,
    background_tasks: BackgroundTasks,
    email: EmailDep,
    payload: Annotated[BorrowingHandoverRequest | None, Body()] = None,
) -> BorrowingDetailResponse:
    return await service.mark_borrowing_ready(
        session,
        actor=actor,
        borrowing_id=borrowing_id,
        payload=payload,
        email=email,
        background_tasks=background_tasks,
    )


@router.post(
    "/{borrowing_id}/confirm-receive",
    response_model=BorrowingDetailResponse,
    summary="Konfirmasi penerimaan fisik aset oleh kantor peminjam",
)
async def confirm_borrowing_receive(
    borrowing_id: UUID,
    actor: BorrowingMember,
    session: TenantSession,
    background_tasks: BackgroundTasks,
    email: EmailDep,
    payload: Annotated[BorrowingReceiveRequest | None, Body()] = None,
) -> BorrowingDetailResponse:
    return await service.confirm_borrowing_receive(
        session,
        actor=actor,
        borrowing_id=borrowing_id,
        payload=payload,
        email=email,
        background_tasks=background_tasks,
    )


@router.post(
    "/{borrowing_id}/request-extension",
    response_model=BorrowingDetailResponse,
    summary="Ajukan perpanjangan tanggal pengembalian",
)
async def request_borrowing_extension(
    borrowing_id: UUID,
    actor: BorrowingMember,
    session: TenantSession,
    payload: BorrowingExtensionCreateRequest,
    background_tasks: BackgroundTasks,
    email: EmailDep,
) -> BorrowingDetailResponse:
    return await service.request_borrowing_extension(
        session,
        actor=actor,
        borrowing_id=borrowing_id,
        payload=payload,
        email=email,
        background_tasks=background_tasks,
    )


@router.post(
    "/{borrowing_id}/approve-extension",
    response_model=BorrowingDetailResponse,
    summary="Setujui atau tolak perpanjangan oleh kantor asal",
)
async def approve_borrowing_extension(
    borrowing_id: UUID,
    actor: BorrowingApprover,
    session: TenantSession,
    payload: BorrowingExtensionDecisionRequest,
    background_tasks: BackgroundTasks,
    email: EmailDep,
) -> BorrowingDetailResponse:
    return await service.approve_borrowing_extension(
        session,
        actor=actor,
        borrowing_id=borrowing_id,
        payload=payload,
        email=email,
        background_tasks=background_tasks,
    )


@router.post(
    "/{borrowing_id}/request-return",
    response_model=BorrowingDetailResponse,
    summary="Ajukan pengembalian penuh atau sebagian per item",
)
async def request_borrowing_return(
    borrowing_id: UUID,
    actor: BorrowingMember,
    session: TenantSession,
    payload: BorrowingReturnRequest,
    background_tasks: BackgroundTasks,
    email: EmailDep,
) -> BorrowingDetailResponse:
    return await service.request_borrowing_return(
        session,
        actor=actor,
        borrowing_id=borrowing_id,
        payload=payload,
        email=email,
        background_tasks=background_tasks,
    )


@router.post(
    "/{borrowing_id}/confirm-return",
    response_model=BorrowingDetailResponse,
    summary="Konfirmasi pengembalian & inspeksi kondisi aktual tiap item",
)
async def confirm_borrowing_return(
    borrowing_id: UUID,
    actor: BorrowingMember,
    session: TenantSession,
    payload: BorrowingReturnConfirmRequest,
    background_tasks: BackgroundTasks,
    email: EmailDep,
) -> BorrowingDetailResponse:
    return await service.confirm_borrowing_return(
        session,
        actor=actor,
        borrowing_id=borrowing_id,
        payload=payload,
        email=email,
        background_tasks=background_tasks,
    )


__all__ = ["router"]
