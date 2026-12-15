"""Schema contract for module 04 task 1.1 (billing cycles + invoices).

Two layers are covered:

- **static** (always runs): the ORM models carry the billing columns, the
  invoice columns/checks/FKs and the tenant RLS marker.
- **live** (skipped without ``TEST_MIGRATION_DATABASE_URL``): the Alembic
  revision adds the columns, creates ``invoices`` with forced RLS and the
  canonical policy, enforces the CHECK constraints, defaults ``soft_locked`` to
  false (revision ``20261215_0004``), and downgrades cleanly back to that
  revision.

Run from ``apps/api``:

    $env:TEST_MIGRATION_DATABASE_URL=$env:MIGRATION_DATABASE_URL
    .venv\\Scripts\\python -m pytest tests/test_subscription_billing_schema.py -v
"""

from __future__ import annotations

import asyncio
import contextlib
import os
import re
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from decimal import Decimal

import pytest
from alembic.config import Config
from sqlalchemy import Boolean, CheckConstraint, insert, inspect, text
from sqlalchemy.engine import URL, make_url
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncConnection, create_async_engine

from alembic import command
from app.db import models
from app.db.rls import POLICY_NAME

API_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRATCH_DB = "asset_track_billing_schema_test"

INVOICE_COLUMNS = {
    "id",
    "company_id",
    "subscription_id",
    "plan_id",
    "amount",
    "currency",
    "status",
    "provider",
    "external_reference",
    "paid_at",
    "created_at",
    "updated_at",
}
BILLING_COLUMNS = {
    "grace_period_ends_at",
    "pending_downgrade_plan_id",
    "soft_locked",
}


# --------------------------------------------------------------------------- #
# static contracts — no database required
# --------------------------------------------------------------------------- #


def test_subscription_has_billing_cycle_and_soft_lock_columns() -> None:
    table = models.Subscription.__table__

    assert BILLING_COLUMNS <= set(table.c.keys())
    assert table.c.grace_period_ends_at.type.timezone is True
    assert table.c.grace_period_ends_at.nullable is True
    assert table.c.pending_downgrade_plan_id.nullable is True

    pending_fk = next(iter(table.c.pending_downgrade_plan_id.foreign_keys))
    assert pending_fk.target_fullname == "subscription_plans.id"
    assert pending_fk.ondelete == "SET NULL"

    # A freshly registered company must not start Soft Locked.
    soft_locked = table.c.soft_locked
    assert isinstance(soft_locked.type, Boolean)
    assert soft_locked.nullable is False
    assert str(soft_locked.server_default.arg) == "false"

    index_names = {index.name for index in table.indexes}
    assert "ix_subscriptions_pending_downgrade_plan_id" in index_names
    # The pre-existing quotas still read the same plan row per company.
    assert "uq_subscriptions_company_id" in index_names


def test_invoice_model_contract() -> None:
    table = models.Invoice.__table__

    assert set(table.c.keys()) == INVOICE_COLUMNS
    assert models.Invoice.__rls__ is True

    amount = table.c.amount
    assert amount.type.precision == 15
    assert amount.type.scale == 2
    assert amount.nullable is False

    for column_name, target in (
        ("company_id", "companies.id"),
        ("subscription_id", "subscriptions.id"),
        ("plan_id", "subscription_plans.id"),
    ):
        column = table.c[column_name]
        assert column.nullable is False
        fk = next(iter(column.foreign_keys))
        assert fk.target_fullname == target

    assert next(iter(table.c.company_id.foreign_keys)).ondelete == "CASCADE"
    assert next(iter(table.c.subscription_id.foreign_keys)).ondelete == "CASCADE"

    # Money defaults and the lifecycle state machine are pinned in the DB.
    assert str(table.c.currency.server_default.arg) == "'IDR'"
    assert str(table.c.status.server_default.arg) == "'pending'"
    assert str(table.c.provider.server_default.arg) == "'internal_simulator'"

    checks = {
        constraint.name: str(constraint.sqltext)
        for constraint in table.constraints
        if isinstance(constraint, CheckConstraint)
    }
    assert "amount >= 0" in checks["ck_invoices_amount_non_negative"]
    status_check = checks["ck_invoices_status"]
    for status in ("pending", "paid", "failed"):
        assert status in status_check

    index_names = {index.name for index in table.indexes}
    assert {
        "ix_invoices_company_id",
        "ix_invoices_subscription_id",
        "ix_invoices_status",
    } <= index_names


# --------------------------------------------------------------------------- #
# live migration contract — scratch database per test
# --------------------------------------------------------------------------- #


def _async_url(url: str) -> str:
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
        pytest.skip("TEST_MIGRATION_DATABASE_URL not set; skipping live billing schema test")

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


