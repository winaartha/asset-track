"""Notification seam for billing events (module 04, Wave 1).

Module ``03`` owns the in-app inbox. Until its dispatcher lands, billing calls
this interface through :class:`NullNotificationDispatcher`, which intentionally
does nothing. Part B swaps in the real implementation without touching the
billing state machine.
"""

from __future__ import annotations

from typing import Protocol
from uuid import UUID


class NotificationDispatcher(Protocol):
    """Events the billing module emits; implemented by module 03 in Part B."""

    async def payment_succeeded(
        self, *, company_id: UUID, invoice_id: UUID, plan_code: str
    ) -> None:
        ...  # pragma: no cover - protocol definition only

    async def payment_failed(
        self, *, company_id: UUID, invoice_id: UUID, plan_code: str
    ) -> None:
        ...  # pragma: no cover - protocol definition only

    async def subscription_past_due(
        self, *, company_id: UUID, subscription_id: UUID, grace_period_ends_at: str
    ) -> None:
        ...  # pragma: no cover - protocol definition only

    async def subscription_downgraded(
        self, *, company_id: UUID, subscription_id: UUID, plan_code: str
    ) -> None:
        ...  # pragma: no cover - protocol definition only


class NullNotificationDispatcher:
    """No-op dispatcher used until the module 03 dispatcher is wired."""

    async def payment_succeeded(
        self, *, company_id: UUID, invoice_id: UUID, plan_code: str
    ) -> None:
        return None

    async def payment_failed(
        self, *, company_id: UUID, invoice_id: UUID, plan_code: str
    ) -> None:
        return None

    async def subscription_past_due(
        self, *, company_id: UUID, subscription_id: UUID, grace_period_ends_at: str
    ) -> None:
        return None

    async def subscription_downgraded(
        self, *, company_id: UUID, subscription_id: UUID, plan_code: str
    ) -> None:
        return None


__all__ = ["NotificationDispatcher", "NullNotificationDispatcher"]
