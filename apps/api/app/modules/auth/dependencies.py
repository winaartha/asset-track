"""Rate-limit dependencies for the auth endpoints.

Shared authentication/RBAC dependencies (``get_current_user``,
``require_roles``, ``assert_office_access`` and ``get_current_tenant_db``) live
in :mod:`app.core.dependencies` so every module can import them without
depending on the auth module. They are re-exported here for backwards
compatibility with callers that already import from this module.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import Depends, Request

from app.core.config import get_settings
from app.core.dependencies import CurrentUser, bearer_scheme, get_current_user
from app.core.rate_limit import enforce_rate_limit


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
