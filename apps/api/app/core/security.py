"""Cryptographic primitives for authentication (module 02, task 1.3).

One place for everything that signs, hashes or compares secrets:

- **Passwords** use Argon2id via ``argon2-cffi``. The OWASP baseline parameters
  are pinned explicitly (64 MiB memory, 3 iterations, 4 lanes) so a library
  upgrade cannot silently weaken existing hashes.
- **Access tokens** are short-lived HMAC JWTs carrying ``sub`` (user id),
  ``role``, ``company_id`` and ``office_id`` plus standard ``iat``/``exp``/
  ``jti``/``type`` claims. Only the allow-listed HMAC algorithms are accepted on
  decode, which prevents ``alg: none``/algorithm-confusion attacks.
- **Opaque tokens** (refresh, email verification, password reset, invitations)
  are random URL-safe strings; only their SHA-256 hex digest is persisted, so a
  database leak cannot be replayed. Use :func:`verify_token_hash` for constant-
  time comparison.

Invalid input never leaks which check failed: callers see a generic
``UnauthorizedError`` (HTTP 401) for bad/expired access tokens, and
``verify_password`` simply returns ``False``.
"""

from __future__ import annotations

import hashlib
import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from app.core.config import Settings, get_settings
from app.core.errors import UnauthorizedError
from app.db.models import UserRole

# Minimum random-token size: 256 bits is plenty for a single-use token and keeps
# the URL-safe encoding compact for links and emails.
DEFAULT_TOKEN_BYTES = 32
MIN_TOKEN_BYTES = 16

ACCESS_TOKEN_TYPE = "access"
ALLOWED_JWT_ALGORITHMS = frozenset({"HS256", "HS384", "HS512"})

# OWASP Password Storage Cheat Sheet baseline for Argon2id (m=64 MiB, t=3, p=4).
PASSWORD_HASHER = PasswordHasher(
    time_cost=3,
    memory_cost=65536,
    parallelism=4,
    hash_len=32,
    salt_len=16,
)


# --------------------------------------------------------------------------- #
# Password hashing
# --------------------------------------------------------------------------- #


def hash_password(password: str) -> str:
    """Hash a plaintext password with Argon2id (random salt per call)."""
    if not password:
        raise ValueError("password must not be empty")
    return PASSWORD_HASHER.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    """Return ``True`` only when `password` matches `password_hash`.

    Malformed/unknown hash formats return ``False`` instead of raising, so a
    corrupt database row cannot turn into a 500 on the login endpoint.
    """
    try:
        return PASSWORD_HASHER.verify(password_hash, password)
    except (VerificationError, InvalidHashError):
        return False


def password_needs_rehash(password_hash: str) -> bool:
    """Whether a stored hash uses obsolete parameters and should be upgraded."""
    try:
        return PASSWORD_HASHER.check_needs_rehash(password_hash)
    except InvalidHashError:
        return True


# --------------------------------------------------------------------------- #
# Access tokens (JWT)
# --------------------------------------------------------------------------- #


@dataclass(frozen=True, slots=True)
class AccessTokenClaims:
    """Validated claims of an access token, ready for RBAC/tenant decisions."""

    user_id: UUID
    role: UserRole
    company_id: UUID | None
    office_id: UUID | None
    token_id: UUID
    issued_at: datetime
    expires_at: datetime


def _jwt_settings(settings: Settings | None) -> Settings:
    settings = settings or get_settings()
    if settings.jwt_algorithm not in ALLOWED_JWT_ALGORITHMS:
        raise ValueError(
            f"unsupported JWT algorithm {settings.jwt_algorithm!r}; "
            f"expected one of {sorted(ALLOWED_JWT_ALGORITHMS)}"
        )
    if not settings.jwt_secret_key.strip():
        raise ValueError("JWT_SECRET_KEY must not be empty")
    return settings


def _uuid_claim(value: UUID | str | None, field: str) -> str | None:
    """Normalize an optional UUID claim to its canonical string form."""
    if value is None:
        return None
    try:
        return str(UUID(str(value)))
    except (AttributeError, TypeError, ValueError) as exc:
        raise ValueError(f"{field} must be a UUID") from exc


def _parse_uuid(value: Any, field: str) -> UUID:
    if not isinstance(value, str):
        raise ValueError(f"{field} must be a UUID string")
    return UUID(value)


