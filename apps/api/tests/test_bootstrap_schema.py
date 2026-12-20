"""Schema contract for the module 02 bootstrap migration (task 1.1).

Two layers are covered:

- **static** (always runs): the ORM metadata carries the expected columns,
  indexes and checks, and the seed data holds three plans and four default
  categories. No database needed.
- **live** (skipped without ``TEST_MIGRATION_DATABASE_URL``): applying the real
  Alembic chain to a scratch PostgreSQL database produces exactly that schema,
  the plan seeds keep ``Decimal`` prices and JSONB entitlements, ``alembic
  check`` reports no drift, and ``downgrade`` removes everything. The scratch
  database is created and dropped per test, so a dev database is untouched.

Run from ``apps/api``:

    $env:TEST_MIGRATION_DATABASE_URL=$env:MIGRATION_DATABASE_URL
    .venv\\Scripts\\python -m pytest tests/test_bootstrap_schema.py -v
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import os
import re
from collections.abc import AsyncIterator
from decimal import Decimal

import pytest
from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import inspect, text
from sqlalchemy.engine import URL, make_url
from sqlalchemy.ext.asyncio import AsyncConnection, create_async_engine

from alembic import command
from app.db import models
from app.db.seeds import DEFAULT_ASSET_CATEGORIES, SUBSCRIPTION_PLANS

API_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRATCH_DB = "asset_track_schema_test"
CORE_TABLES = {
    "asset_activity_logs",
    "asset_categories",
    "asset_photos",
    "assets",
    "auth_tokens",
    "borrowing_extensions",
    "borrowing_items",
    "borrowing_requests",
    "companies",
    "invoices",
    "notifications",
    "offices",
    "refresh_tokens",
    "subscription_plans",
    "subscriptions",
    "user_invitations",
    "users",
}
EXPECTED_ROLES = [
    "super_admin",
    "company_owner",
    "company_admin",
    "office_admin",
    "inventory_manager",
]


# --------------------------------------------------------------------------- #
# static contracts — no database required
# --------------------------------------------------------------------------- #


def test_enum_has_exactly_the_five_tenant_roles() -> None:
    assert models._enum_values(models.UserRole) == EXPECTED_ROLES
    # Removed roles must not creep back in (PRD Bagian 17).
    assert "employee" not in models._enum_values(models.UserRole)
    assert "office_member" not in models._enum_values(models.UserRole)


def test_metadata_contains_the_core_tables() -> None:
    assert set(models.Base.metadata.tables) == CORE_TABLES


def test_organization_models_expose_profile_and_office_fields() -> None:
    company_columns = models.Company.__table__.columns
    assert {
        "name",
        "email",
        "phone",
        "address",
    } <= set(company_columns.keys())
    assert company_columns["name"].nullable is False
    assert company_columns["email"].nullable is False
    assert company_columns["phone"].nullable is True
    assert company_columns["address"].nullable is True
    assert company_columns["name"].type.length == 160
    assert company_columns["email"].type.length == 254
    assert company_columns["phone"].type.length == 32

    office_columns = models.Office.__table__.columns
    assert {
        "company_id",
        "name",
        "code",
        "address",
        "city",
        "is_primary",
        "is_active",
    } <= set(office_columns.keys())
    category_columns = models.AssetCategory.__table__.columns
    assert {
        "company_id",
        "name",
        "description",
        "is_active",
    } <= set(category_columns.keys())


def test_unique_constraints_are_declared() -> None:
    office_table = models.Office.__table__
    unique = [c for c in office_table.constraints if c.name == "uq_offices_company_code"]
    assert len(unique) == 1
    assert [column.name for column in unique[0].columns] == ["company_id", "code"]

    office_indexes = {index.name: index for index in office_table.indexes}
    primary = office_indexes["uq_offices_one_primary_per_company"]
    assert primary.unique
    assert primary.dialect_options["postgresql"]["where"] is not None

    category_indexes = {index.name: index for index in models.AssetCategory.__table__.indexes}
    lower_name = category_indexes["uq_asset_categories_company_name_lower"]
    assert lower_name.unique
    # `(company_id, lower(name))` keeps "Laptop" and "laptop" incompatible.
    assert "lower(name)" in str(lower_name.expressions[-1]).lower()

    user_indexes = {index.name for index in models.User.__table__.indexes}
    assert {"uq_users_email_lower", "ix_users_company_id"} <= user_indexes

    invitation_indexes = {index.name for index in models.UserInvitation.__table__.indexes}
    assert "uq_user_invitations_pending_email" in invitation_indexes


def test_user_role_check_encodes_the_office_binding_rules() -> None:
    sqltext = next(
        str(constraint.sqltext)
        for constraint in models.User.__table__.constraints
        if constraint.name == "ck_users_role_company_office"
    )
    for role in EXPECTED_ROLES:
        assert role in sqltext
    assert "company_id IS NULL" in sqltext
    assert "office_id IS NOT NULL" in sqltext


def test_seeds_cover_three_plans_and_four_categories() -> None:
    assert [plan["code"] for plan in SUBSCRIPTION_PLANS] == ["free", "pro", "enterprise"]
    assert len(DEFAULT_ASSET_CATEGORIES) == 4
    assert [name for name, _description in DEFAULT_ASSET_CATEGORIES] == [
        "Elektronik & IT",
        "Furnitur",
        "Kendaraan",
        "Peralatan Kantor",
    ]
    assert all(isinstance(plan["price_monthly"], Decimal) for plan in SUBSCRIPTION_PLANS)

    free = SUBSCRIPTION_PLANS[0]
    assert free["max_offices"] == 1 and free["max_users"] == 3
    enterprise = SUBSCRIPTION_PLANS[-1]
    assert enterprise["max_assets_unlimited"] and enterprise["max_users_unlimited"]
    assert enterprise["entitlements_json"]["max_assets"] is None


def test_tokens_are_stored_as_sha256_hex_only() -> None:
    for model in (models.RefreshToken, models.AuthToken, models.UserInvitation):
        token_hash = model.__table__.c.token_hash
        # SHA-256 hex digest width; the raw token never reaches the database.
        assert token_hash.type.length == 64
        assert token_hash.unique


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
    # Match alembic.ini; pytest does not read it for `command.*` calls.
    config.set_main_option("path_separator", "os")
    return config


def _admin_connection(url: URL):
    """Async context manager yielding an AUTOCOMMIT connection to ``postgres``."""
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


async def test_live_schema_matches_the_models(scratch_migration_url: str) -> None:
    async for conn in _connect(scratch_migration_url):
        tables = set(await conn.run_sync(lambda c: inspect(c).get_table_names()))
        company_columns = {
            column["name"]: column
            for column in await conn.run_sync(
                lambda c: inspect(c).get_columns("companies")
            )
        }
        roles = [
            row[0]
            for row in await conn.execute(
                text(
                    "SELECT enumlabel FROM pg_enum e "
                    "JOIN pg_type t ON t.oid = e.enumtypid "
                    "WHERE t.typname = 'user_role' ORDER BY enumsortorder"
                )
            )
        ]
        office_indexes = {
            row[0]
            for row in await conn.execute(
                text(
                    "SELECT indexname FROM pg_indexes "
                    "WHERE schemaname = 'public' AND tablename = 'offices'"
                )
            )
        }
        category_indexes = {
            row[0]: row[1]
            for row in (
                await conn.execute(
                    text(
                        "SELECT indexname, indexdef FROM pg_indexes "
                        "WHERE schemaname = 'public' AND tablename = 'asset_categories'"
                    )
                )
            ).all()
        }
        plans = (
            await conn.execute(
                text(
                    "SELECT code, price_monthly, max_users_unlimited, entitlements_json "
                    "FROM subscription_plans ORDER BY sort_order"
                )
            )
        ).all()
        invitation_ddl = [
            row[0]
            for row in await conn.execute(
                text(
                    "SELECT indexdef FROM pg_indexes "
                    "WHERE schemaname = 'public' AND tablename = 'user_invitations'"
                )
            )
        ]

    assert CORE_TABLES <= tables
    assert "alembic_version" in tables
    assert roles == EXPECTED_ROLES
    assert {"uq_offices_company_code", "ix_offices_company_id"} <= office_indexes
    assert {"name", "email", "phone", "address"} <= set(company_columns)
    assert company_columns["name"]["nullable"] is False
    assert company_columns["email"]["nullable"] is False
    assert company_columns["phone"]["nullable"] is True
    assert company_columns["address"]["nullable"] is True
    assert "uq_asset_categories_company_name_lower" in category_indexes
    assert "UNIQUE INDEX" in category_indexes[
        "uq_asset_categories_company_name_lower"
    ].upper()
    assert re.search(
        r"LOWER\(\(?NAME\)?(?:::TEXT)?\)?",
        category_indexes["uq_asset_categories_company_name_lower"],
        re.IGNORECASE,
    )

    assert [(row[0], row[1]) for row in plans] == [
        ("free", Decimal("0.00")),
        ("pro", Decimal("149000.00")),
        ("enterprise", Decimal("499000.00")),
    ]
    assert plans[-1][2] is True
    # JSONB reads back as text on a raw connection; the seed must still carry
    # the "Unlimited" shape instead of a magic number.
    entitlements = json.loads(plans[-1][3])
    assert entitlements["max_users"] is None
    assert entitlements["inter_office_borrowing"] is True

    partial = [ddl for ddl in invitation_ddl if "uq_user_invitations_pending_email" in ddl]
    assert partial and "accepted_at IS NULL" in partial[0]


async def test_live_alembic_check_has_no_drift(scratch_migration_url: str) -> None:
    config = _alembic_config(scratch_migration_url)
    # Raises AutogenerateDiffsDetected when models and the database differ.
    await asyncio.to_thread(command.check, config)
    assert len(ScriptDirectory.from_config(config).get_revisions("head")) == 1


def test_live_downgrade_removes_everything(scratch_migration_url: str) -> None:
    config = _alembic_config(scratch_migration_url)

    async def read() -> tuple[str | None, set[str]]:
        async for conn in _connect(scratch_migration_url):
            revision = await conn.run_sync(
                lambda c: MigrationContext.configure(c).get_current_revision()
            )
            tables = set(await conn.run_sync(lambda c: inspect(c).get_table_names()))
        return revision, tables

    revision, tables = asyncio.run(read())
    assert revision == ScriptDirectory.from_config(config).get_current_head()
    assert CORE_TABLES <= tables

    command.downgrade(config, "base")

    async def remaining() -> set[str]:
        async for conn in _connect(scratch_migration_url):
            return set(await conn.run_sync(lambda c: inspect(c).get_table_names()))
        raise AssertionError("unreachable")

    assert CORE_TABLES.isdisjoint(asyncio.run(remaining()))
