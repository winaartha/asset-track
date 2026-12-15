"""Schema contract for the module 03 notifications migration (task 1.1).

Static checks (no database) pin the ORM model shape and composite index. Live
checks migrate a scratch PostgreSQL database to ``head`` and verify the table,
index, forced RLS policy, and the ``20261215_0005`` downgrade path.

Run from ``apps/api``:

    $env:TEST_MIGRATION_DATABASE_URL=$env:MIGRATION_DATABASE_URL
    .venv\\Scripts\\python -m pytest tests/test_notifications_schema.py -v
"""

from __future__ import annotations

import asyncio
import contextlib
import os
import re
from collections.abc import AsyncIterator

import pytest
from alembic.config import Config
from sqlalchemy import inspect, text
from sqlalchemy.engine import URL, make_url
from sqlalchemy.ext.asyncio import AsyncConnection, create_async_engine

from alembic import command
from app.db import models
from app.db.rls import POLICY_NAME

API_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRATCH_DB = "asset_track_notifications_schema_test"
INDEX_NAME = "ix_notifications_user_id_is_read_created_at"
EXPECTED_COLUMNS = [
    "id",
    "company_id",
    "user_id",
    "type",
    "title",
    "body",
    "reference_type",
    "reference_id",
    "is_read",
    "read_at",
    "created_at",
]


# --------------------------------------------------------------------------- #
# static contracts - no database required
# --------------------------------------------------------------------------- #


def test_notification_model_matches_the_contract() -> None:
    table = models.Notification.__table__
    assert table.name == "notifications"
    assert [column.name for column in table.columns] == EXPECTED_COLUMNS
    assert getattr(models.Notification, "__rls__", False) is True

    nullable = {column.name: column.nullable for column in table.columns}
    assert nullable["company_id"] is False
    assert nullable["user_id"] is False
    assert nullable["type"] is False
    assert nullable["title"] is False
    assert nullable["body"] is False
    assert nullable["reference_type"] is True
    assert nullable["reference_id"] is True
    assert nullable["is_read"] is False
    assert nullable["read_at"] is True
    assert nullable["created_at"] is False

    foreign_keys = {
        foreign_key.parent.name: (
            foreign_key.target_fullname,
            foreign_key.ondelete,
        )
        for foreign_key in table.foreign_keys
    }
    assert foreign_keys == {
        "company_id": ("companies.id", "CASCADE"),
        "user_id": ("users.id", "CASCADE"),
    }

    indexes = {index.name: index for index in table.indexes}
    assert set(indexes) == {INDEX_NAME}
    index = indexes[INDEX_NAME]
    assert not index.unique
    assert [column.name for column in index.columns] == [
        "user_id",
        "is_read",
        "created_at",
    ]


# --------------------------------------------------------------------------- #
# live migration contract - scratch database per test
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
    config.set_main_option("sqlalchemy.url", url)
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
        pytest.skip("TEST_MIGRATION_DATABASE_URL not set; skipping live migration test")

    base = make_url(raw)
    assert re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", SCRATCH_DB)
    sync_url = base.set(drivername="postgresql+psycopg", database=SCRATCH_DB)

    async with _admin_connection(base) as admin:
        await _create_scratch_database(admin)

    try:
        await asyncio.to_thread(
            command.upgrade,
            _alembic_config(sync_url.render_as_string(hide_password=False)),
            "head",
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


async def test_live_notifications_table_index_and_rls(
    scratch_migration_url: str,
) -> None:
    async for conn in _connect(scratch_migration_url):
        tables = set(await conn.run_sync(lambda c: inspect(c).get_table_names()))
        columns = [
            column["name"]
            for column in await conn.run_sync(
                lambda c: inspect(c).get_columns("notifications")
            )
        ]
        index_ddl = await conn.scalar(
            text(
                "SELECT indexdef FROM pg_indexes "
                "WHERE schemaname = 'public' AND tablename = 'notifications' "
                "AND indexname = :name"
            ),
            {"name": INDEX_NAME},
        )
        rls = (
            await conn.execute(
                text(
                    "SELECT c.relrowsecurity, c.relforcerowsecurity "
                    "FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace "
                    "WHERE n.nspname = 'public' AND c.relname = 'notifications'"
                )
            )
        ).one()
        policy = (
            await conn.execute(
                text(
                    "SELECT qual, with_check FROM pg_policies "
                    "WHERE schemaname = 'public' AND tablename = 'notifications' "
                    "AND policyname = :name"
                ),
                {"name": POLICY_NAME},
            )
        ).one_or_none()

    assert "notifications" in tables
    assert columns == EXPECTED_COLUMNS
    assert index_ddl is not None
    assert "(user_id, is_read, created_at)" in index_ddl
    assert tuple(rls) == (True, True)
    assert policy is not None
    qual, with_check = policy
    assert "app.bypass_rls" in qual
    assert "app.current_company_id" in qual
    assert with_check == qual


async def test_live_notifications_migration_downgrade(
    scratch_migration_url: str,
) -> None:
    config = _alembic_config(scratch_migration_url)
    await asyncio.to_thread(command.downgrade, config, "20261215_0004")

    async for conn in _connect(scratch_migration_url):
        tables = set(await conn.run_sync(lambda c: inspect(c).get_table_names()))
        index_count = await conn.scalar(
            text(
                "SELECT count(*) FROM pg_indexes "
                "WHERE schemaname = 'public' AND tablename = 'notifications' "
                "AND indexname = :name"
            ),
            {"name": INDEX_NAME},
        )
        policy_count = await conn.scalar(
            text(
                "SELECT count(*) FROM pg_policies "
                "WHERE schemaname = 'public' AND tablename = 'notifications' "
                "AND policyname = :name"
            ),
            {"name": POLICY_NAME},
        )

    assert "notifications" not in tables
    assert "offices" in tables
    assert index_count == 0
    assert policy_count == 0
