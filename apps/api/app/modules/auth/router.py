"""``/api/v1/auth/*`` endpoints (module 02, task 2.1).

All routes run through the audited ``get_bypass_rls_db`` session because they
happen before (or outside) a tenant context. Emails are scheduled as background
tasks so they are attempted only after the service commits its transaction.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Request, Response, status
from fastapi.responses import HTMLResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.database import get_bypass_rls_db
from app.core.dependencies import CurrentUser
from app.core.email import EmailAdapter, get_email_adapter
from app.core.errors import InvalidTokenError
from app.core.rate_limit import client_ip
from app.db.models import Company, Office
from app.modules.auth import service
from app.modules.auth.dependencies import (
    ForgotPasswordRateLimit,
    LoginRateLimit,
    VerifyEmailRateLimit,
)
from app.modules.auth.emails import (
    build_password_reset_email,
    build_verification_email,
)
from app.modules.auth.pages import (
    render_password_reset_page,
    render_verification_page,
)
from app.modules.auth.schemas import (
    ChangePasswordRequest,
    ForgotPasswordRequest,
    LoginRequest,
    LoginResponse,
    LogoutRequest,
    MeResponse,
    MessageResponse,
    RefreshTokenRequest,
    RegisterRequest,
    RegisterResponse,
    ResetPasswordRequest,
    TokenPair,
    UserProfile,
    VerifyEmailRequest,
)

router = APIRouter(prefix="/auth", tags=["auth"])

SessionDep = Annotated[AsyncSession, Depends(get_bypass_rls_db)]
SettingsDep = Annotated[Settings, Depends(get_settings)]
EmailDep = Annotated[EmailAdapter, Depends(get_email_adapter)]

GENERIC_RESET_MESSAGE = "Jika email terdaftar dan aktif, instruksi reset kata sandi telah dikirim."

_HTML_HEADERS = {
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
}


def _html_response(html: str, *, status_code: int = status.HTTP_200_OK) -> HTMLResponse:
    return HTMLResponse(content=html, status_code=status_code, headers=_HTML_HEADERS)


async def _dispatch_email(
    adapter: EmailAdapter,
    *,
    to: str,
    subject: str,
    text: str,
    html: str,
) -> None:
    # ``send_safe`` logs instead of raising: a broken SMTP server must never
    # surface as a failed registration/login response.
    await adapter.send_safe(to, subject, text, body_html=html)


@router.post(
    "/register",
    status_code=status.HTTP_201_CREATED,
    response_model=RegisterResponse,
    summary="Registrasi perusahaan dan pemilik awal",
)
async def register(
    payload: RegisterRequest,
    background_tasks: BackgroundTasks,
    session: SessionDep,
    settings: SettingsDep,
    email: EmailDep,
) -> RegisterResponse:
    result = await service.register_company(
        session,
        name=payload.name,
        email=payload.email,
        password=payload.password,
        company_name=payload.company_name,
        office_name=payload.office_name,
        settings=settings,
        office_code=payload.office_code,
    )
    subject, text, html = build_verification_email(
        settings,
        name=result.user.name,
        token=result.verification_token,
    )
    background_tasks.add_task(
        _dispatch_email,
        email,
        to=result.user.email,
        subject=subject,
        text=text,
        html=html,
    )
    return RegisterResponse(
        message="Registrasi berhasil. Silakan verifikasi email Anda sebelum login.",
        user=UserProfile.from_user(result.user),
    )


@router.post(
    "/login",
    response_model=LoginResponse,
    summary="Login dengan email dan kata sandi",
)
async def login(
    payload: LoginRequest,
    request: Request,
    session: SessionDep,
    settings: SettingsDep,
    _rate_limit: LoginRateLimit,
) -> LoginResponse:
    issued = await service.login(
        session,
        email=payload.email,
        password=payload.password,
        settings=settings,
        user_agent=request.headers.get("user-agent"),
        ip_address=client_ip(request),
    )
    return LoginResponse(
        access_token=issued.access_token,
        refresh_token=issued.refresh_token,
        expires_in=issued.expires_in,
        user=UserProfile.from_user(issued.user),
    )


@router.post(
    "/refresh",
    response_model=TokenPair,
    summary="Rotasi refresh token (sekali pakai)",
)
async def refresh(
    payload: RefreshTokenRequest,
    request: Request,
    session: SessionDep,
    settings: SettingsDep,
) -> TokenPair:
    issued = await service.refresh(
        session,
        raw_refresh_token=payload.refresh_token,
        settings=settings,
        user_agent=request.headers.get("user-agent"),
        ip_address=client_ip(request),
    )
    return TokenPair(
        access_token=issued.access_token,
        refresh_token=issued.refresh_token,
        expires_in=issued.expires_in,
    )


@router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Cabut refresh token aktif",
)
async def logout(payload: LogoutRequest, session: SessionDep) -> Response:
    await service.logout(session, raw_refresh_token=payload.refresh_token)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/verify-email",
    response_model=MessageResponse,
    summary="Verifikasi email dengan token sekali pakai",
)
async def verify_email(
    payload: VerifyEmailRequest,
    session: SessionDep,
    _rate_limit: VerifyEmailRateLimit,
) -> MessageResponse:
    await service.verify_email(session, raw_token=payload.token)
    return MessageResponse(message="Email berhasil diverifikasi. Anda dapat login sekarang.")


@router.get(
    "/verify-email",
    response_class=HTMLResponse,
    include_in_schema=False,
    summary="Verifikasi email lewat tautan klik email",
)
async def verify_email_link(
    session: SessionDep,
    _rate_limit: VerifyEmailRateLimit,
    token: str = "",
) -> HTMLResponse:
    try:
        await service.verify_email(session, raw_token=token)
    except InvalidTokenError:
        return _html_response(
            render_verification_page(verified=False, token=token),
            status_code=status.HTTP_400_BAD_REQUEST,
        )
    return _html_response(render_verification_page(verified=True))


@router.post(
    "/forgot-password",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=MessageResponse,
    summary="Minta tautan reset kata sandi",
)
async def forgot_password(
    payload: ForgotPasswordRequest,
    background_tasks: BackgroundTasks,
    session: SessionDep,
    settings: SettingsDep,
    email: EmailDep,
    _rate_limit: ForgotPasswordRateLimit,
) -> MessageResponse:
    created = await service.create_password_reset_token(
        session,
        email=payload.email,
        settings=settings,
    )
    if created is not None:
        user, token = created
        subject, text, html = build_password_reset_email(
            settings,
            name=user.name,
            token=token,
        )
        background_tasks.add_task(
            _dispatch_email,
            email,
            to=user.email,
            subject=subject,
            text=text,
            html=html,
        )
    return MessageResponse(message=GENERIC_RESET_MESSAGE)


@router.post(
    "/reset-password",
    response_model=MessageResponse,
    summary="Reset kata sandi dengan token sekali pakai",
)
async def reset_password(
    payload: ResetPasswordRequest,
    session: SessionDep,
) -> MessageResponse:
    await service.reset_password(
        session,
        raw_token=payload.token,
        new_password=payload.new_password,
    )
    return MessageResponse(message="Kata sandi berhasil diperbarui. Silakan login kembali.")


@router.get(
    "/reset-password",
    response_class=HTMLResponse,
    include_in_schema=False,
    summary="Halaman pembuka reset kata sandi dari tautan email",
)
async def reset_password_link(token: str = "") -> HTMLResponse:
    if not token.strip():
        return _html_response(
            render_password_reset_page(token=""),
            status_code=status.HTTP_400_BAD_REQUEST,
        )
    return _html_response(render_password_reset_page(token=token))


@router.post(
    "/change-password",
    response_model=LoginResponse,
    summary="Ubah kata sandi pengguna yang sedang login",
)
async def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    user: CurrentUser,
    session: SessionDep,
    settings: SettingsDep,
) -> LoginResponse:
    issued = await service.change_password(
        session,
        user_id=user.id,
        current_password=payload.current_password,
        new_password=payload.new_password,
        settings=settings,
        user_agent=request.headers.get("user-agent"),
        ip_address=client_ip(request),
    )
    return LoginResponse(
        access_token=issued.access_token,
        refresh_token=issued.refresh_token,
        expires_in=issued.expires_in,
        user=UserProfile.from_user(issued.user),
    )


@router.get(
    "/me",
    response_model=MeResponse,
    summary="Profil pengguna yang sedang login",
)
async def me(user: CurrentUser, session: SessionDep) -> MeResponse:
    company = await session.get(Company, user.company_id) if user.company_id else None
    office = await session.get(Office, user.office_id) if user.office_id else None
    return MeResponse.from_user(user, company, office)


__all__ = ["router"]
