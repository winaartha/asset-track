"""Live PostgreSQL integration tests for tenant RLS (task 4.1).

The suite talks to a real PostgreSQL server through two roles:

- ``TEST_DATABASE_URL`` — runtime role (``app_user``, ``NOSUPERUSER`` /
  ``NOBYPASSRLS``), the same identity FastAPI uses;
- ``TEST_MIGRATION_DATABASE_URL`` — owner/superuser role, used only to create
  and seed the throwaway ``rls_test_items`` table.

Tests are skipped when the variables are absent so the default ``pytest`` run
stays database-free. When present, they prove the acceptance scenarios of task
4.1:

1. a tenant session sees only its own rows, and a known id from another company
   is invisible and not updatable;
2. sequential requests reusing one pooled connection do not inherit the
   previous tenant context (``set_config(..., is_local => true)`` is reverted at
   ``COMMIT``);
3. the runtime connection really is ``app_user`` without ``SUPERUSER`` /
   ``BYPASSRLS``, and the demo table has ``ENABLE`` + ``FORCE ROW LEVEL
   SECURITY``;
4. ``bypass_rls_session()`` is explicitly cross-tenant, while a transaction
   without context sees nothing and cannot write.

The helpers under test are the production ones (``app.core.database``); only
the session factory is rebound to the test engine, so the real ``set_config``
and transaction lifecycle are exercised.

Run from ``apps/api`` (PowerShell, values from the repo ``.env``):

    $env:TEST_DATABASE_URL=$env:DATABASE_URL
    $env:TEST_MIGRATION_DATABASE_URL=$env:MIGRATION_DATABASE_URL
    .venv\\Scripts\\python -m pytest tests/test_rls_integration.py -v

``psycopg``/plain ``postgresql://`` URLs are accepted and rewritten to asyncpg.
"""

from __future__ import annotations

import os
import re
import uuid
from collections.abc import AsyncIterator

import pytest
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core import database as db

pytestmark = pytest.mark.skipif(
    not os.getenv("TEST_DATABASE_URL"),
    reason="TEST_DATABASE_URL not set; skipping live RLS integration tests",
)

COMPANY_A = uuid.UUID("11111111-1111-1111-1111-111111111111")
COMPANY_B = uuid.UUID("22222222-2222-2222-2222-222222222222")
ROW_A_ID = uuid.UUID("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa")
ROW_B_ID = uuid.UUID("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb")


def _async_url(url: str) -> str:
    """Return an asyncpg URL, accepting the sync URL used by Alembic."""
    parsed = make_url(url)
    if parsed.drivername == "postgresql" or parsed.drivername.startswith(
        ("postgresql+psycopg", "postgresql+pg8000")
    ):
        parsed = parsed.set(drivername="postgresql+asyncpg")
    return parsed.render_as_string(hide_password=False)


def _runtime_role() -> str:
    """Username the runtime URL connects as (the role RLS must apply to)."""
    role = make_url(_async_url(os.environ["TEST_DATABASE_URL"])).username
    assert role, "TEST_DATABASE_URL must include a username"
    assert re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", role), f"unexpected role name: {role!r}"
    return role


@pytest.fixture
async def runtime_url() -> str:
    return _async_url(os.environ["TEST_DATABASE_URL"])


@pytest.fixture
async def owner_url() -> str:
    url = os.getenv("TEST_MIGRATION_DATABASE_URL")
    if not url:
        pytest.skip("TEST_MIGRATION_DATABASE_URL not set; cannot create the demo table")
    return _async_url(url)


