"""Shared authentication/RBAC FastAPI dependencies (module 02, task 2.2).

These are the building blocks every authenticated backend module uses:

- :func:`get_current_user` verifies the Bearer JWT *and* re-reads the user and
  company from the database on every request. Deactivating a user or suspending
  a company therefore takes effect immediately, even while a 15-minute access
  token is still alive.
- :func:`require_roles` is a dependency factory for declarative role guards.
- :func:`assert_office_access` enforces the Single-Office scope for
  ``office_admin``/``inventory_manager`` while company-level roles may work
  across offices of the same company (company isolation itself is enforced by
  PostgreSQL RLS via :func:`get_current_tenant_db`).
- :func:`get_current_tenant_db` provides a session bound to the authenticated
  user's company, ready for tenant-scoped endpoints.
"""

from __future__ import annotations

from collections.abc import AsyncIterator, Awaitable, Callable
from typing import Annotated
from uuid import UUID

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db_session, tenant_session
from app.core.errors import ForbiddenError, UnauthorizedError
from app.core.security import decode_access_token
from app.db.models import Company, User, UserRole

# ``auto_error=False`` lets us answer with the standardized error envelope
# (401 MISSING_TOKEN) instead of FastAPI's plain 403.
bearer_scheme = HTTPBearer(auto_error=False, description="JWT access token")

# Roles that may act across every office of their company.
COMPANY_WIDE_ROLES = frozenset(
    {UserRole.SUPER_ADMIN, UserRole.COMPANY_OWNER, UserRole.COMPANY_ADMIN}
)
# Roles bound to exactly one office (enforced by the DB CHECK constraints too).
OFFICE_SCOPED_ROLES = frozenset(
    {UserRole.OFFICE_ADMIN, UserRole.INVENTORY_MANAGER}
)

ACTIVE_COMPANY_STATUS = "active"


async def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> User:
    """Resolve a Bearer access token to a currently-valid user.

    Checks performed on every request (not only at login):

    - the token signature/claims are valid and it is an ``access`` token;
    - the user still exists and is active & email-verified;
    - role/company/office claims still match the database (stale-token guard);
    - the user's company is still ``active`` (suspended tenants are blocked).
    """
    if credentials is None:
        raise UnauthorizedError("Token akses diperlukan.", code="MISSING_TOKEN")
    if credentials.scheme.lower() != "bearer":
        raise UnauthorizedError("Skema autentikasi tidak didukung.", code="INVALID_TOKEN")

    claims = decode_access_token(credentials.credentials)
    user = await session.get(User, claims.user_id)
    if user is None or not user.is_active:
        raise UnauthorizedError("Sesi tidak valid atau akun tidak aktif.", code="INVALID_TOKEN")
    if not user.is_email_verified:
        raise UnauthorizedError("Email belum diverifikasi.", code="EMAIL_NOT_VERIFIED")
    if (
        user.role != claims.role
        or user.company_id != claims.company_id
        or user.office_id != claims.office_id
    ):
        raise UnauthorizedError(
            "Sesi tidak lagi valid. Silakan login kembali.",
            code="STALE_TOKEN",
        )

    if user.company_id is not None:
        company_status = await session.scalar(
            select(Company.status).where(Company.id == user.company_id)
        )
        if company_status != ACTIVE_COMPANY_STATUS:
            raise UnauthorizedError(
                "Perusahaan Anda tidak aktif. Hubungi administrator platform.",
                code="COMPANY_INACTIVE",
            )

    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_roles(
    *allowed_roles: UserRole | str,
) -> Callable[..., Awaitable[User]]:
    """Build a dependency that allows only the given roles.

    Usage::

        @router.get("/company/settings")
        async def settings(
            user: Annotated[User, Depends(require_roles(UserRole.COMPANY_OWNER))],
        ) -> ...:
            ...

    The guard returns the authenticated user so an endpoint can use one
    parameter for both the role check and the actor identity.
    """
    roles = frozenset(UserRole(role) for role in allowed_roles)
    if not roles:
        raise ValueError("require_roles() needs at least one role")

    async def guard(current_user: CurrentUser) -> User:
        if current_user.role not in roles:
            raise ForbiddenError(
                "Role Anda tidak diizinkan mengakses sumber daya ini.",
                code="ROLE_FORBIDDEN",
                details={
                    "required_roles": sorted(role.value for role in roles),
                    "current_role": current_user.role.value,
                },
            )
        return current_user

    return guard


def assert_office_access(
    office_id: UUID | None,
    current_user: User,
) -> None:
    """Enforce the office scope of a request.

    - ``company_owner``/``company_admin``/``super_admin`` may target any office
      of their company (company isolation is additionally enforced by RLS in
      :func:`get_current_tenant_db`).
    - ``office_admin``/``inventory_manager`` may only target their own
      ``current_user.office_id``; a missing/mismatched office is rejected.
    """
    if current_user.role in COMPANY_WIDE_ROLES:
        return
    if current_user.role in OFFICE_SCOPED_ROLES:
        if (
            office_id is None
            or current_user.office_id is None
            or office_id != current_user.office_id
        ):
            raise ForbiddenError(
                "Anda hanya dapat mengakses kantor tempat Anda terdaftar.",
                code="OFFICE_ACCESS_DENIED",
                details={"office_id": str(current_user.office_id)},
            )
        return
    # Defensive: a role added later must opt in explicitly.
    raise ForbiddenError(
        "Role Anda tidak memiliki akses ke kantor ini.",
        code="OFFICE_ACCESS_DENIED",
    )


async def get_current_tenant_db(
    current_user: CurrentUser,
) -> AsyncIterator[AsyncSession]:
    """Yield a session whose RLS context is the authenticated user's company.

    Platform ``super_admin`` accounts have no company; they must use the audited
    bypass session in their own console endpoints instead.
    """
    if current_user.company_id is None:
        raise ForbiddenError(
            "Endpoint ini memerlukan konteks perusahaan.",
            code="TENANT_CONTEXT_REQUIRED",
        )
    async with tenant_session(current_user.company_id) as session:
        yield session


TenantSession = Annotated[AsyncSession, Depends(get_current_tenant_db)]

__all__ = [
    "ACTIVE_COMPANY_STATUS",
    "COMPANY_WIDE_ROLES",
    "CurrentUser",
    "OFFICE_SCOPED_ROLES",
    "TenantSession",
    "assert_office_access",
    "bearer_scheme",
    "get_current_tenant_db",
    "get_current_user",
    "require_roles",
]
