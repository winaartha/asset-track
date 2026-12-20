"""Daily borrowing lifecycle evaluator: expired, overdue, and H-1/H-0 reminders (task 2.6).

Safe to run repeatedly on the same day (idempotent):
- ``pending_approval`` requests past ``requested_start_date`` or past the 7-day
  wait deadline transition to ``expired`` (along with their pending items).
- ``borrowed`` / ``partially_returned`` requests past ``expected_return_date``
  transition to ``overdue``.
- Active loans due today (H-0) or tomorrow (H-1) dispatch reminders via
  ``NotificationDispatcher`` (in-app + entitlement-gated email) at most once
  per ``(borrowing_request, reminder_type, expected_return_date)``.
"""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from uuid import UUID

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.background import BackgroundTasks

from app.core.email import EmailAdapter
from app.db.models import (
    BorrowingItem,
    BorrowingItemStatus,
    BorrowingRequest,
    BorrowingRequestStatus,
    Notification,
)
from app.modules.borrowings.notifications import (
    notify_users,
    office_admins,
    user_by_id,
)
from app.modules.borrowings.schemas import BorrowingLifecycleJobResponse
from app.modules.borrowings.service import PENDING_WAIT_DAYS
from app.modules.depreciation.calculator import today_utc


async def _already_reminded(
    session: AsyncSession,
    *,
    company_id: UUID,
    borrowing_id: UUID,
    event_type: str,
    due_date: date,
) -> bool:
    existing = await session.scalar(
        select(Notification.id)
        .where(
            Notification.company_id == company_id,
            Notification.reference_type == "borrowing_request",
            Notification.reference_id == borrowing_id,
            Notification.type == event_type,
            Notification.title.contains(due_date.isoformat()),
        )
        .limit(1)
    )
    return existing is not None