@pytest.fixture(autouse=True)
async def demo_table(owner_url: str) -> AsyncIterator[None]:
    """Create an RLS-protected table and seed one row per company as the owner.

    ``app_user`` cannot create tables (correctly), so DDL runs through the owner
    role. Privileges are granted explicitly so the fixture also works on a
    database that was not bootstrapped by ``docker/postgres/init/00-roles.sql``.
    """
    role = _runtime_role()
    engine = create_async_engine(owner_url)
    try:
        async with engine.begin() as conn:
            await conn.execute(text("DROP TABLE IF EXISTS rls_test_items"))
            await conn.execute(
                text(
                    """
                    CREATE TABLE rls_test_items (
                        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
                        company_id uuid NOT NULL,
                        name text NOT NULL
                    )
                    """
                )
            )
            await conn.execute(text("ALTER TABLE rls_test_items ENABLE ROW LEVEL SECURITY"))
            await conn.execute(text("ALTER TABLE rls_test_items FORCE ROW LEVEL SECURITY"))
            await conn.execute(text(f'GRANT USAGE ON SCHEMA public TO "{role}"'))
            await conn.execute(
                text(
                    f'GRANT SELECT, INSERT, UPDATE, DELETE ON rls_test_items TO "{role}"'
                )
            )
            # Same policy expression the runtime contract exposes, so the test
            # cannot drift from `RLS_POLICY_EXPRESSION`.
            await conn.execute(
                text(
                    f"""
                    CREATE POLICY tenant_isolation_policy ON rls_test_items
                    USING ({db.RLS_POLICY_EXPRESSION})
                    WITH CHECK ({db.RLS_POLICY_EXPRESSION})
                    """
                )
            )
            # Owner/superuser bypasses RLS, so the seed does not need a setting.
            await conn.execute(
                text(
                    "INSERT INTO rls_test_items (id, company_id, name) VALUES "
                    "(:row_a, :a, 'A-item'), (:row_b, :b, 'B-item')"
                ),
                {"row_a": ROW_A_ID, "row_b": ROW_B_ID, "a": COMPANY_A, "b": COMPANY_B},
            )
    finally:
        await engine.dispose()

    yield

    engine = create_async_engine(owner_url)
    try:
        async with engine.begin() as conn:
            await conn.execute(text("DROP TABLE IF EXISTS rls_test_items"))
    finally:
        await engine.dispose()


@pytest.fixture
async def runtime_engine(runtime_url: str) -> AsyncIterator[AsyncEngine]:
    engine = create_async_engine(runtime_url)
    try:
        yield engine
    finally:
        await engine.dispose()


@pytest.fixture
def runtime_sessions(
    runtime_engine: AsyncEngine, monkeypatch: pytest.MonkeyPatch
) -> async_sessionmaker[AsyncSession]:
    """Rebind the production factory so ``db.tenant_session`` hits the test DB."""
    maker = async_sessionmaker(
        bind=runtime_engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )
    monkeypatch.setattr(db, "AsyncSessionLocal", maker)
    return maker


async def _setting(session: AsyncSession, name: str) -> str | None:
    """Read a session setting, normalising the post-commit empty string to None."""
    value = await session.scalar(text("SELECT current_setting(:name, true)"), {"name": name})
    return value or None


async def _backend_pid(session: AsyncSession) -> int:
    """PostgreSQL backend pid — equal values prove the same pooled connection."""
    pid = await session.scalar(text("SELECT pg_backend_pid()"))
    assert pid is not None
    return int(pid)


async def _names(session: AsyncSession) -> list[str]:
    rows = await session.scalars(text("SELECT name FROM rls_test_items ORDER BY name"))
    return list(rows)


async def test_runtime_role_is_app_user_with_forced_rls(
    runtime_engine: AsyncEngine, owner_url: str
) -> None:
    async with runtime_engine.connect() as conn:
        identity = (
            await conn.execute(
                text(
                    "SELECT current_user AS role, "
                    "current_setting('is_superuser') AS is_superuser"
                )
            )
        ).mappings().one()
        attributes = (
            await conn.execute(
                text(
                    "SELECT rolsuper, rolbypassrls FROM pg_roles "
                    "WHERE rolname = current_user"
                )
            )
        ).mappings().one()
        table = (
            await conn.execute(
                text(
                    "SELECT relrowsecurity, relforcerowsecurity FROM pg_class "
                    "WHERE oid = 'rls_test_items'::regclass"
                )
            )
        ).mappings().one()

    owner_role = make_url(owner_url).username
    assert identity["role"] != owner_role
    assert identity["is_superuser"] == "off"
    assert attributes["rolsuper"] is False
    assert attributes["rolbypassrls"] is False
    assert table["relrowsecurity"] is True
    assert table["relforcerowsecurity"] is True


