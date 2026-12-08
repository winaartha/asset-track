"""FastAPI dependencies for the auth module (module 02, tasks 2.1-2.2).

``get_current_user`` is introduced here because task 2.1 exposes
``GET /auth/me``; task 2.2 layers ``require_roles``/``assert_office_access`` on
top of it. The rate-limit dependencies are deliberately tiny so they can be
reused by the login/forgot-password/verify-email routes without extra imports.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_bypass_rls_db
from app.core.errors import UnauthorizedError
from app.core.rate_limit import enforce_rate_limit
from app.core.security import decode_access_token
from app.db.models import User

# ``auto_error=False`` lets us answer with the standardized error envelope
# (401 MISSING_TOKEN) instead of FastAPI's plain 403.
bearer_scheme = HTTPBearer(auto_error=False, description="JWT access token")


async def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    session: Annotated[AsyncSession, Depends(get_bypass_rls_db)],
) -> User:
    """Resolve the Bearer access token to an active, verified user.

    The token claims are compared with the database row so a role/office change
    cannot keep working through an old 15-minute access token.
    """
    if credentials is None:
        raise UnauthorizedError("Token akses diperlukan.", code="MISSING_TOKEN")
    if credentials.scheme.lower() != "bearer":
        raise UnauthorizedError("Skema autentikasi tidak didukung.", code="INVALID_TOKEN")

    claims = decode_access_token(credentials.credentials)
    user = await session.get(User, claims.user_id)
    if user is None or not user.is_active:
        raise UnauthorizedError("Sesi tidak valid.", code="INVALID_TOKEN")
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
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


async def login_rate_limit(request: Request) -> None:
    settings = get_settings()
    await enforce_rate_limit(
        request,
        scope="auth:login",
        limit=settings.auth_login_rate_limit,
        window_seconds=settings.auth_rate_limit_window_seconds,
    )


async def forgot_password_rate_limit(request: Request) -> None:
    settings = get_settings()
    await enforce_rate_limit(
        request,
        scope="auth:forgot-password",
        limit=settings.auth_forgot_password_rate_limit,
        window_seconds=settings.auth_rate_limit_window_seconds,
    )


async def verify_email_rate_limit(request: Request) -> None:
    settings = get_settings()
    await enforce_rate_limit(
        request,
        scope="auth:verify-email",
        limit=settings.auth_verify_email_rate_limit,
        window_seconds=settings.auth_rate_limit_window_seconds,
    )


LoginRateLimit = Annotated[None, Depends(login_rate_limit)]
ForgotPasswordRateLimit = Annotated[None, Depends(forgot_password_rate_limit)]
VerifyEmailRateLimit = Annotated[None, Depends(verify_email_rate_limit)]

__all__ = [
    "CurrentUser",
    "ForgotPasswordRateLimit",
    "LoginRateLimit",
    "VerifyEmailRateLimit",
    "bearer_scheme",
    "forgot_password_rate_limit",
    "get_current_user",
    "login_rate_limit",
    "verify_email_rate_limit",
]
