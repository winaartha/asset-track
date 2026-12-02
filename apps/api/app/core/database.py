"""Async SQLAlchemy 2.0 engine/session factory.

The engine connects as `app_user` (`NOBYPASSRLS`). Tenant context binding
(`SET LOCAL app.current_company_id`, `SET LOCAL app.bypass_rls`) lives in
`app.core.database`'s consumers and is implemented in task 2.2; this module only
provides the engine and session primitives they build on.
"""

from __future__ import annotations

from collections.abc import AsyncIterator

from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import get_settings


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
    """Raw session dependency.

    Task 2.2 adds `get_tenant_db()` / `get_bypass_rls_db()` which wrap this to
    bind tenant context per transaction. Do not use directly in tenant routes.
    """
    async with AsyncSessionLocal() as session:
        yield session


async def dispose_engine() -> None:
    """Dispose the engine and its pooled connections (called on shutdown)."""
    await engine.dispose()
