"""Schema contract for the module 06 assets migration (tasks 1.1-1.2)."""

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
SCRATCH_DB = "asset_track_assets_schema_test"

EXPECTED_ASSET_COLUMNS = [
    "id",
    "company_id",
    "home_office_id",
    "current_office_id",
    "category_id",
    "asset_code",
    "qr_payload",
    "asset_name",
    "brand",
    "model",
    "serial_number",
    "condition",
    "operational_status",
    "is_depreciable",
    "depreciation_method",
    "purchase_date",
    "purchase_price",
    "residual_value",
    "useful_life_months",
    "depreciation_start_date",
    "depreciation_stopped_at",
    "warranty_expiration",
    "description",
    "archived_at",
    "created_by_user_id",
    "created_at",
    "updated_at",
]


def test_asset_models_match_the_contract() -> None:
    asset_table = models.Asset.__table__
    assert asset_table.name == "assets"
    assert [column.name for column in asset_table.columns] == EXPECTED_ASSET_COLUMNS
    assert getattr(models.Asset, "__rls__", False) is True
    assert getattr(models.AssetPhoto, "__rls__", False) is True
    assert getattr(models.AssetActivityLog, "__rls__", False) is True

    assert models._enum_values(models.AssetCondition) == [
        "good",
        "damaged",
        "under_repair",
    ]
    assert models._enum_values(models.AssetOperationalStatus) == [
        "available",
        "borrowed",
        "under_maintenance",
        "retired",
        "lost",
    ]

    asset_indexes = {idx.name for idx in asset_table.indexes}
    assert {
        "uq_assets_company_asset_code_active",
        "uq_assets_qr_payload",
        "ix_assets_company_home_office",
        "ix_assets_company_current_office",
        "ix_assets_company_operational_status",
        "ix_assets_company_condition",
        "ix_assets_company_category",
    } <= asset_indexes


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
async def _admin_connection(base: URL) -> AsyncIterator[AsyncConnection]:
    engine = create_async_engine(
        _async_url(base.set(database="postgres").render_as_string(hide_password=False)),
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
async def scratch_migration_url() -> AsyncIterator[str]:
    raw = os.getenv("TEST_MIGRATION_DATABASE_URL")
    if not raw:
        pytest.skip("TEST_MIGRATION_DATABASE_URL not set; skipping live assets schema test")

    base = make_url(raw)
    assert re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", SCRATCH_DB)
    sync_url = base.set(drivername="postgresql+psycopg", database=SCRATCH_DB)

    async with _admin_connection(base) as admin:
        await _drop_scratch_database(admin)
        await admin.execute(text(f'CREATE DATABASE "{SCRATCH_DB}"'))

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


async def test_live_assets_tables_rls_and_indexes(scratch_migration_url: str) -> None:
    engine = create_async_engine(_async_url(scratch_migration_url))
    try:
        async with engine.connect() as conn:
            tables = set(await conn.run_sync(lambda c: inspect(c).get_table_names()))
            assert {"assets", "asset_photos", "asset_activity_logs"} <= tables

            for table in ("assets", "asset_photos", "asset_activity_logs"):
                rls_row = (
                    await conn.execute(
                        text(
                            "SELECT relrowsecurity, relforcerowsecurity FROM pg_class "
                            "WHERE relname = :table_name"
                        ),
                        {"table_name": table},
                    )
                ).one()
                assert rls_row == (True, True)

                policy = (
                    await conn.execute(
                        text(
                            "SELECT policyname FROM pg_policies "
                            "WHERE tablename = :table_name"
                        ),
                        {"table_name": table},
                    )
                ).scalar_one()
                assert policy == POLICY_NAME
    finally:
        await engine.dispose()


async def test_live_assets_migration_downgrade(scratch_migration_url: str) -> None:
    config = _alembic_config(scratch_migration_url)
    await asyncio.to_thread(command.downgrade, config, "20261215_0006")

    engine = create_async_engine(_async_url(scratch_migration_url))
    try:
        async with engine.connect() as conn:
            tables = set(await conn.run_sync(lambda c: inspect(c).get_table_names()))
            assert {"assets", "asset_photos", "asset_activity_logs"}.isdisjoint(tables)
    finally:
        await engine.dispose()
