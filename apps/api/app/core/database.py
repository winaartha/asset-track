"""Async SQLAlchemy 2.0 engine and tenant-aware session dependencies.

The runtime engine connects as `app_user` (`NOBYPASSRLS`), so PostgreSQL Row
Level Security is evaluated on every query. Tenant context is bound **per
transaction** with `set_config(..., is_local => true)` (the parameterizable form
of `SET LOCAL`), which PostgreSQL automatically reverts on `COMMIT`/`ROLLBACK`;
this prevents context leaking between requests that reuse the same pooled
connection.

Available dependencies
----------------------
- `get_tenant_db(company_id)` — binds `app.current_company_id`; the normal path
  for authenticated company users.
- `get_bypass_rls_db()` — binds `app.bypass_rls = 'on'` for audited cross-tenant
  flows (login, registration, invitation acceptance, Super Admin console).

Both are provided as FastAPI dependency factories. Never hand a raw session from
`get_db_session()` to a tenant route.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated
from uuid import UUID

from fastapi import Query
from sqlalchemy import text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import get_settings

# Session-scoped settings holding the tenant context. Read by every RLS policy.
SETTING_COMPANY_ID = "app.current_company_id"
SETTING_BYPASS_RLS = "app.bypass_rls"

# Canonical USING/WITH CHECK expression shared by all tenant policies. Kept in
# one place so generated Alembic policies cannot drift from the runtime contract.
RLS_POLICY_EXPRESSION = (
    "current_setting('app.bypass_rls', true) = 'on' "
    "OR company_id = nullif(current_setting('app.current_company_id', true), '')::uuid"
)


def create_engine() -> AsyncEngine:
    """Create the async engine from settings (runtime, RLS-enforced URL)."""
    settings = get_settings()
    return create_async_engine(
        settings.database_url,
        echo=settings.db_echo,
        pool_pre_ping=True,
        future=True,
    )


engine: AsyncEngine = create_engine()

AsyncSessionLocal: async_sessionmaker[AsyncSession] = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


async def get_db_session() -> AsyncIterator[AsyncSession]:
    """Raw session dependency with no tenant context bound.

    Only for infrastructure (health checks) and audited cross-tenant code that
    must manage its own context. Tenant routes must use `get_tenant_db`.
    """
    async with AsyncSessionLocal() as session:
        yield session


@asynccontextmanager
async def tenant_session(company_id: UUID | str) -> AsyncIterator[AsyncSession]:
    """Open a transaction bound to `company_id` for its whole lifetime."""
    async with AsyncSessionLocal() as session:
        async with session.begin():
            # set_config(..., is_local => true) is the parameterizable equivalent
            # of `SET LOCAL` (SET does not accept bind parameters) and is reverted
            # automatically at COMMIT/ROLLBACK.
            await session.execute(
                text(f"SELECT set_config('{SETTING_COMPANY_ID}', :company_id, true)"),
                {"company_id": str(company_id)},
            )
            yield session


@asynccontextmanager
async def bypass_rls_session() -> AsyncIterator[AsyncSession]:
    """Open a transaction with tenant isolation explicitly bypassed (audited)."""
    async with AsyncSessionLocal() as session:
        async with session.begin():
            await session.execute(
                text(f"SELECT set_config('{SETTING_BYPASS_RLS}', 'on', true)")
            )
            yield session


async def get_tenant_db(
    company_id: Annotated[UUID, Query(description="Active tenant company id")],
) -> AsyncIterator[AsyncSession]:
    """FastAPI dependency: session bound to the authenticated tenant.

    The `company_id` query parameter is a stand-in until task 2.x derives it from
    the verified JWT. It is deliberately *not* trusted from arbitrary payloads;
    the auth layer will source it from the token subject, not the request body.
    """
    async with tenant_session(company_id) as session:
        yield session


async def get_bypass_rls_db() -> AsyncIterator[AsyncSession]:
    """FastAPI dependency: audited cross-tenant session (login/register/admin)."""
    async with bypass_rls_session() as session:
        yield session


async def dispose_engine() -> None:
    """Dispose the engine and its pooled connections (called on shutdown)."""
    await engine.dispose()