async def test_live_invoice_table_has_forced_rls_and_standard_policy(
    scratch_migration_url: str,
) -> None:
    async for conn in _connect(scratch_migration_url):
        subscription_columns = {
            column["name"]
            for column in await conn.run_sync(
                lambda c: inspect(c).get_columns("subscriptions")
            )
        }
        invoice_columns = {
            column["name"]: column
            for column in await conn.run_sync(lambda c: inspect(c).get_columns("invoices"))
        }
        invoice_indexes = {
            row[0]
            for row in await conn.execute(
                text(
                    "SELECT indexname FROM pg_indexes "
                    "WHERE schemaname = 'public' AND tablename = 'invoices'"
                )
            )
        }
        rls = (
            await conn.execute(
                text(
                    "SELECT relrowsecurity, relforcerowsecurity FROM pg_class "
                    "WHERE oid = 'public.invoices'::regclass"
                )
            )
        ).one()
        policy = (
            await conn.execute(
                text(
                    "SELECT qual, with_check FROM pg_policies "
                    "WHERE schemaname = 'public' AND tablename = 'invoices' "
                    "AND policyname = :name"
                ),
                {"name": POLICY_NAME},
            )
        ).one_or_none()

    assert BILLING_COLUMNS <= subscription_columns
    assert set(invoice_columns) == INVOICE_COLUMNS
    assert invoice_columns["amount"]["type"].precision == 15
    assert invoice_columns["amount"]["type"].scale == 2
    assert {"ix_invoices_company_id", "ix_invoices_status"} <= invoice_indexes

    assert rls == (True, True)
    assert policy is not None
    qual, with_check = policy
    assert "app.bypass_rls" in qual
    assert "app.current_company_id" in qual
    assert with_check == qual


async def _seed_company_and_subscription(
    conn: AsyncConnection,
) -> tuple[uuid.UUID, uuid.UUID, uuid.UUID]:
    company_id = uuid.uuid4()
    subscription_id = uuid.uuid4()
    company_email = f"billing-{company_id.hex}@example.test"
    await conn.execute(
        insert(models.Company).values(id=company_id, name="Billing Co", email=company_email)
    )
    plan_id = await conn.scalar(
        text("SELECT id FROM subscription_plans WHERE code = 'free'")
    )
    await conn.execute(
        insert(models.Subscription).values(
            id=subscription_id,
            company_id=company_id,
            plan_id=plan_id,
            status="active",
            current_period_start=datetime.now(UTC),
        )
    )
    return company_id, subscription_id, plan_id


async def test_live_invoice_checks_and_defaults(scratch_migration_url: str) -> None:
    async for conn in _connect(scratch_migration_url):
        async with conn.begin():
            company_id, subscription_id, plan_id = await _seed_company_and_subscription(conn)

            invoice_id = uuid.uuid4()
            await conn.execute(
                insert(models.Invoice).values(
                    id=invoice_id,
                    company_id=company_id,
                    subscription_id=subscription_id,
                    plan_id=plan_id,
                    amount=Decimal("149000.00"),
                )
            )
            invoice = (
                await conn.execute(
                    text(
                        "SELECT amount, currency, status, provider, paid_at "
                        "FROM invoices WHERE id = :id"
                    ),
                    {"id": invoice_id},
                )
            ).one()
            soft_locked = await conn.scalar(
                text("SELECT soft_locked FROM subscriptions WHERE id = :id"),
                {"id": subscription_id},
            )

            with pytest.raises(IntegrityError, match="ck_invoices_status"):
                async with conn.begin_nested():
                    await conn.execute(
                        insert(models.Invoice).values(
                            company_id=company_id,
                            subscription_id=subscription_id,
                            plan_id=plan_id,
                            amount=Decimal("1000.00"),
                            status="refunded",
                        )
                    )

            with pytest.raises(IntegrityError, match="ck_invoices_amount_non_negative"):
                async with conn.begin_nested():
                    await conn.execute(
                        insert(models.Invoice).values(
                            company_id=company_id,
                            subscription_id=subscription_id,
                            plan_id=plan_id,
                            amount=Decimal("-1.00"),
                        )
                    )

    assert invoice == (Decimal("149000.00"), "IDR", "pending", "internal_simulator", None)
    assert soft_locked is False


async def test_live_downgrade_removes_invoices_and_billing_columns(
    scratch_migration_url: str,
) -> None:
    config = _alembic_config(scratch_migration_url)
    await asyncio.to_thread(command.downgrade, config, "20261215_0004")

    async for conn in _connect(scratch_migration_url):
        tables = set(await conn.run_sync(lambda c: inspect(c).get_table_names()))
        subscription_columns = {
            column["name"]
            for column in await conn.run_sync(
                lambda c: inspect(c).get_columns("subscriptions")
            )
        }

    assert "invoices" not in tables
    assert {"grace_period_ends_at", "pending_downgrade_plan_id"}.isdisjoint(
        subscription_columns
    )
    # ``soft_locked`` belongs to the earlier revision and must survive.
    assert "soft_locked" in subscription_columns
