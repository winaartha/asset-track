"""``/api/v1/notifications`` inbox endpoints (module 03, task 2.2)."""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Path, Query

from app.core.dependencies import CurrentUser, TenantSession
from app.core.pagination import (
    PaginatedResponse,
    PaginationParams,
    pagination_params,
)
from app.modules.notifications import service
from app.modules.notifications.schemas import (
    MarkAllReadResponse,
    NotificationResponse,
    UnreadCountResponse,
)

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get(
    "",
    response_model=PaginatedResponse[NotificationResponse],
    summary="Daftar notifikasi pengguna saat ini",
)
async def list_notifications(
    actor: CurrentUser,
    session: TenantSession,
    pagination: Annotated[PaginationParams, Depends(pagination_params)],
    is_read: bool | None = Query(
        default=None, description="Filter by read status (omit for all)."
    ),
) -> PaginatedResponse[NotificationResponse]:
    rows, total = await service.list_notifications(
        session,
        actor=actor,
        limit=pagination.limit,
        offset=pagination.offset,
        is_read=is_read,
    )
    return PaginatedResponse[NotificationResponse](
        items=[NotificationResponse.model_validate(row) for row in rows],
        total=total,
        limit=pagination.limit,
        offset=pagination.offset,
    )


@router.get(
    "/unread-count",
    response_model=UnreadCountResponse,
    summary="Jumlah notifikasi belum dibaca",
)
async def get_unread_count(
    actor: CurrentUser,
    session: TenantSession,
) -> UnreadCountResponse:
    count = await service.unread_count(session, actor=actor)
    return UnreadCountResponse(unread_count=count)


@router.post(
    "/read-all",
    response_model=MarkAllReadResponse,
    summary="Tandai semua notifikasi sebagai dibaca",
)
async def mark_all_notifications_read(
    actor: CurrentUser,
    session: TenantSession,
) -> MarkAllReadResponse:
    updated = await service.mark_all_read(session, actor=actor)
    return MarkAllReadResponse(updated=updated)


@router.patch(
    "/{notification_id}/read",
    response_model=NotificationResponse,
    summary="Tandai satu notifikasi sebagai dibaca",
)
async def mark_notification_read(
    notification_id: Annotated[UUID, Path(description="Notification id")],
    actor: CurrentUser,
    session: TenantSession,
) -> NotificationResponse:
    notification = await service.mark_read(
        session, actor=actor, notification_id=notification_id
    )
    return NotificationResponse.model_validate(notification)


__all__ = ["router"]
