"""Unit tests for the notification dispatcher (module 03, task 2.1).

These tests use a lightweight fake session and email adapter so no database or
SMTP server is required. The ``notifications`` table migration is tracked
separately in task 1.1.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from types import SimpleNamespace

import pytest
from fastapi import BackgroundTasks

from app.core import notifications as notifications_module
from app.core.notifications import (
    EmailChannel,
    InAppChannel,
    NotificationCategory,
    NotificationDispatcher,
    NotificationEvent,
)
from app.db.models import Notification


class FakeSession:
    def __init__(self) -> None:
        self.added: list[object] = []
        self.flushed = False

    def add(self, obj: object) -> None:
        self.added.append(obj)

    async def flush(self) -> None:
        self.flushed = True


@dataclass
class FakeEmailAdapter:
    sent: list[dict[str, str]] = field(default_factory=list)

    async def send_safe(
        self,
        to: str,
        subject: str,
        body_text: str,
        *,
        body_html: str | None = None,
    ) -> bool:
        self.sent.append(
            {
                "to": to,
                "subject": subject,
                "text": body_text,
                "html": body_html or "",
            }
        )
        return True


def make_event(**overrides) -> NotificationEvent:
    values = {
        "company_id": uuid.uuid4(),
        "user_id": uuid.uuid4(),
        "type": "borrowing_request",
        "title": "Permintaan peminjaman baru",
        "body": "Ada permintaan peminjaman yang menunggu persetujuan.",
        "reference_type": "borrowing_request",
        "reference_id": uuid.uuid4(),
        "recipient_email": "admin@example.com",
    }
    values.update(overrides)
    return NotificationEvent(**values)


def plan_with_email_alerts(enabled: bool) -> SimpleNamespace:
    return SimpleNamespace(email_alerts=enabled)


async def test_in_app_channel_inserts_unread_notification() -> None:
    session = FakeSession()
    event = make_event()

    accepted = await InAppChannel().send(event, session)

    assert accepted is True
    assert session.flushed is True
    assert len(session.added) == 1
    row = session.added[0]
    assert isinstance(row, Notification)
    assert row.company_id == event.company_id
    assert row.user_id == event.user_id
    assert row.type == event.type
    assert row.title == event.title
    assert row.body == event.body
    assert row.reference_type == event.reference_type
    assert row.reference_id == event.reference_id
    assert row.is_read is False
    assert row.read_at is None


async def test_in_app_channel_skips_event_without_user() -> None:
    session = FakeSession()

    accepted = await InAppChannel().send(make_event(user_id=None), session)

    assert accepted is False
    assert session.added == []


@pytest.mark.parametrize("email_alerts", [True, False])
async def test_email_channel_respects_email_alerts_entitlement(
    monkeypatch, email_alerts: bool
) -> None:
    async def fake_active_plan(_session, _company_id):
        return plan_with_email_alerts(email_alerts)

    monkeypatch.setattr(notifications_module, "active_plan", fake_active_plan)
    adapter = FakeEmailAdapter()
    session = FakeSession()

    accepted = await EmailChannel(adapter).send(make_event(), session)

    assert accepted is email_alerts
    assert len(adapter.sent) == (1 if email_alerts else 0)
    if email_alerts:
        assert adapter.sent[0]["to"] == "admin@example.com"
        assert adapter.sent[0]["subject"] == "Permintaan peminjaman baru"


async def test_auth_email_bypasses_entitlement_for_free_tier(monkeypatch) -> None:
    async def fake_active_plan(_session, _company_id):
        return plan_with_email_alerts(False)

    monkeypatch.setattr(notifications_module, "active_plan", fake_active_plan)
    adapter = FakeEmailAdapter()

    accepted = await EmailChannel(adapter).send(
        make_event(
            type="email_verification",
            category=NotificationCategory.AUTH,
            title="Verifikasi email",
            body="Token verifikasi.",
        ),
        FakeSession(),
    )

    assert accepted is True
    assert len(adapter.sent) == 1
    assert adapter.sent[0]["subject"] == "Verifikasi email"


async def test_email_channel_skips_without_recipient(monkeypatch) -> None:
    async def fake_active_plan(_session, _company_id):
        return plan_with_email_alerts(True)

    monkeypatch.setattr(notifications_module, "active_plan", fake_active_plan)
    adapter = FakeEmailAdapter()

    accepted = await EmailChannel(adapter).send(
        make_event(recipient_email=None), FakeSession()
    )

    assert accepted is False
    assert adapter.sent == []


async def test_email_channel_queues_background_task(monkeypatch) -> None:
    async def fake_active_plan(_session, _company_id):
        return plan_with_email_alerts(True)

    monkeypatch.setattr(notifications_module, "active_plan", fake_active_plan)
    adapter = FakeEmailAdapter()
    background = BackgroundTasks()

    accepted = await EmailChannel(adapter, background_tasks=background).send(
        make_event(), FakeSession()
    )

    assert accepted is True
    assert adapter.sent == []
    await background()
    assert len(adapter.sent) == 1


async def test_dispatcher_fans_out_to_in_app_and_email(monkeypatch) -> None:
    async def fake_active_plan(_session, _company_id):
        return plan_with_email_alerts(True)

    monkeypatch.setattr(notifications_module, "active_plan", fake_active_plan)
    adapter = FakeEmailAdapter()
    session = FakeSession()
    dispatcher = NotificationDispatcher(session, email=adapter)

    result = await dispatcher.dispatch(make_event())

    assert result.in_app is True
    assert result.email is True
    assert len(session.added) == 1
    assert len(adapter.sent) == 1


async def test_dispatcher_accepts_custom_channels() -> None:
    class CustomChannel:
        def __init__(self) -> None:
            self.events: list[NotificationEvent] = []

        async def send(self, event, session) -> bool:
            self.events.append(event)
            return True

    custom = CustomChannel()
    dispatcher = NotificationDispatcher(
        FakeSession(), channels=(custom,)
    )

    result = await dispatcher.dispatch(make_event())

    assert result.in_app is False
    assert result.email is False
    assert len(custom.events) == 1
