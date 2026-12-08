"""Business logic for the auth module (module 02, task 2.1).

Everything here runs inside an audited ``bypass_rls_session`` because login,
registration, refresh, email verification and password reset happen before (or
outside) a tenant context exists. Writes commit explicitly so the endpoint can
schedule the transactional email *after* the row is durable.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import (
    AppError,
    ConflictError,
    ForbiddenError,
    InvalidTokenError,
    UnauthorizedError,
    ValidationFailedError,
)
from app.core.security import (
    create_access_token,
    generate_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.db.models import (
    AssetCategory,
    AuthToken,
    AuthTokenPurpose,
    Company,
    Office,
    RefreshToken,
    Subscription,
    SubscriptionPlan,
    User,
    UserRole,
)
from app.db.seeds import DEFAULT_ASSET_CATEGORIES

DEFAULT_OFFICE_CODE = "MAIN"


# --------------------------------------------------------------------------- #
# Results
# --------------------------------------------------------------------------- #


@dataclass(frozen=True, slots=True)
class RegistrationResult:
    user: User
    company: Company
    office: Office
    verification_token: str


@dataclass(frozen=True, slots=True)
class IssuedSession:
    user: User
    access_token: str
    refresh_token: str
    expires_in: int


# --------------------------------------------------------------------------- #
# Helpers
# --------------------------------------------------------------------------- #


def normalize_email(email: str) -> str:
    """Emails are stored and compared lower-cased (see ``uq_users_email_lower``)."""
    return email.strip().lower()


def _truncate(value: str | None, limit: int) -> str | None:
    return value[:limit] if value else None


def _purpose(purpose: AuthTokenPurpose) -> str:
    return purpose.value


async def _find_user_by_email(session: AsyncSession, email: str) -> User | None:
    return await session.scalar(
        select(User).where(func.lower(User.email) == normalize_email(email))
    )


async def _revoke_refresh_tokens(
    session: AsyncSession, *, user_id: UUID, now: datetime, family_id: UUID | None = None
) -> None:
    statement = update(RefreshToken).where(
        RefreshToken.user_id == user_id,
        RefreshToken.revoked_at.is_(None),
    )
    if family_id is not None:
        statement = statement.where(RefreshToken.family_id == family_id)
    await session.execute(statement.values(revoked_at=now))


async def _consume_token(
    session: AsyncSession,
    raw_token: str,
    purpose: AuthTokenPurpose,
    *,
    now: datetime,
) -> AuthToken:
    """Lock and validate a one-shot token; callers mark ``used_at`` themselves."""
    row = await session.scalar(
        select(AuthToken)
        .where(
            AuthToken.token_hash == hash_token(raw_token),
            AuthToken.purpose == _purpose(purpose),
        )
        .with_for_update()
    )
    if row is None or row.used_at is not None or row.expires_at <= now:
        raise InvalidTokenError()
    return row


# --------------------------------------------------------------------------- #
# Registration
# --------------------------------------------------------------------------- #


async def register_company(
    session: AsyncSession,
    *,
    name: str,
    email: str,
    password: str,
    company_name: str,
    office_name: str,
    settings: Settings,
    office_code: str = DEFAULT_OFFICE_CODE,
) -> RegistrationResult:
    """Atomically bootstrap company + office + Free plan + categories + owner."""
    normalized_email = normalize_email(email)

    existing_user = await session.scalar(
        select(User.id).where(func.lower(User.email) == normalized_email)
    )
    existing_company = await session.scalar(
        select(Company.id).where(func.lower(Company.email) == normalized_email)
    )
    if existing_user is not None or existing_company is not None:
        raise ConflictError(
            "Email sudah terdaftar. Gunakan email lain atau login.",
            code="EMAIL_TAKEN",
        )

    plan = await session.scalar(
        select(SubscriptionPlan).where(
            SubscriptionPlan.code == "free",
            SubscriptionPlan.is_active.is_(True),
        )
    )
    if plan is None:
        raise AppError(
            "Paket Free belum dikonfigurasi pada platform.",
            status_code=500,
            code="PLAN_NOT_CONFIGURED",
        )

    now = datetime.now(UTC)
    company = Company(
        id=uuid.uuid4(),
        name=company_name.strip(),
        email=normalized_email,
        status="active",
    )
    office = Office(
        id=uuid.uuid4(),
        company_id=company.id,
        name=office_name.strip(),
        code=(office_code.strip().upper() or DEFAULT_OFFICE_CODE),
        is_primary=True,
        is_active=True,
    )
    user = User(
        id=uuid.uuid4(),
        company_id=company.id,
        office_id=None,
        name=name.strip(),
        email=normalized_email,
        password_hash=hash_password(password),
        role=UserRole.COMPANY_OWNER,
        is_email_verified=False,
        is_active=True,
    )
    subscription = Subscription(
        id=uuid.uuid4(),
        company_id=company.id,
        plan_id=plan.id,
        status="active",
        current_period_start=now,
    )

    raw_token = generate_token()
    auth_token = AuthToken(
        id=uuid.uuid4(),
        user_id=user.id,
        purpose=_purpose(AuthTokenPurpose.EMAIL_VERIFICATION),
        token_hash=hash_token(raw_token),
        expires_at=now + timedelta(hours=settings.email_verification_token_expire_hours),
    )

    try:
        session.add(company)
        await session.flush()
        session.add_all(
            [
                office,
                subscription,
                user,
                *[
                    AssetCategory(
                        id=uuid.uuid4(),
                        company_id=company.id,
                        name=category_name,
                        description=description,
                    )
                    for category_name, description in DEFAULT_ASSET_CATEGORIES
                ],
            ]
        )
        await session.flush()
        session.add(auth_token)
        await session.commit()
    except IntegrityError as exc:
        # The pre-checks above are best-effort; the unique indexes are the real
        # guard against concurrent duplicate registrations.
        await session.rollback()
        raise ConflictError(
            "Email sudah terdaftar. Gunakan email lain atau login.",
            code="EMAIL_TAKEN",
        ) from exc

    return RegistrationResult(
        user=user,
        company=company,
        office=office,
        verification_token=raw_token,
    )


# --------------------------------------------------------------------------- #
# Login / refresh / logout
# --------------------------------------------------------------------------- #


def _issue_session(
    session: AsyncSession,
    user: User,
    settings: Settings,
    *,
    now: datetime,
    family_id: UUID,
    user_agent: str | None,
    ip_address: str | None,
) -> IssuedSession:
    access_token = create_access_token(
        user.id,
        user.role,
        user.company_id,
        user.office_id,
        settings=settings,
    )
    raw_refresh = generate_token()
    session.add(
        RefreshToken(
            id=uuid.uuid4(),
            user_id=user.id,
            token_hash=hash_token(raw_refresh),
            family_id=family_id,
            issued_at=now,
            expires_at=now + timedelta(days=settings.jwt_refresh_token_expire_days),
            user_agent=_truncate(user_agent, 255),
            ip_address=_truncate(ip_address, 45),
        )
    )
    return IssuedSession(
        user=user,
        access_token=access_token,
        refresh_token=raw_refresh,
        expires_in=settings.jwt_access_token_expire_minutes * 60,
    )


async def login(
    session: AsyncSession,
    *,
    email: str,
    password: str,
    settings: Settings,
    user_agent: str | None,
    ip_address: str | None,
) -> IssuedSession:
    user = await _find_user_by_email(session, email)
    if user is None or not verify_password(password, user.password_hash):
        raise UnauthorizedError(
            "Email atau kata sandi salah.",
            code="INVALID_CREDENTIALS",
        )
    if not user.is_active:
        raise ForbiddenError(
            "Akun Anda tidak aktif. Hubungi administrator perusahaan.",
            code="ACCOUNT_INACTIVE",
        )
    if not user.is_email_verified:
        raise ForbiddenError(
            "Email belum diverifikasi. Periksa kotak masuk Anda.",
            code="EMAIL_NOT_VERIFIED",
        )

    now = datetime.now(UTC)
    user.last_login_at = now
    issued = _issue_session(
        session,
        user,
        settings,
        now=now,
        family_id=uuid.uuid4(),
        user_agent=user_agent,
        ip_address=ip_address,
    )
    await session.commit()
    return issued


async def refresh(
    session: AsyncSession,
    *,
    raw_refresh_token: str,
    settings: Settings,
    user_agent: str | None,
    ip_address: str | None,
) -> IssuedSession:
    """Rotate a refresh token; replaying a revoked/expired one kills the family."""
    now = datetime.now(UTC)
    row = await session.scalar(
        select(RefreshToken)
        .where(RefreshToken.token_hash == hash_token(raw_refresh_token))
        .with_for_update()
    )
    if row is None:
        raise UnauthorizedError(
            "Refresh token tidak valid.",
            code="INVALID_REFRESH_TOKEN",
        )

    if row.revoked_at is not None or row.expires_at <= now:
        # Reuse detection: revoke every still-active token in this rotation
        # chain, then reject. The client must log in again.
        await _revoke_refresh_tokens(
            session, user_id=row.user_id, family_id=row.family_id, now=now
        )
        await session.commit()
        raise UnauthorizedError(
            "Sesi telah berakhir. Silakan login kembali.",
            code="REFRESH_TOKEN_REUSED",
        )

    user = await session.get(User, row.user_id)
    if user is None or not user.is_active or not user.is_email_verified:
        await _revoke_refresh_tokens(
            session, user_id=row.user_id, family_id=row.family_id, now=now
        )
        await session.commit()
        raise UnauthorizedError(
            "Sesi tidak lagi valid. Silakan login kembali.",
            code="INVALID_REFRESH_TOKEN",
        )

    issued = _issue_session(
        session,
        user,
        settings,
        now=now,
        family_id=row.family_id,
        user_agent=user_agent,
        ip_address=ip_address,
    )
    row.revoked_at = now
    row.replaced_by_token_hash = hash_token(issued.refresh_token)
    await session.commit()
    return issued


async def logout(session: AsyncSession, *, raw_refresh_token: str) -> None:
    """Revoke the token's whole rotation family. Idempotent by design."""
    now = datetime.now(UTC)
    row = await session.scalar(
        select(RefreshToken)
        .where(RefreshToken.token_hash == hash_token(raw_refresh_token))
        .with_for_update()
    )
    if row is None:
        return
    await _revoke_refresh_tokens(
        session, user_id=row.user_id, family_id=row.family_id, now=now
    )
    await session.commit()


