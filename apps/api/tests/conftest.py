"""Shared live-PostgreSQL fixtures for API integration tests (module 02).

The new ``users``/``invitations`` tests need a real database with the full
Alembic chain. A throwaway database is migrated to ``head`` for every test, the
FastAPI app runs through ``httpx.ASGITransport``, and SMTP is replaced with an
in-memory fake. Existing auth tests keep their own fixture; this one is opt-in.
"""

from __future__ import annotations

import asyncio
import contextlib
import os
from collections.abc import AsyncIterator

import httpx
import pytest
from alembic.config import Config
from sqlalchemy import text
from sqlalchemy.engine import URL, make_url
from sqlalchemy.ext.asyncio import (
    AsyncConnection,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from alembic import command
from app.core.database import get_bypass_rls_db, get_db_session
from app.core.dependencies import CurrentUser, get_current_tenant_db
from app.core.email import get_email_adapter
from app.core.rate_limit import reset_rate_limits
from app.core.storage import get_storage
from app.main import create_app
from tests.support import AppHarness, FakeEmailAdapter, FakeStorage

API_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRATCH_DB = "asset_track_members_test"


def _async_url(url: str) -> str:
    parsed = make_url(url)
    if parsed.drivername in {"postgresql", "postgresql+psycopg"}:
        parsed = parsed.set(drivername="postgresql+asyncpg")
    return parsed.render_as_string(hide_password=False)


def _alembic_config(url: str) -> Config:
    config = Config(os.path.join(API_ROOT, "alembic.ini"))
    config.set_main_option("script_location", os.path.join(API_ROOT, "alembic"))
    config.set_main_option("sqlalchemy.url", url.replace("%", "%%"))
    config.set_main_option("path_separator", "os")
    return config


@contextlib.asynccontextmanager
async def _admin_connection(url: URL) -> AsyncIterator[AsyncConnection]:
    engine = create_async_engine(
        _async_url(url.set(database="postgres").render_as_string(hide_password=False)),
        isolation_level="AUTOCOMMIT",
    )
    try:
        async with engine.connect() as conn:
            yield conn
    finally:
        await engine.dispose()


async def _drop_scratch_database(conn: AsyncConnection) -> None:
    await conn.execute(
        text(
            "SELECT pg_terminate_backend(pid) FROM pg_stat_activity "
            "WHERE datname = :name AND pid <> pg_backend_pid()"
        ),
        {"name": SCRATCH_DB},
    )
    await conn.execute(text(f'DROP DATABASE IF EXISTS "{SCRATCH_DB}"'))


@pytest.fixture
async def app_harness() -> AsyncIterator[AppHarness]:
    raw = os.getenv("TEST_MIGRATION_DATABASE_URL")
    if not raw:
        pytest.skip("TEST_MIGRATION_DATABASE_URL not set; skipping live API tests")

    base = make_url(raw)
    scratch_url = base.set(drivername="postgresql+psycopg", database=SCRATCH_DB)
    scratch_url_string = scratch_url.render_as_string(hide_password=False)

    async with _admin_connection(base) as admin:
        await _drop_scratch_database(admin)
        await admin.execute(text(f'CREATE DATABASE "{SCRATCH_DB}"'))

    engine = create_async_engine(_async_url(scratch_url_string))
    try:
        await asyncio.to_thread(
            command.upgrade, _alembic_config(scratch_url_string), "head"
        )
        maker = async_sessionmaker(
            bind=engine,
            class_=AsyncSession,
            expire_on_commit=False,
            autoflush=False,
        )
        email = FakeEmailAdapter()
        storage = FakeStorage()

        async def override_bypass() -> AsyncIterator[AsyncSession]:
            async with maker() as session:
                async with session.begin():
                    await session.execute(
                        text("SELECT set_config('app.bypass_rls', 'on', true)")
                    )
                    yield session

        async def override_db() -> AsyncIterator[AsyncSession]:
            async with maker() as session:
                yield session

        async def override_tenant(current_user: CurrentUser) -> AsyncIterator[AsyncSession]:
            async with maker() as session:
                async with session.begin():
                    await session.execute(
                        text(
                            "SELECT set_config('app.current_company_id', :company_id, true)"
                        ),
                        {"company_id": str(current_user.company_id)},
                    )
                    yield session

        app = create_app()
        app.dependency_overrides[get_bypass_rls_db] = override_bypass
        app.dependency_overrides[get_db_session] = override_db
        app.dependency_overrides[get_current_tenant_db] = override_tenant
        app.dependency_overrides[get_email_adapter] = lambda: email
        app.dependency_overrides[get_storage] = lambda: storage
        reset_rate_limits()

        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(
            transport=transport, base_url="http://testserver"
        ) as client:
            yield AppHarness(
                client=client,
                email=email,
                maker=maker,
                storage=storage,
            )

        app.dependency_overrides.clear()
    finally:
        await engine.dispose()
        async with _admin_connection(base) as admin:
            await _drop_scratch_database(admin)