async def test_tenant_session_only_sees_own_company(
    runtime_sessions: async_sessionmaker[AsyncSession],
) -> None:
    assert runtime_sessions is db.AsyncSessionLocal

    async with db.tenant_session(COMPANY_A) as session:
        assert await _setting(session, db.SETTING_COMPANY_ID) == str(COMPANY_A)
        assert await _names(session) == ["A-item"]

    async with db.tenant_session(COMPANY_B) as session:
        assert await _setting(session, db.SETTING_COMPANY_ID) == str(COMPANY_B)
        assert await _names(session) == ["B-item"]


async def test_known_cross_tenant_id_is_invisible_and_unwritable(
    runtime_sessions: async_sessionmaker[AsyncSession],
) -> None:
    async with db.tenant_session(COMPANY_A) as session:
        assert (
            await session.scalar(
                text("SELECT name FROM rls_test_items WHERE id = :id"), {"id": ROW_B_ID}
            )
            is None
        )
        result = await session.execute(
            text("UPDATE rls_test_items SET name = 'hijacked' WHERE id = :id"),
            {"id": ROW_B_ID},
        )
        assert result.rowcount == 0

    async with db.bypass_rls_session() as session:
        assert (
            await session.scalar(
                text("SELECT name FROM rls_test_items WHERE id = :id"), {"id": ROW_B_ID}
            )
            == "B-item"
        )


async def test_pooled_connection_reuse_does_not_leak_context(
    runtime_url: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    # pool_size=1 + no overflow forces both requests onto the same backend.
    engine = create_async_engine(runtime_url, pool_size=1, max_overflow=0)
    maker = async_sessionmaker(
        bind=engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )
    monkeypatch.setattr(db, "AsyncSessionLocal", maker)
    try:
        async with db.tenant_session(COMPANY_A) as session:
            pid_a = await _backend_pid(session)
            assert await _names(session) == ["A-item"]

        # Same pooled connection, brand-new transaction: the local setting from
        # request A must already be gone.
        async with maker() as session:
            async with session.begin():
                pid_between = await _backend_pid(session)
                assert await _setting(session, db.SETTING_COMPANY_ID) is None
                assert await _names(session) == []

        async with db.tenant_session(COMPANY_B) as session:
            pid_b = await _backend_pid(session)
            assert await _setting(session, db.SETTING_COMPANY_ID) == str(COMPANY_B)
            assert await _names(session) == ["B-item"]

        assert pid_a == pid_between == pid_b
    finally:
        await engine.dispose()


async def test_bypass_session_is_cross_tenant_and_resets(
    runtime_sessions: async_sessionmaker[AsyncSession],
) -> None:
    async with db.bypass_rls_session() as session:
        assert await _setting(session, db.SETTING_BYPASS_RLS) == "on"
        assert await _names(session) == ["A-item", "B-item"]

    # The bypass flag is transaction-local too, so a later session is tenantless.
    async with runtime_sessions() as session:
        async with session.begin():
            assert await _setting(session, db.SETTING_BYPASS_RLS) is None
            assert await _names(session) == []


async def test_transaction_without_context_sees_nothing_and_cannot_write(
    runtime_sessions: async_sessionmaker[AsyncSession],
) -> None:
    async with runtime_sessions() as session:
        async with session.begin():
            assert await _names(session) == []

    with pytest.raises(DBAPIError, match="row-level security"):
        async with runtime_sessions() as session:
            async with session.begin():
                await session.execute(
                    text(
                        "INSERT INTO rls_test_items (company_id, name) "
                        "VALUES (:company_id, 'no-context')"
                    ),
                    {"company_id": COMPANY_A},
                )


async def test_cross_tenant_write_is_rejected(
    runtime_sessions: async_sessionmaker[AsyncSession],
) -> None:
    with pytest.raises(DBAPIError, match="row-level security"):
        async with db.tenant_session(COMPANY_A) as session:
            await session.execute(
                text(
                    "INSERT INTO rls_test_items (company_id, name) VALUES (:b, 'evil')"
                ),
                {"b": COMPANY_B},
            )
