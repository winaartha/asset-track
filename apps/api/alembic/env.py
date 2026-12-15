"""Alembic environment — async engine + settings-driven database URL.

Migrations run as the **owner/migration role** (`MIGRATION_DATABASE_URL`) so
they can create tables and policies. The FastAPI runtime instead connects as
the non-superuser `app_user`, which is what makes RLS enforceable.
"""

from __future__ import annotations

import asyncio
import sys
from logging.config import fileConfig

from sqlalchemy import pool
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import async_engine_from_config

from alembic import context

# Register every model on Base.metadata so Alembic can diff the full schema.
from app.core.config import get_settings
from app.db import models  # noqa: F401 - imports register models on Base.metadata
from app.db.base import Base

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# Resolve the migration URL (owner role) from application settings. A URL
# already present in the Alembic config (tests point it at a scratch database)
# wins, so programmatic ``command.*`` calls can target a throwaway database.
if not config.get_main_option("sqlalchemy.url"):
    config.set_main_option(
        "sqlalchemy.url", get_settings().migration_database_url.replace("%", "%%")
    )

# Autogenerate/check diff against the shared declarative Base metadata, which
# `app.db.models` populated above, so `alembic check` always reflects the real
# models rather than a throwaway MetaData.
target_metadata = Base.metadata


def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode (emit SQL to stdout)."""
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def do_run_migrations(connection: Connection) -> None:
    context.configure(
        connection=connection,
        target_metadata=target_metadata,
        compare_type=True,
    )
    with context.begin_transaction():
        context.run_migrations()


async def run_async_migrations() -> None:
    """Run migrations using an async engine."""
    connectable = async_engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )
    async with connectable.connect() as connection:
        await connection.run_sync(do_run_migrations)
    await connectable.dispose()


def run_migrations_online() -> None:
    # On Windows the default ProactorEventLoop is incompatible with psycopg's
    # async mode ("Psycopg cannot use the 'ProactorEventLoop'"). Use the selector
    # policy there so migrations work regardless of the driver in the URL.
    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    asyncio.run(run_async_migrations())


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
