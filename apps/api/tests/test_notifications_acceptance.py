"""Acceptance tests for module 03 (task 4.1).

The suite proves the guarantees issue #57 asks for:

1. ``NotificationDispatcher`` persists an In-App row that the notifications API
   exposes immediately (list, unread-count, mark-read).
2. The API never lets one user or tenant read/update another user's inbox,
   including ``mark-read``, ``mark-all-read`` and ``unread-count``.
3. PostgreSQL RLS isolates the ``notifications`` table itself as the runtime
   ``app_user`` role, not only through application-level filters.
4. Operational email honours the ``email_alerts`` entitlement: Free keeps it
   suppressed while Pro/Enterprise queue it; mandatory authentication email
   bypasses the entitlement on every tier.

The HTTP tests reuse the live scratch database from ``tests/conftest.py``. The
RLS test additionally connects as the runtime role because the FastAPI harness
intentionally runs as the owner role, which bypasses row-level security.
"""

from __future__ import annotations

import os
import re
from datetime import datetime
from uuid import UUID, uuid4

import pytest
from sqlalchemy import select, text, update
from sqlalchemy.engine import make_url
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.notifications import (
    DispatchResult,
    NotificationCategory,
    NotificationDispatcher,
    NotificationEvent,
)
from app.db.models import Notification, Subscription, SubscriptionPlan, UserRole
from tests.support import (
    API,
    FakeEmailAdapter,
    bearer,
    create_notification,
    create_user,
    register_owner,
    unique_email,
)

NOTIFICATIONS = f"{API}/notifications"


# --------------------------------------------------------------------------- #
# Helpers
# --------------------------------------------------------------------------- #


def _user_ids(login_body: dict) -> tuple[UUID, UUID]:
    return UUID(login_body["user"]["company_id"]), UUID(login_body["user"]["id"])


async def _set_company_context(session: AsyncSession, company_id: UUID) -> None:
    await session.execute(
        text("SELECT set_config('app.current_company_id', :company_id, true)"),
        {"company_id": str(company_id)},
    )


async def _do_dispatch(
    harness,
    *,
    company_id: UUID,
    event: NotificationEvent,
    adapter: FakeEmailAdapter,
) -> DispatchResult:
    """Run the real dispatcher inside one tenant-scoped transaction."""
    async with harness.maker() as session:
        async with session.begin():
            await _set_company_context(session, company_id)
            dispatcher = NotificationDispatcher(session, email=adapter)
            return await dispatcher.dispatch(event)


async def _switch_plan(harness, *, company_id: UUID, code: str) -> None:
    """Point the tenant's active subscription at another seeded plan."""
    async with harness.maker() as session:
        plan = await session.scalar(select(SubscriptionPlan).where(SubscriptionPlan.code == code))
        assert plan is not None, f"plan {code!r} is not seeded"
        subscription = await session.scalar(
            select(Subscription)
            .where(Subscription.company_id == company_id)
            .order_by(Subscription.created_at.desc())
            .limit(1)
        )
        assert subscription is not None
        subscription.plan_id = plan.id
        await session.commit()


async def _stored_state(harness, notification_id: UUID) -> tuple[bool, datetime | None]:
    async with harness.maker() as session:
        row = await session.get(Notification, notification_id)
        assert row is not None
        return row.is_read, row.read_at


def _operational_event(
    *, company_id: UUID, user_id: UUID, recipient_email: str | None
) -> NotificationEvent:
    return NotificationEvent(
        company_id=company_id,
        user_id=user_id,
        type="borrowing_request",
        title="Permintaan peminjaman baru",
        body="Jakarta Office meminta 2 laptop dari Bali Office.",
        reference_type="borrowing_request",
        reference_id=uuid4(),
        recipient_email=recipient_email,
    )