def _parse_datetime(value: Any, field: str) -> datetime:
    if isinstance(value, datetime):
        return value.astimezone(UTC)
    if isinstance(value, (int, float)):
        return datetime.fromtimestamp(value, tz=UTC)
    raise ValueError(f"{field} must be a numeric timestamp")


def create_access_token(
    user_id: UUID | str,
    role: UserRole | str,
    company_id: UUID | str | None = None,
    office_id: UUID | str | None = None,
    *,
    expires_delta: timedelta | None = None,
    settings: Settings | None = None,
) -> str:
    """Sign a short-lived access token for `user_id`.

    ``company_id``/``office_id`` are ``None`` for a platform ``super_admin``;
    the role/company/office integrity contract itself is enforced by the
    database CHECK constraints.
    """
    settings = _jwt_settings(settings)
    now = datetime.now(UTC)
    expires_at = now + (
        expires_delta
        if expires_delta is not None
        else timedelta(minutes=settings.jwt_access_token_expire_minutes)
    )
    payload = {
        "sub": _uuid_claim(user_id, "user_id"),
        "role": UserRole(role).value,
        "company_id": _uuid_claim(company_id, "company_id"),
        "office_id": _uuid_claim(office_id, "office_id"),
        "type": ACCESS_TOKEN_TYPE,
        "jti": str(uuid.uuid4()),
        "iat": now,
        "exp": expires_at,
    }
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def decode_access_token(
    token: str, *, settings: Settings | None = None
) -> AccessTokenClaims:
    """Verify an access token and return its typed claims.

    Raises :class:`UnauthorizedError` (HTTP 401) for expired, tampered,
    malformed or non-access tokens. Never expose the underlying PyJWT error.
    """
    settings = _jwt_settings(settings)
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret_key,
            algorithms=[settings.jwt_algorithm],
            options={
                "require": [
                    "sub",
                    "role",
                    "type",
                    "jti",
                    "iat",
                    "exp",
                ]
            },
        )
    except jwt.PyJWTError as exc:
        raise UnauthorizedError(
            "Token akses tidak valid atau sudah kedaluwarsa.",
            code="INVALID_TOKEN",
        ) from exc

    try:
        if payload["type"] != ACCESS_TOKEN_TYPE:
            raise ValueError("unexpected token type")
        # `super_admin` carries null scope, so presence (not truthiness) is what
        # matters: a token must always state both keys.
        if "company_id" not in payload or "office_id" not in payload:
            raise ValueError("missing tenant scope claims")
        return AccessTokenClaims(
            user_id=_parse_uuid(payload["sub"], "sub"),
            role=UserRole(payload["role"]),
            company_id=(
                None
                if payload["company_id"] is None
                else _parse_uuid(payload["company_id"], "company_id")
            ),
            office_id=(
                None
                if payload["office_id"] is None
                else _parse_uuid(payload["office_id"], "office_id")
            ),
            token_id=_parse_uuid(payload["jti"], "jti"),
            issued_at=_parse_datetime(payload["iat"], "iat"),
            expires_at=_parse_datetime(payload["exp"], "exp"),
        )
    except (KeyError, TypeError, ValueError) as exc:
        raise UnauthorizedError(
            "Token akses tidak valid atau sudah kedaluwarsa.",
            code="INVALID_TOKEN",
        ) from exc


# --------------------------------------------------------------------------- #
# Opaque one-shot tokens
# --------------------------------------------------------------------------- #


def generate_token(nbytes: int = DEFAULT_TOKEN_BYTES) -> str:
    """Generate a cryptographically secure, URL-safe one-shot token."""
    if nbytes < MIN_TOKEN_BYTES:
        raise ValueError(f"nbytes must be at least {MIN_TOKEN_BYTES}")
    return secrets.token_urlsafe(nbytes)


def hash_token(token: str) -> str:
    """Return the SHA-256 hex digest stored in the database (64 chars)."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def verify_token_hash(token: str, expected_hash: str) -> bool:
    """Constant-time comparison of a raw token against a stored digest."""
    return secrets.compare_digest(hash_token(token), expected_hash)


__all__ = [
    "ACCESS_TOKEN_TYPE",
    "ALLOWED_JWT_ALGORITHMS",
    "DEFAULT_TOKEN_BYTES",
    "MIN_TOKEN_BYTES",
    "PASSWORD_HASHER",
    "AccessTokenClaims",
    "create_access_token",
    "decode_access_token",
    "generate_token",
    "hash_password",
    "hash_token",
    "password_needs_rehash",
    "verify_password",
    "verify_token_hash",
]
