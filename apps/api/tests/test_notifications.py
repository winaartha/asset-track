"""Integration tests for ``/api/v1/notifications`` (module 03, task 2.2)."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from sqlalchemy import select

from app.db.models import Notification, UserRole
from tests.support import (
    API,
    bearer,
    create_notification,
    create_user,
    register_owner,
    unique_email,
)

NOTIFICATIONS = f"{API}/notifications"


def _user_ids(login_body: dict) -> tuple[UUID, UUID]:
    return UUID(login_body["user"]["company_id"]), UUID(login_body["user"]["id"])


async def _notification_state(harness, notification_id: UUID) -> tuple[bool, datetime | None]:
    async with harness.maker() as session:
        notification = await session.get(Notification, notification_id)
        assert notification is not None
        return notification.is_read, notification.read_at


async def test_list_returns_only_the_current_users_notifications(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id, owner_id = _user_ids(owner)

    now = datetime.now(UTC)
    await create_notification(
        harness.maker,
        company_id=company_id,
        user_id=owner_id,
        title="Tertua",
        created_at=now - timedelta(minutes=3),
    )
    middle = await create_notification(
        harness.maker,
        company_id=company_id,
        user_id=owner_id,
        title="Tengah",
        created_at=now - timedelta(minutes=2),
    )
    await create_notification(
        harness.maker,
        company_id=company_id,
        user_id=owner_id,
        title="Terbaru",
        created_at=now - timedelta(minutes=1),
        is_read=True,
        reference_type="borrowing_request",
        reference_id=uuid4(),
    )

    # Same company, different recipient.
    colleague_id = (
        await create_user(
            harness.maker,
            company_id=company_id,
            role=UserRole.COMPANY_ADMIN,
            email=unique_email("colleague"),
        )
    ).id
    await create_notification(
        harness.maker, company_id=company_id, user_id=colleague_id, title="Milik rekan"
    )

    # Different tenant entirely.
    _payload_b, owner_b = await register_owner(
        harness, email=unique_email("owner-b"), company_name="PT Lain", office_code="MAIN"
    )
    company_b, owner_b_id = _user_ids(owner_b)
    await create_notification(
        harness.maker, company_id=company_b, user_id=owner_b_id, title="Milik tenant lain"
    )

    response = await harness.client.get(NOTIFICATIONS, headers=bearer(owner))

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["total"] == 3
    assert body["limit"] == 20
    assert body["offset"] == 0
    assert [item["title"] for item in body["items"]] == ["Terbaru", "Tengah", "Tertua"]
    assert all("company_id" not in item and "user_id" not in item for item in body["items"])

    unread = await harness.client.get(
        NOTIFICATIONS, params={"is_read": "false"}, headers=bearer(owner)
    )
    assert unread.status_code == 200, unread.text
    assert unread.json()["total"] == 2
    assert all(item["is_read"] is False for item in unread.json()["items"])

    page = await harness.client.get(
        NOTIFICATIONS, params={"limit": 1, "offset": 1}, headers=bearer(owner)
    )
    assert page.status_code == 200, page.text
    assert page.json()["total"] == 3
    assert [item["id"] for item in page.json()["items"]] == [str(middle.id)]


async def test_list_rejects_a_page_size_above_the_cap(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)

    response = await harness.client.get(
        NOTIFICATIONS, params={"limit": 101}, headers=bearer(owner)
    )

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


async def test_unread_count_tracks_the_current_users_badge(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id, owner_id = _user_ids(owner)

    first = await create_notification(harness.maker, company_id=company_id, user_id=owner_id)
    await create_notification(harness.maker, company_id=company_id, user_id=owner_id)
    await create_notification(
        harness.maker, company_id=company_id, user_id=owner_id, is_read=True
    )
    colleague = await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.COMPANY_ADMIN,
        email=unique_email("colleague"),
    )
    await create_notification(
        harness.maker, company_id=company_id, user_id=colleague.id, title="Milik rekan"
    )

    response = await harness.client.get(
        f"{NOTIFICATIONS}/unread-count", headers=bearer(owner)
    )

    assert response.status_code == 200, response.text
    assert response.json() == {"unread_count": 2}

    await harness.client.patch(
        f"{NOTIFICATIONS}/{first.id}/read", headers=bearer(owner)
    )
    response = await harness.client.get(
        f"{NOTIFICATIONS}/unread-count", headers=bearer(owner)
    )
    assert response.json() == {"unread_count": 1}


async def test_mark_read_updates_own_notification_idempotently(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id, owner_id = _user_ids(owner)

    notification = await create_notification(
        harness.maker,
        company_id=company_id,
        user_id=owner_id,
        title="Pinjam aset",
        reference_type="borrowing_request",
        reference_id=uuid4(),
    )

    response = await harness.client.patch(
        f"{NOTIFICATIONS}/{notification.id}/read", headers=bearer(owner)
    )

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["id"] == str(notification.id)
    assert body["is_read"] is True
    assert body["read_at"] is not None
    first_read_at = body["read_at"]

    is_read, read_at = await _notification_state(harness, notification.id)
    assert is_read is True
    assert read_at is not None

    # Repeating the action is harmless and does not move `read_at`.
    again = await harness.client.patch(
        f"{NOTIFICATIONS}/{notification.id}/read", headers=bearer(owner)
    )
    assert again.status_code == 200, again.text
    assert again.json()["read_at"] == first_read_at


async def test_mark_read_cannot_touch_another_users_notification(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id, _owner_id = _user_ids(owner)

    colleague = await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.COMPANY_ADMIN,
        email=unique_email("colleague"),
    )
    foreign = await create_notification(
        harness.maker,
        company_id=company_id,
        user_id=colleague.id,
        title="Milik rekan",
    )

    response = await harness.client.patch(
        f"{NOTIFICATIONS}/{foreign.id}/read", headers=bearer(owner)
    )

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "NOTIFICATION_NOT_FOUND"
    is_read, read_at = await _notification_state(harness, foreign.id)
    assert is_read is False
    assert read_at is None

    missing = await harness.client.patch(
        f"{NOTIFICATIONS}/{uuid4()}/read", headers=bearer(owner)
    )
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "NOTIFICATION_NOT_FOUND"


async def test_mark_all_read_only_touches_the_current_users_inbox(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id, owner_id = _user_ids(owner)

    await create_notification(harness.maker, company_id=company_id, user_id=owner_id)
    await create_notification(harness.maker, company_id=company_id, user_id=owner_id)
    await create_notification(
        harness.maker, company_id=company_id, user_id=owner_id, is_read=True
    )

    colleague = await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.COMPANY_ADMIN,
        email=unique_email("colleague"),
    )
    colleague_notification = await create_notification(
        harness.maker,
        company_id=company_id,
        user_id=colleague.id,
        title="Milik rekan",
    )

    _payload_b, owner_b = await register_owner(
        harness, email=unique_email("owner-b"), company_name="PT Lain", office_code="MAIN"
    )
    company_b, owner_b_id = _user_ids(owner_b)
    tenant_b_notification = await create_notification(
        harness.maker, company_id=company_b, user_id=owner_b_id, title="Tenant lain"
    )

    response = await harness.client.post(
        f"{NOTIFICATIONS}/read-all", headers=bearer(owner)
    )

    assert response.status_code == 200, response.text
    assert response.json() == {"updated": 2}

    async with harness.maker() as session:
        own = (
            await session.scalars(
                select(Notification).where(Notification.user_id == owner_id)
            )
        ).all()
    assert all(notification.is_read for notification in own)
    assert all(notification.read_at is not None for notification in own)

    is_read, _ = await _notification_state(harness, colleague_notification.id)
    assert is_read is False
    is_read, _ = await _notification_state(harness, tenant_b_notification.id)
    assert is_read is False

    again = await harness.client.post(
        f"{NOTIFICATIONS}/read-all", headers=bearer(owner)
    )
    assert again.status_code == 200, again.text
    assert again.json() == {"updated": 0}


async def test_notifications_require_authentication(app_harness) -> None:
    harness = app_harness

    listing = await harness.client.get(NOTIFICATIONS)
    count = await harness.client.get(f"{NOTIFICATIONS}/unread-count")
    mark_all = await harness.client.post(f"{NOTIFICATIONS}/read-all")

    for response in (listing, count, mark_all):
        assert response.status_code == 401
        assert response.json()["error"]["code"] == "MISSING_TOKEN"