async def _register_two_tenants(harness) -> tuple[dict, dict]:
    _payload_a, owner_a = await register_owner(harness)
    _payload_b, owner_b = await register_owner(
        harness,
        email=unique_email("owner-b"),
        company_name="PT Lain",
        office_code="MAIN",
    )
    return owner_a, owner_b


# --------------------------------------------------------------------------- #
# Dispatcher -> API
# --------------------------------------------------------------------------- #


async def test_dispatcher_writes_an_unread_row_visible_through_the_api(
    app_harness,
) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id, owner_id = _user_ids(owner)
    event = _operational_event(company_id=company_id, user_id=owner_id, recipient_email=None)

    result = await _do_dispatch(
        harness, company_id=company_id, event=event, adapter=FakeEmailAdapter()
    )

    assert result.in_app is True
    assert result.email is False

    listing = await harness.client.get(NOTIFICATIONS, headers=bearer(owner))
    assert listing.status_code == 200, listing.text
    body = listing.json()
    assert body["total"] == 1
    item = body["items"][0]
    assert item["title"] == event.title
    assert item["type"] == "borrowing_request"
    assert item["reference_type"] == "borrowing_request"
    assert item["reference_id"] == str(event.reference_id)
    assert item["is_read"] is False

    unread = await harness.client.get(f"{NOTIFICATIONS}/unread-count", headers=bearer(owner))
    assert unread.json() == {"unread_count": 1}

    marked = await harness.client.patch(f"{NOTIFICATIONS}/{item['id']}/read", headers=bearer(owner))
    assert marked.status_code == 200, marked.text
    assert marked.json()["is_read"] is True
    assert marked.json()["read_at"] is not None

    unread = await harness.client.get(f"{NOTIFICATIONS}/unread-count", headers=bearer(owner))
    assert unread.json() == {"unread_count": 0}


# --------------------------------------------------------------------------- #
# User / tenant isolation at the API layer
# --------------------------------------------------------------------------- #


