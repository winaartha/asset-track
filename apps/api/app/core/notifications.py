"""Notification dispatcher and channel abstraction (module 03, task 2.1).

Domain modules (``04``, ``06``, ``08``) emit a single :class:`NotificationEvent`
through :class:`NotificationDispatcher` instead of writing to the
``notifications`` table or calling SMTP directly. Channels are pluggable so a
future ``ExpoPushChannel`` can be added without touching callers.

Delivery rules:

- :class:`InAppChannel` inserts a row into ``notifications`` using the
  caller's session, inside the caller's transaction. It never commits.
- :class:`EmailChannel` sends through the async :class:`EmailAdapter`. When a
  FastAPI ``BackgroundTasks`` object is supplied, the SMTP call is queued and
  runs after the request (and therefore after the business transaction commits),
  so a transient SMTP failure can never roll back a domain write.
- Operational/billing email requires the active plan's ``email_alerts``
  entitlement (``Pro``/``Enterprise`` today). Mandatory authentication email
  (``NotificationCategory.AUTH``) bypasses the entitlement check for every tier.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum
from typing import Protocol, runtime_checkable
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession
from starlette.background import BackgroundTasks

from app.core.email import EmailAdapter
from app.core.quota import active_plan
from app.db.models import Notification


class NotificationCategory(StrEnum):
    """Whether an email is mandatory (all tiers) or gated by entitlement."""

    AUTH = "auth"
    OPERATIONAL = "operational"
    BILLING = "billing"


@dataclass(frozen=True, slots=True)
class NotificationEvent:
    """Channel-agnostic description of one notification.

    ``company_id``/``user_id`` target the in-app row. ``recipient_email``
    enables email delivery; when it is omitted only the in-app channel runs.
    Email subject/body default to ``title``/``body`` so callers rarely need the
    explicit overrides.
    """

    company_id: UUID
    type: str
    title: str
    body: str
    user_id: UUID | None = None
    reference_type: str | None = None
    reference_id: UUID | None = None
    recipient_email: str | None = None
    category: NotificationCategory = NotificationCategory.OPERATIONAL
    email_subject: str | None = None
    email_body_text: str | None = None
    email_body_html: str | None = None


@runtime_checkable
class NotificationChannel(Protocol):
    """A delivery mechanism invoked by :class:`NotificationDispatcher`."""

    async def send(
        self, event: NotificationEvent, session: AsyncSession
    ) -> bool:
        """Deliver ``event``; return whether the channel accepted it."""
        ...


class InAppChannel:
    """Persist an unread notification row for one user."""

    async def send(
        self, event: NotificationEvent, session: AsyncSession
    ) -> bool:
        if event.user_id is None:
            return False
        notification = Notification(
            company_id=event.company_id,
            user_id=event.user_id,
            type=event.type,
            title=event.title,
            body=event.body,
            reference_type=event.reference_type,
            reference_id=event.reference_id,
            is_read=False,
        )
        session.add(notification)
        # Flush (not commit) so the caller's transaction sees the row and can
        # still roll the whole domain operation back atomically.
        await session.flush()
        return True


class EmailChannel:
    """Send notification email through the async SMTP adapter."""

    def __init__(
        self,
        email: EmailAdapter | None = None,
        *,
        background_tasks: BackgroundTasks | None = None,
    ) -> None:
        self._email = email
        self._background_tasks = background_tasks

    @property
    def _adapter(self) -> EmailAdapter:
        if self._email is None:
            # Import lazily so constructing the dispatcher stays cheap and a
            # no-op/custom channel setup does not read settings.
            from app.core.email import get_email_adapter

            self._email = get_email_adapter()
        return self._email

    async def _entitled(self, event: NotificationEvent, session: AsyncSession) -> bool:
        if event.category == NotificationCategory.AUTH:
            return True
        plan = await active_plan(session, event.company_id)
        return bool(plan is not None and plan.email_alerts)

    async def _deliver(self, event: NotificationEvent) -> bool:
        if event.recipient_email is None:
            return False
        return await self._adapter.send_safe(
            event.recipient_email,
            event.email_subject or event.title,
            event.email_body_text or event.body,
            body_html=event.email_body_html,
        )

    async def send(
        self, event: NotificationEvent, session: AsyncSession
    ) -> bool:
        if event.recipient_email is None:
            return False
        if not await self._entitled(event, session):
            return False
        if self._background_tasks is not None:
            # FastAPI runs background tasks after the response; the tenant
            # session transaction has committed by then.
            self._background_tasks.add_task(self._deliver, event)
        else:
            # No request context (e.g. a script or worker): deliver inline.
            await self._deliver(event)
        return True


@dataclass(frozen=True, slots=True)
class DispatchResult:
    """Outcome of a single :meth:`NotificationDispatcher.dispatch` call."""

    in_app: bool = False
    email: bool = False


class NotificationDispatcher:
    """Fan an event out to every configured :class:`NotificationChannel`.

    Typical FastAPI usage inside a tenant-scoped endpoint::

        dispatcher = NotificationDispatcher(
            session, email=email_adapter, background_tasks=background_tasks
        )
        await dispatcher.dispatch(event)
    """

    def __init__(
        self,
        session: AsyncSession,
        *,
        email: EmailAdapter | None = None,
        background_tasks: BackgroundTasks | None = None,
        channels: tuple[NotificationChannel, ...] | None = None,
    ) -> None:
        self._session = session
        self._channels: tuple[NotificationChannel, ...] = (
            tuple(channels)
            if channels is not None
            else (
                InAppChannel(),
                EmailChannel(email, background_tasks=background_tasks),
            )
        )

    @property
    def channels(self) -> tuple[NotificationChannel, ...]:
        return self._channels

    async def dispatch(self, event: NotificationEvent) -> DispatchResult:
        in_app = False
        email = False
        for channel in self._channels:
            delivered = await channel.send(event, self._session)
            if isinstance(channel, InAppChannel):
                in_app = delivered
            elif isinstance(channel, EmailChannel):
                email = delivered
        return DispatchResult(in_app=in_app, email=email)


__all__ = [
    "DispatchResult",
    "EmailChannel",
    "InAppChannel",
    "NotificationCategory",
    "NotificationChannel",
    "NotificationDispatcher",
    "NotificationEvent",
]
