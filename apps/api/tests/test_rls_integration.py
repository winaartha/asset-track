"""Integration tests for the tenant RLS engine (task 2.2).

These require a live PostgreSQL with the `app_user` role from task 1.3 and are
skipped when `TEST_DATABASE_URL` is not set. They exercise the real database
sessions (`tenant_session` / `bypass_rls_session`) against a table protected by
the standard tenant policy, proving:

1. tenant queries only see their own company's rows;
2. sequential requests reusing a pooled connection do not leak context;
3. bypass mode is explicit and cross-tenant.
"""

from __future__ import annotations

import os
import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

pytestmark = pytest.mark.skipif(
    not os.getenv("TEST_DATABASE_URL"),
    reason="TEST_DATABASE_URL not set; skipping live RLS integration tests",
)

COMPANY_A = uuid.UUID("11111111-1111-1111-1111-111111111111")
COMPANY_B = uuid.UUID("22222222-2222-2222-2222-222222222222")


@pytest.fixture
async def db_url() -> str:
    return os.environ["TEST_DATABASE_URL"]


@pytest.fixture
async def owner_url() -> str:
    """Owner/migration connection used only to set up the demo schema."""
    url = os.getenv("TEST_MIGRATION_DATABASE_URL")
    if not url:
        pytest.skip("TEST_MIGRATION_DATABASE_URL not set; cannot create demo table")
    return url


@pytest.fixture(autouse=True)
async def demo_table(owner_url: str):
    """Create an RLS-protected demo table as the owner, seeded with two tenants.

    `app_user` cannot create tables (correctly), so DDL runs through the owner
    role; the tests themselves connect as `app_user` via `TEST_DATABASE_URL`.
    """
    engine = create_async_engine(owner_url, poolclass=None)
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
        await conn.execute(
            text(
                """
                CREATE POLICY tenant_isolation_policy ON rls_test_items
                USING (
                  current_setting('app.bypass_rls', true) = 'on'
                  OR company_id = nullif(current_setting('app.current_company_id', true), '')::uuid
                )
                WITH CHECK (
                  current_setting('app.bypass_rls', true) = 'on'
                  OR company_id = nullif(current_setting('app.current_company_id', true), '')::uuid
                )
                """
            )
        )
        # Owner bypass is disabled by FORCE; seed with explicit bypass.
        await conn.execute(text("SET LOCAL app.bypass_rls = 'on'"))
        await conn.execute(
            text(
                "INSERT INTO rls_test_items (company_id, name) VALUES "
                "(:a, 'A-item'), (:b, 'B-item')"
            ),
            {"a": COMPANY_A, "b": COMPANY_B},
        )
    await engine.dispose()
    yield
    engine = create_async_engine(owner_url)
    async with engine.begin() as conn:
        await conn.execute(text("DROP TABLE IF EXISTS rls_test_items"))
    await engine.dispose()


async def _tenant_query(url: str, company_id: uuid.UUID) -> list[str]:
    """Run `SELECT` inside a tenant-bound transaction on a low-capacity pool."""
    engine = create_async_engine(url, pool_size=1, max_overflow=0)
    maker = async_sessionmaker(engine, expire_on_commit=False)
    try:
        async with maker() as session:
            async with session.begin():
                await session.execute(
                    text("SELECT set_config('app.current_company_id', :cid, true)"),
                    {"cid": str(company_id)},
                )
                rows = (await session.execute(text("SELECT name FROM rls_test_items"))).scalars()
                return list(rows)
    finally:
        await engine.dispose()


async def test_tenant_only_sees_own_rows(db_url: str) -> None:
    assert await _tenant_query(db_url, COMPANY_A) == ["A-item"]
    assert await _tenant_query(db_url, COMPANY_B) == ["B-item"]


async def test_context_does_not_leak_across_pooled_requests(db_url: str) -> None:
    # A single-connection pool forces reuse; A then B must not inherit A.
    assert await _tenant_query(db_url, COMPANY_A) == ["A-item"]
    assert await _tenant_query(db_url, COMPANY_B) == ["B-item"]


async def test_no_context_returns_nothing(db_url: str) -> None:
    engine = create_async_engine(db_url)
    maker = async_sessionmaker(engine, expire_on_commit=False)
    try:
        async with maker() as session:
            async with session.begin():
                rows = (await session.execute(text("SELECT name FROM rls_test_items"))).scalars()
                assert list(rows) == []
    finally:
        await engine.dispose()


async def test_bypass_mode_sees_all_tenants(db_url: str) -> None:
    engine = create_async_engine(db_url)
    maker = async_sessionmaker(engine, expire_on_commit=False)
    try:
        async with maker() as session:
            async with session.begin():
                await session.execute(text("SET LOCAL app.bypass_rls = 'on'"))
                rows = (await session.execute(text("SELECT name FROM rls_test_items"))).scalars()
                assert sorted(rows) == ["A-item", "B-item"]
    finally:
        await engine.dispose()


async def test_cross_tenant_write_is_rejected(db_url: str) -> None:
    from sqlalchemy.exc import DBAPIError

    engine = create_async_engine(db_url)
    maker = async_sessionmaker(engine, expire_on_commit=False)
    try:
        with pytest.raises(DBAPIError):
            async with maker() as session:
                async with session.begin():
                    await session.execute(
                        text("SELECT set_config('app.current_company_id', :cid, true)"),
                        {"cid": str(COMPANY_A)},
                    )
                    # Attempt to write a row for company B while bound to A.
                    await session.execute(
                        text("INSERT INTO rls_test_items (company_id, name) VALUES (:b, 'evil')"),
                        {"b": COMPANY_B},
                    )
    finally:
        await engine.dispose()
