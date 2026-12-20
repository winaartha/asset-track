"""Live PostgreSQL contract for task 1.2 (tenant RLS + role integrity).

The suite upgrades a throwaway database through the real Alembic chain and
checks, as the owner role:

1. every tenant table (the bootstrap tables plus module 03 ``notifications``)
   has ``ENABLE`` + ``FORCE ROW LEVEL SECURITY`` and the canonical
   ``tenant_isolation_policy``;
2. ``users``/``refresh_tokens`` stay outside RLS (login happens before a tenant
   context exists);
3. the role-vs-office CHECK constraints accept every valid combination and
   reject the invalid ones on ``users`` and ``user_invitations``;
4. downgrading to ``20261208_0001`` drops the policies and switches RLS off.

Static tests (no database) keep the ORM marker and the migration contract in
sync. Live tests are skipped unless ``TEST_MIGRATION_DATABASE_URL`` is set.

Run from ``apps/api``:

    $env:TEST_MIGRATION_DATABASE_URL=$env:MIGRATION_DATABASE_URL
    .venv\\Scripts\\python -m pytest tests/test_tenant_rls_migration.py -v
"""

from __future__ import annotations

import asyncio
import contextlib
import os
import re
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta

import pytest
from alembic.config import Config
from sqlalchemy import insert, text
from sqlalchemy.engine import URL, make_url
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncConnection, create_async_engine

from alembic import command
from app.db import models
from app.db.rls import POLICY_NAME

API_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRATCH_DB = "asset_track_tenant_rls_test"
TENANT_TABLES = {
    "asset_activity_logs",
    "asset_categories",
    "asset_photos",
    "assets",
    "borrowing_extensions",
    "borrowing_items",
    "borrowing_requests",
    "invoices",
    "notifications",
    "offices",
    "subscriptions",
    "user_invitations",
}


# --------------------------------------------------------------------------- #
# static contracts — no database required
# --------------------------------------------------------------------------- #


def test_orm_marks_exactly_the_tenant_tables_for_rls() -> None:
    marked = {
        mapper.class_.__tablename__
        for mapper in models.Base.registry.mappers
        if getattr(mapper.class_, "__rls__", False)
    }
    assert marked == TENANT_TABLES
    # Login/refresh must resolve an identity before a tenant context exists.
    assert not getattr(models.User, "__rls__", False)
    assert not getattr(models.RefreshToken, "__rls__", False)


# --------------------------------------------------------------------------- #
# live migration contract — scratch database per test
# --------------------------------------------------------------------------- #


def _async_url(url: str) -> str:
    """Return an asyncpg URL, accepting the sync URL used by Alembic."""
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


def _admin_connection(url: URL):
    """Async context manager yielding an AUTOCOMMIT connection to ``postgres``."""

    @contextlib.asynccontextmanager
    async def _connect() -> AsyncIterator[AsyncConnection]:
        engine = create_async_engine(
            _async_url(url.set(database="postgres").render_as_string(hide_password=False)),
            isolation_level="AUTOCOMMIT",
        )
        try:
            async with engine.connect() as conn:
                yield conn
        finally:
            await engine.dispose()

    return _connect()


async def _drop_scratch_database(conn: AsyncConnection) -> None:
    await conn.execute(
        text(
            "SELECT pg_terminate_backend(pid) FROM pg_stat_activity "
            "WHERE datname = :name AND pid <> pg_backend_pid()"
        ),
        {"name": SCRATCH_DB},
    )
    await conn.execute(text(f'DROP DATABASE IF EXISTS "{SCRATCH_DB}"'))


async def _create_scratch_database(conn: AsyncConnection) -> None:
    await _drop_scratch_database(conn)
    await conn.execute(text(f'CREATE DATABASE "{SCRATCH_DB}"'))


@pytest.fixture
async def scratch_migration_url() -> AsyncIterator[str]:
    """Fresh scratch DB per test, migrated to ``head``; dropped afterwards."""
    raw = os.getenv("TEST_MIGRATION_DATABASE_URL")
    if not raw:
        pytest.skip("TEST_MIGRATION_DATABASE_URL not set; skipping live RLS test")

    base = make_url(raw)
    assert re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", SCRATCH_DB)
    sync_url = base.set(drivername="postgresql+psycopg", database=SCRATCH_DB)

    async with _admin_connection(base) as admin:
        await _create_scratch_database(admin)

    try:
        await asyncio.to_thread(
            command.upgrade, _alembic_config(sync_url.render_as_string(hide_password=False)), "head"
        )
        yield sync_url.render_as_string(hide_password=False)
    finally:
        async with _admin_connection(base) as admin:
            await _drop_scratch_database(admin)


async def _connect(migrated_url: str) -> AsyncIterator[AsyncConnection]:
    engine = create_async_engine(_async_url(migrated_url))
    try:
        async with engine.connect() as conn:
            yield conn
    finally:
        await engine.dispose()


async def _rls_tables(conn: AsyncConnection) -> dict[str, tuple[bool, bool]]:
    rows = (
        await conn.execute(
            text(
                "SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity "
                "FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace "
                "WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity"
            )
        )
    ).all()
    return {row[0]: (row[1], row[2]) for row in rows}


