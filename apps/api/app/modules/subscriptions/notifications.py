"""Notification seam for billing events (module 04, Wave 1).

Module ``03`` owns the in-app inbox. :class:`CoreNotificationDispatcher`
adapts the billing events below to ``app.core.notifications`` so the tenant's
owners/admins receive an in-app row (and, when the plan allows it, a billing
email). :class:`NullNotificationDispatcher` remains the explicit no-op used by
tests and callers that do not want side effects.
"""

from __future__ import annotations

from typing import Protocol
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.background import BackgroundTasks

from app.core.email import EmailAdapter
from app.core.notifications import (
    NotificationCategory,
    NotificationEvent,
)
from app.core.notifications import (
    NotificationDispatcher as CoreDispatcher,
)
from app.db.models import User, UserRole


class NotificationDispatcher(Protocol):
    """Events the billing module emits; implemented by module 03 in Part B."""

    async def payment_succeeded(
        self, *, company_id: UUID, invoice_id: UUID, plan_code: str
    ) -> None: ...  # pragma: no cover - protocol definition only

    async def payment_failed(
        self, *, company_id: UUID, invoice_id: UUID, plan_code: str
    ) -> None: ...  # pragma: no cover - protocol definition only

    async def subscription_past_due(
        self, *, company_id: UUID, subscription_id: UUID, grace_period_ends_at: str
    ) -> None: ...  # pragma: no cover - protocol definition only

    async def subscription_downgraded(
        self, *, company_id: UUID, subscription_id: UUID, plan_code: str
    ) -> None: ...  # pragma: no cover - protocol definition only


class CoreNotificationDispatcher:
    """Bridge every billing event into the module 03 inbox + email channels.

    Billing code stays coupled to the small :class:`NotificationDispatcher`
    protocol; this adapter resolves the tenant's owner/admin accounts and fans
    each event out through :class:`app.core.notifications.NotificationDispatcher`
    (in-app row plus entitlement-gated billing email). It never commits: the
    caller owns the transaction, exactly like the ``Null`` default it replaces.
    """

    #: Billing state changes are relevant to the people who manage the plan.
    RECIPIENT_ROLES: tuple[UserRole, ...] = (
        UserRole.COMPANY_OWNER,
        UserRole.COMPANY_ADMIN,
    )

    def __init__(
        self,
        session: AsyncSession,
        *,
        email: EmailAdapter | None = None,
        background_tasks: BackgroundTasks | None = None,
    ) -> None:
        self._session = session
        self._email = email
        self._background_tasks = background_tasks

    async def _notify(
        self,
        *,
        company_id: UUID,
        event_type: str,
        title: str,
        body: str,
        reference_type: str,
        reference_id: UUID,
    ) -> None:
        recipients = list(
            await self._session.scalars(
                select(User).where(
                    User.company_id == company_id,
                    User.role.in_(self.RECIPIENT_ROLES),
                    User.is_active.is_(True),
                )
            )
        )
        dispatcher = CoreDispatcher(
            self._session,
            email=self._email,
            background_tasks=self._background_tasks,
        )
        for user in recipients:
            await dispatcher.dispatch(
                NotificationEvent(
                    company_id=company_id,
                    user_id=user.id,
                    type=event_type,
                    title=title,
                    body=body,
                    reference_type=reference_type,
                    reference_id=reference_id,
                    recipient_email=user.email,
                    category=NotificationCategory.BILLING,
                )
            )

    async def payment_succeeded(
        self, *, company_id: UUID, invoice_id: UUID, plan_code: str
    ) -> None:
        await self._notify(
            company_id=company_id,
            event_type="payment_succeeded",
            title="Pembayaran berhasil",
            body=(
                f"Pembayaran paket {plan_code} berhasil. Fitur dan kuota paket baru sudah aktif."
            ),
            reference_type="invoice",
            reference_id=invoice_id,
        )

    async def payment_failed(self, *, company_id: UUID, invoice_id: UUID, plan_code: str) -> None:
        await self._notify(
            company_id=company_id,
            event_type="payment_failed",
            title="Pembayaran gagal",
            body=(
                f"Pembayaran paket {plan_code} gagal. "
                "Paket aktif tidak berubah; silakan ulangi checkout."
            ),
            reference_type="invoice",
            reference_id=invoice_id,
        )

    async def subscription_past_due(
        self,
        *,
        company_id: UUID,
        subscription_id: UUID,
        grace_period_ends_at: str,
    ) -> None:
        await self._notify(
            company_id=company_id,
            event_type="subscription_past_due",
            title="Langganan jatuh tempo",
            body=(
                "Perpanjangan langganan gagal. Semua fitur tetap aktif sampai "
                f"{grace_period_ends_at}."
            ),
            reference_type="subscription",
            reference_id=subscription_id,
        )

    async def subscription_downgraded(
        self, *, company_id: UUID, subscription_id: UUID, plan_code: str
    ) -> None:
        await self._notify(
            company_id=company_id,
            event_type="subscription_downgraded",
            title="Paket langganan diturunkan",
            body=(
                f"Paket perusahaan sekarang {plan_code}. "
                "Data yang melebihi kuota tetap tersimpan, tetapi pembuatan data "
                "baru dibatasi sampai kuota terpenuhi."
            ),
            reference_type="subscription",
            reference_id=subscription_id,
        )


class NullNotificationDispatcher:
    """No-op dispatcher used until the module 03 dispatcher is wired."""

    async def payment_succeeded(
        self, *, company_id: UUID, invoice_id: UUID, plan_code: str
    ) -> None:
        return None

    async def payment_failed(self, *, company_id: UUID, invoice_id: UUID, plan_code: str) -> None:
        return None

    async def subscription_past_due(
        self, *, company_id: UUID, subscription_id: UUID, grace_period_ends_at: str
    ) -> None:
        return None

    async def subscription_downgraded(
        self, *, company_id: UUID, subscription_id: UUID, plan_code: str
    ) -> None:
        return None


__all__ = [
    "CoreNotificationDispatcher",
    "NotificationDispatcher",
    "NullNotificationDispatcher",
]