# --------------------------------------------------------------------------- #
# Email verification & password reset
# --------------------------------------------------------------------------- #


async def verify_email(
    session: AsyncSession, *, raw_token: str
) -> User:
    now = datetime.now(UTC)
    token = await _consume_token(
        session, raw_token, AuthTokenPurpose.EMAIL_VERIFICATION, now=now
    )
    user = await session.get(User, token.user_id)
    if user is None:
        raise InvalidTokenError()

    token.used_at = now
    # Any older verification link for this user becomes unusable too.
    await session.execute(
        update(AuthToken)
        .where(
            AuthToken.user_id == user.id,
            AuthToken.purpose == _purpose(AuthTokenPurpose.EMAIL_VERIFICATION),
            AuthToken.used_at.is_(None),
            AuthToken.id != token.id,
        )
        .values(used_at=now)
    )
    if not user.is_email_verified:
        user.is_email_verified = True
        user.email_verified_at = now

    await session.commit()
    return user


async def create_password_reset_token(
    session: AsyncSession,
    *,
    email: str,
    settings: Settings,
) -> tuple[User, str] | None:
    """Create a reset token for an eligible account, or return ``None``.

    Returning ``None`` for unknown/inactive/unverified accounts lets the endpoint
    answer generically and avoid account enumeration.
    """
    user = await _find_user_by_email(session, email)
    if user is None or not user.is_active or not user.is_email_verified:
        return None

    now = datetime.now(UTC)
    await session.execute(
        update(AuthToken)
        .where(
            AuthToken.user_id == user.id,
            AuthToken.purpose == _purpose(AuthTokenPurpose.PASSWORD_RESET),
            AuthToken.used_at.is_(None),
        )
        .values(used_at=now)
    )

    raw_token = generate_token()
    session.add(
        AuthToken(
            id=uuid.uuid4(),
            user_id=user.id,
            purpose=_purpose(AuthTokenPurpose.PASSWORD_RESET),
            token_hash=hash_token(raw_token),
            expires_at=now + timedelta(minutes=settings.password_reset_token_expire_minutes),
        )
    )
    await session.commit()
    return user, raw_token