async def test_mark_read_rejects_another_users_notification(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id, owner_id = _user_ids(owner)
    teammate = await create_user(harness.maker, company_id=company_id, role=UserRole.COMPANY_ADMIN)
    foreign = await create_notification(
        harness.maker,
        company_id=company_id,
        user_id=teammate.id,
        title="Milik rekan satu kantor",
    )

    response = await harness.client.patch(
        f"{NOTIFICATIONS}/{foreign.id}/read", headers=bearer(owner)
    )

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "NOTIFICATION_NOT_FOUND"
    assert await _stored_state(harness, foreign.id) == (False, None)

    # The owner's own inbox stays untouched.
    listing = await harness.client.get(NOTIFICATIONS, headers=bearer(owner))
    assert listing.json()["total"] == 0


async def test_mark_read_rejects_another_tenants_notification(app_harness) -> None:
    harness = app_harness
    owner_a, owner_b = await _register_two_tenants(harness)
    company_b, owner_b_id = _user_ids(owner_b)
    foreign = await create_notification(
        harness.maker,
        company_id=company_b,
        user_id=owner_b_id,
        title="Milik tenant lain",
    )

    response = await harness.client.patch(
        f"{NOTIFICATIONS}/{foreign.id}/read", headers=bearer(owner_a)
    )

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "NOTIFICATION_NOT_FOUND"
    assert await _stored_state(harness, foreign.id) == (False, None)


async def test_mark_read_requires_authentication(app_harness) -> None:
    response = await app_harness.client.patch(f"{NOTIFICATIONS}/{uuid4()}/read")

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "MISSING_TOKEN"


async def test_unread_count_ignores_other_users_and_tenants(app_harness) -> None:
    harness = app_harness
    owner_a, owner_b = await _register_two_tenants(harness)
    company_a, owner_a_id = _user_ids(owner_a)
    company_b, owner_b_id = _user_ids(owner_b)
    teammate = await create_user(harness.maker, company_id=company_a, role=UserRole.COMPANY_ADMIN)

    await create_notification(
        harness.maker, company_id=company_a, user_id=owner_a_id, title="Milik A"
    )
    await create_notification(
        harness.maker,
        company_id=company_a,
        user_id=teammate.id,
        title="Milik rekan",
    )
    await create_notification(
        harness.maker, company_id=company_b, user_id=owner_b_id, title="Milik B"
    )

    response = await harness.client.get(f"{NOTIFICATIONS}/unread-count", headers=bearer(owner_a))

    assert response.status_code == 200
    assert response.json() == {"unread_count": 1}


async def test_mark_all_read_only_touches_the_current_users_inbox(
    app_harness,
) -> None:
    harness = app_harness
    owner_a, owner_b = await _register_two_tenants(harness)
    company_a, owner_a_id = _user_ids(owner_a)
    company_b, owner_b_id = _user_ids(owner_b)
    teammate = await create_user(harness.maker, company_id=company_a, role=UserRole.COMPANY_ADMIN)

    own = [
        await create_notification(
            harness.maker, company_id=company_a, user_id=owner_a_id, title="A-1"
        ),
        await create_notification(
            harness.maker, company_id=company_a, user_id=owner_a_id, title="A-2"
        ),
    ]
    colleague = await create_notification(
        harness.maker, company_id=company_a, user_id=teammate.id, title="Rekan"
    )
    foreign = await create_notification(
        harness.maker, company_id=company_b, user_id=owner_b_id, title="B"
    )

    response = await harness.client.post(f"{NOTIFICATIONS}/read-all", headers=bearer(owner_a))

    assert response.status_code == 200, response.text
    assert response.json() == {"updated": 2}
    for row in own:
        is_read, read_at = await _stored_state(harness, row.id)
        assert is_read is True
        assert read_at is not None
    assert (await _stored_state(harness, colleague.id)) == (False, None)
    assert (await _stored_state(harness, foreign.id)) == (False, None)

    unread = await harness.client.get(f"{NOTIFICATIONS}/unread-count", headers=bearer(owner_a))
    assert unread.json() == {"unread_count": 0}


# --------------------------------------------------------------------------- #
# PostgreSQL RLS on the notifications table
# --------------------------------------------------------------------------- #


def _runtime_url_for(database: str | None) -> str:
    raw = os.environ["TEST_DATABASE_URL"]
    parsed = make_url(raw)
    if parsed.drivername.startswith(("postgresql", "postgresql+psycopg")):
        parsed = parsed.set(drivername="postgresql+asyncpg")
    return parsed.set(database=database).render_as_string(hide_password=False)


async def _grant_runtime_role(engine: AsyncEngine, role: str) -> None:
    assert re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", role)
    async with engine.begin() as conn:
        await conn.execute(text(f'GRANT USAGE ON SCHEMA public TO "{role}"'))
        await conn.execute(
            text(f'GRANT SELECT, INSERT, UPDATE, DELETE ON notifications TO "{role}"')
        )


@pytest.mark.skipif(
    not os.getenv("TEST_DATABASE_URL"),
    reason="TEST_DATABASE_URL not set; cannot connect as the RLS runtime role",
)
async def test_notifications_are_isolated_by_postgres_rls(app_harness) -> None:
    harness = app_harness
    owner_a, owner_b = await _register_two_tenants(harness)
    company_a, owner_a_id = _user_ids(owner_a)
    company_b, owner_b_id = _user_ids(owner_b)

    own_row = await create_notification(
        harness.maker, company_id=company_a, user_id=owner_a_id, title="Milik A"
    )
    foreign_row = await create_notification(
        harness.maker, company_id=company_b, user_id=owner_b_id, title="Milik B"
    )

    owner_engine: AsyncEngine = harness.maker.kw["bind"]
    runtime_url = _runtime_url_for(owner_engine.url.database)
    role = make_url(runtime_url).username
    assert role
    await _grant_runtime_role(owner_engine, role)

    runtime_engine = create_async_engine(runtime_url)
    runtime_sessions = async_sessionmaker(
        bind=runtime_engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )
    try:
        async with runtime_sessions() as session:
            async with session.begin():
                await _set_company_context(session, company_a)
                visible = (await session.scalars(select(Notification))).all()
                assert {row.id for row in visible} == {own_row.id}
                assert await session.get(Notification, foreign_row.id) is None
                blocked = await session.execute(
                    update(Notification)
                    .where(Notification.id == foreign_row.id)
                    .values(title="hijacked")
                )
                assert blocked.rowcount == 0

        # Without tenant context PostgreSQL exposes no rows at all.
        async with runtime_sessions() as session:
            async with session.begin():
                assert (await session.scalars(select(Notification))).all() == []

        # A cross-tenant write is rejected by the WITH CHECK policy.
        with pytest.raises(DBAPIError, match="row-level security"):
            async with runtime_sessions() as session:
                async with session.begin():
                    await _set_company_context(session, company_a)
                    session.add(
                        Notification(
                            company_id=company_b,
                            user_id=owner_b_id,
                            type="asset",
                            title="Tidak boleh",
                            body="Lintas tenant",
                        )
                    )
                    await session.flush()

        # The audited bypass context is the only cross-tenant view.
        async with runtime_sessions() as session:
            async with session.begin():
                await session.execute(text("SELECT set_config('app.bypass_rls', 'on', true)"))
                bypass = (await session.scalars(select(Notification))).all()
                assert {row.id for row in bypass} >= {own_row.id, foreign_row.id}
    finally:
        await runtime_engine.dispose()


# --------------------------------------------------------------------------- #
# email_alerts entitlement
# --------------------------------------------------------------------------- #


async def test_free_tier_keeps_the_operational_email_suppressed(
    app_harness,
) -> None:
    harness = app_harness
    payload, owner = await register_owner(harness)
    company_id, owner_id = _user_ids(owner)

    adapter = FakeEmailAdapter()
    event = _operational_event(
        company_id=company_id, user_id=owner_id, recipient_email=payload["email"]
    )
    result = await _do_dispatch(harness, company_id=company_id, event=event, adapter=adapter)

    assert result.in_app is True
    assert result.email is False
    assert adapter.sent == []

    # The notification itself is still delivered In-App.
    listing = await harness.client.get(NOTIFICATIONS, headers=bearer(owner))
    assert listing.json()["total"] == 1


@pytest.mark.parametrize("plan_code", ["pro", "enterprise"])
async def test_paid_tier_sends_the_operational_email(app_harness, plan_code: str) -> None:
    harness = app_harness
    payload, owner = await register_owner(harness)
    company_id, owner_id = _user_ids(owner)
    await _switch_plan(harness, company_id=company_id, code=plan_code)

    adapter = FakeEmailAdapter()
    event = _operational_event(
        company_id=company_id, user_id=owner_id, recipient_email=payload["email"]
    )
    result = await _do_dispatch(harness, company_id=company_id, event=event, adapter=adapter)

    assert result.in_app is True
    assert result.email is True
    assert len(adapter.sent) == 1
    assert adapter.sent[0]["to"] == payload["email"]
    assert adapter.sent[0]["subject"] == event.title


async def test_authentication_email_bypasses_the_entitlement_on_free(
    app_harness,
) -> None:
    harness = app_harness
    payload, owner = await register_owner(harness)
    company_id, _owner_id = _user_ids(owner)

    adapter = FakeEmailAdapter()
    event = NotificationEvent(
        company_id=company_id,
        type="email_verification",
        title="Verifikasi email",
        body="Token verifikasi email.",
        recipient_email=payload["email"],
        category=NotificationCategory.AUTH,
    )
    result = await _do_dispatch(harness, company_id=company_id, event=event, adapter=adapter)

    assert result.in_app is False
    assert result.email is True
    assert len(adapter.sent) == 1
    assert adapter.sent[0]["subject"] == "Verifikasi email"