async def run_borrowing_lifecycle(
    session: AsyncSession,
    *,
    as_of_date: date | None = None,
    company_id: UUID | None = None,
    email: EmailAdapter | None = None,
    background_tasks: BackgroundTasks | None = None,
) -> BorrowingLifecycleJobResponse:
    """Evaluate expirations, overdue loans, and due reminders for ``as_of_date``."""
    effective_date = as_of_date or today_utc()
    now = datetime.now(UTC)
    wait_cutoff = datetime(
        effective_date.year,
        effective_date.month,
        effective_date.day,
        tzinfo=UTC,
    ) - timedelta(days=PENDING_WAIT_DAYS)

    # 1. Expire stale pending_approval requests.
    exp_conditions = [
        BorrowingRequest.status == BorrowingRequestStatus.PENDING_APPROVAL,
        or_(
            BorrowingRequest.requested_start_date < effective_date,
            BorrowingRequest.expires_at < effective_date,
            BorrowingRequest.created_at <= wait_cutoff,
        ),
    ]
    if company_id is not None:
        exp_conditions.append(BorrowingRequest.company_id == company_id)

    due_expire = list(
        (
            await session.scalars(
                select(BorrowingRequest)
                .where(*exp_conditions)
                .order_by(BorrowingRequest.created_at.asc())
                .with_for_update(skip_locked=True)
            )
        ).all()
    )
    expired_count = 0
    for req in due_expire:
        items = list(
            (
                await session.scalars(
                    select(BorrowingItem)
                    .where(
                        BorrowingItem.company_id == req.company_id,
                        BorrowingItem.borrowing_request_id == req.id,
                    )
                    .with_for_update()
                )
            ).all()
        )
        for item in items:
            if item.status == BorrowingItemStatus.PENDING:
                item.status = BorrowingItemStatus.EXPIRED
                item.updated_at = now
        req.status = BorrowingRequestStatus.EXPIRED
        req.updated_at = now
        expired_count += 1

        recipients = await user_by_id(
            session, company_id=req.company_id, user_id=req.requested_by_user_id
        )
        recipients.extend(
            await office_admins(session, company_id=req.company_id, office_id=req.target_office_id)
        )
        recipients.extend(
            await office_admins(session, company_id=req.company_id, office_id=req.source_office_id)
        )
        await notify_users(
            session,
            company_id=req.company_id,
            users=recipients,
            event_type="borrowing_expired",
            title=f"Peminjaman kedaluwarsa ({req.request_code})",
            body=(
                f"Permintaan peminjaman {req.request_code} kedaluwarsa karena melewati "
                "tanggal mulai atau batas tunggu persetujuan 7 hari."
            ),
            reference_id=req.id,
            email=email,
            background_tasks=background_tasks,
        )

    # 2. Mark active loans past expected_return_date as overdue.
    overdue_conditions = [
        BorrowingRequest.status.in_(
            (
                BorrowingRequestStatus.BORROWED,
                BorrowingRequestStatus.PARTIALLY_RETURNED,
            )
        ),
        BorrowingRequest.expected_return_date < effective_date,
    ]
    if company_id is not None:
        overdue_conditions.append(BorrowingRequest.company_id == company_id)

    due_overdue = list(
        (
            await session.scalars(
                select(BorrowingRequest)
                .where(*overdue_conditions)
                .order_by(BorrowingRequest.expected_return_date.asc())
                .with_for_update(skip_locked=True)
            )
        ).all()
    )
    overdue_count = 0
    for req in due_overdue:
        req.status = BorrowingRequestStatus.OVERDUE
        req.updated_at = now
        overdue_count += 1

        recipients = await user_by_id(
            session, company_id=req.company_id, user_id=req.requested_by_user_id
        )
        recipients.extend(
            await office_admins(session, company_id=req.company_id, office_id=req.target_office_id)
        )
        recipients.extend(
            await office_admins(session, company_id=req.company_id, office_id=req.source_office_id)
        )
        await notify_users(
            session,
            company_id=req.company_id,
            users=recipients,
            event_type="borrowing_overdue",
            title=f"Peminjaman terlambat ({req.request_code})",
            body=(
                f"Peminjaman {req.request_code} telah melewati batas kembali "
                f"{req.expected_return_date.isoformat()}."
            ),
            reference_id=req.id,
            email=email,
            background_tasks=background_tasks,
        )

    # 3. Send H-1 and H-0 due-date reminders (idempotent per due date).
    tomorrow = effective_date + timedelta(days=1)
    reminder_conditions = [
        BorrowingRequest.status.in_(
            (
                BorrowingRequestStatus.BORROWED,
                BorrowingRequestStatus.PARTIALLY_RETURNED,
                BorrowingRequestStatus.RETURN_REQUESTED,
            )
        ),
        BorrowingRequest.expected_return_date.in_((effective_date, tomorrow)),
    ]
    if company_id is not None:
        reminder_conditions.append(BorrowingRequest.company_id == company_id)

    due_remind = list(
        (
            await session.scalars(
                select(BorrowingRequest)
                .where(*reminder_conditions)
                .order_by(BorrowingRequest.expected_return_date.asc())
            )
        ).all()
    )
    reminded_count = 0
    for req in due_remind:
        is_today = req.expected_return_date == effective_date
        event_type = "borrowing_due_today" if is_today else "borrowing_due_tomorrow"
        if await _already_reminded(
            session,
            company_id=req.company_id,
            borrowing_id=req.id,
            event_type=event_type,
            due_date=req.expected_return_date,
        ):
            continue

        due_iso = req.expected_return_date.isoformat()
        if is_today:
            title = f"Jatuh tempo hari ini ({req.request_code} · {due_iso})"
            body = (
                f"Peminjaman {req.request_code} jatuh tempo hari ini ({due_iso}). "
                "Segera ajukan pengembalian atau perpanjangan."
            )
        else:
            title = f"Pengingat H-1 jatuh tempo ({req.request_code} · {due_iso})"
            body = (
                f"Peminjaman {req.request_code} akan jatuh tempo besok ({due_iso}). "
                "Persiapkan pengembalian aset."
            )

        recipients = await user_by_id(
            session, company_id=req.company_id, user_id=req.requested_by_user_id
        )
        recipients.extend(
            await office_admins(session, company_id=req.company_id, office_id=req.target_office_id)
        )
        sent = await notify_users(
            session,
            company_id=req.company_id,
            users=recipients,
            event_type=event_type,
            title=title,
            body=body,
            reference_id=req.id,
            email=email,
            background_tasks=background_tasks,
        )
        if sent > 0:
            reminded_count += 1

    await session.flush()
    return BorrowingLifecycleJobResponse(
        as_of_date=effective_date,
        expired_count=expired_count,
        overdue_count=overdue_count,
        reminded_count=reminded_count,
    )


__all__ = ["run_borrowing_lifecycle"]