async def reset_password(
    session: AsyncSession,
    *,
    raw_token: str,
    new_password: str,
) -> User:
    now = datetime.now(UTC)
    token = await _consume_token(
        session, raw_token, AuthTokenPurpose.PASSWORD_RESET, now=now
    )
    user = await session.get(User, token.user_id)
    if user is None:
        raise InvalidTokenError()

    token.used_at = now
    user.password_hash = hash_password(new_password)

    # Every other outstanding reset link and every active session dies with the
    # old password (spec: "mencabut seluruh sesi lama").
    await session.execute(
        update(AuthToken)
        .where(
            AuthToken.user_id == user.id,
            AuthToken.purpose == _purpose(AuthTokenPurpose.PASSWORD_RESET),
            AuthToken.used_at.is_(None),
            AuthToken.id != token.id,
        )
        .values(used_at=now)
    )
    await _revoke_refresh_tokens(session, user_id=user.id, now=now)

    await session.commit()
    return user


async def change_password(
    session: AsyncSession,
    *,
    user_id: UUID,
    current_password: str,
    new_password: str,
    settings: Settings,
    user_agent: str | None,
    ip_address: str | None,
) -> IssuedSession:
    """Rotate the password of the authenticated user (task 3.4).

    The current device receives a fresh token pair so the user is not logged
    out; every other refresh-token family is revoked because the old password
    may have leaked. The caller has already been authenticated by
    ``get_current_user``; this re-checks the current password so a stolen access
    token alone cannot take over the account.
    """

    user = await session.get(User, user_id)
    if user is None:
        raise UnauthorizedError(
            "Sesi tidak lagi valid. Silakan login kembali.",
            code="INVALID_TOKEN",
        )
    if not verify_password(current_password, user.password_hash):
        raise ValidationFailedError(
            "Kata sandi saat ini salah.",
            code="INVALID_CURRENT_PASSWORD",
        )
    if verify_password(new_password, user.password_hash):
        raise ValidationFailedError(
            "Kata sandi baru harus berbeda dari kata sandi saat ini.",
            code="PASSWORD_UNCHANGED",
        )

    now = datetime.now(UTC)
    user.password_hash = hash_password(new_password)
    await _revoke_refresh_tokens(session, user_id=user.id, now=now)
    issued = _issue_session(
        session,
        user,
        settings,
        now=now,
        family_id=uuid.uuid4(),
        user_agent=user_agent,
        ip_address=ip_address,
    )
    await session.commit()
    return issued


__all__ = [
    "DEFAULT_OFFICE_CODE",
    "IssuedSession",
    "RegistrationResult",
    "change_password",
    "create_password_reset_token",
    "login",
    "logout",
    "normalize_email",
    "refresh",
    "register_company",
    "reset_password",
    "verify_email",
]
