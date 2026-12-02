"""Core building blocks: settings, database, RLS engine, shared dependencies."""

from app.core.config import Settings, get_settings
from app.core.database import (
    RLS_POLICY_EXPRESSION,
    AsyncSessionLocal,
    bypass_rls_session,
    engine,
    get_bypass_rls_db,
    get_db_session,
    get_tenant_db,
    tenant_session,
)
from app.core.errors import (
    AppError,
    ConflictError,
    ForbiddenError,
    NotFoundError,
    UnauthorizedError,
    ValidationFailedError,
)
from app.core.pagination import (
    MAX_PAGE_SIZE,
    PaginatedResponse,
    PaginationParams,
    pagination_params,
)

__all__ = [
    "MAX_PAGE_SIZE",
    "AppError",
    "AsyncSessionLocal",
    "ConflictError",
    "ForbiddenError",
    "NotFoundError",
    "PaginatedResponse",
    "PaginationParams",
    "RLS_POLICY_EXPRESSION",
    "Settings",
    "UnauthorizedError",
    "ValidationFailedError",
    "bypass_rls_session",
    "engine",
    "get_bypass_rls_db",
    "get_db_session",
    "get_settings",
    "get_tenant_db",
    "pagination_params",
    "tenant_session",
]