async def test_tenant_tables_have_forced_rls_and_the_standard_policy(
    scratch_migration_url: str,
) -> None:
    async for conn in _connect(scratch_migration_url):
        tables = await _rls_tables(conn)
        policies = {
            row[0]: (row[1], row[2])
            for row in (
                await conn.execute(
                    text(
                        "SELECT tablename, qual, with_check FROM pg_policies "
                        "WHERE schemaname = 'public' AND policyname = :name"
                    ),
                    {"name": POLICY_NAME},
                )
            ).all()
        }

    assert set(tables) == TENANT_TABLES
    assert all(enabled and forced for enabled, forced in tables.values())
    assert set(policies) == TENANT_TABLES
    for qual, with_check in policies.values():
        assert "app.bypass_rls" in qual
        assert "app.current_company_id" in qual
        # WITH CHECK mirrors USING so a tenant cannot write outside its company.
        assert with_check == qual


async def _seed_company_and_office(conn: AsyncConnection) -> tuple[uuid.UUID, uuid.UUID]:
    company_id = uuid.uuid4()
    office_id = uuid.uuid4()
    await conn.execute(
        insert(models.Company).values(
            id=company_id, name="Acme", email=f"acme-{company_id.hex}@example.test"
        )
    )
    await conn.execute(
        insert(models.Office).values(
            id=office_id, company_id=company_id, name="HQ", code="HQ"
        )
    )
    return company_id, office_id


async def _insert_user(
    conn: AsyncConnection,
    company_id: uuid.UUID | None,
    office_id: uuid.UUID | None,
    role: models.UserRole,
) -> None:
    suffix = uuid.uuid4().hex
    await conn.execute(
        insert(models.User).values(
            company_id=company_id,
            office_id=office_id,
            name=f"User {suffix[:8]}",
            email=f"user-{suffix}@example.test",
            password_hash="not-a-real-hash",
            role=role,
        )
    )


async def _insert_invitation(
    conn: AsyncConnection,
    company_id: uuid.UUID,
    office_id: uuid.UUID | None,
    role: models.UserRole,
) -> None:
    suffix = uuid.uuid4().hex
    await conn.execute(
        insert(models.UserInvitation).values(
            company_id=company_id,
            office_id=office_id,
            email=f"invite-{suffix}@example.test",
            role=role,
            token_hash=suffix * 2,
            expires_at=datetime.now(UTC) + timedelta(days=7),
        )
    )


async def test_role_office_constraints_accept_valid_and_reject_invalid_users(
    scratch_migration_url: str,
) -> None:
    async for conn in _connect(scratch_migration_url):
        async with conn.begin():
            company_id, office_id = await _seed_company_and_office(conn)

            valid = [
                (None, None, models.UserRole.SUPER_ADMIN),
                (company_id, None, models.UserRole.COMPANY_OWNER),
                (company_id, None, models.UserRole.COMPANY_ADMIN),
                (company_id, office_id, models.UserRole.OFFICE_ADMIN),
                (company_id, office_id, models.UserRole.INVENTORY_MANAGER),
            ]
            for company, office, role in valid:
                await _insert_user(conn, company, office, role)

            invalid = [
                # Tenant roles must belong to a company.
                (None, None, models.UserRole.COMPANY_OWNER),
                # Company roles must not be pinned to an office.
                (company_id, office_id, models.UserRole.COMPANY_ADMIN),
                # Office staff must be pinned to exactly one office.
                (company_id, None, models.UserRole.OFFICE_ADMIN),
                (None, office_id, models.UserRole.INVENTORY_MANAGER),
                # The platform admin must remain tenantless.
                (company_id, None, models.UserRole.SUPER_ADMIN),
            ]
            for company, office, role in invalid:
                with pytest.raises(IntegrityError, match="ck_users_role_company_office"):
                    async with conn.begin_nested():
                        await _insert_user(conn, company, office, role)


async def test_invitation_role_office_constraints(scratch_migration_url: str) -> None:
    async for conn in _connect(scratch_migration_url):
        async with conn.begin():
            company_id, office_id = await _seed_company_and_office(conn)

            await _insert_invitation(
                conn, company_id, None, models.UserRole.COMPANY_ADMIN
            )
            await _insert_invitation(
                conn, company_id, office_id, models.UserRole.INVENTORY_MANAGER
            )

            with pytest.raises(IntegrityError, match="ck_user_invitations_role_office"):
                async with conn.begin_nested():
                    await _insert_invitation(
                        conn, company_id, None, models.UserRole.OFFICE_ADMIN
                    )

            with pytest.raises(
                IntegrityError, match="ck_user_invitations_no_super_admin"
            ):
                async with conn.begin_nested():
                    await _insert_invitation(
                        conn, company_id, None, models.UserRole.SUPER_ADMIN
                    )


async def test_downgrade_removes_the_tenant_policies(
    scratch_migration_url: str,
) -> None:
    config = _alembic_config(scratch_migration_url)
    await asyncio.to_thread(command.downgrade, config, "20261208_0001")

    async for conn in _connect(scratch_migration_url):
        tables = await _rls_tables(conn)
        policy_count = await conn.scalar(
            text(
                "SELECT count(*) FROM pg_policies "
                "WHERE schemaname = 'public' AND policyname = :name"
            ),
            {"name": POLICY_NAME},
        )

    assert tables == {}
    assert policy_count == 0
