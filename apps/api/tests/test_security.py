"""Unit tests for ``app.core.security`` (module 02, task 1.3).

Covers password hashing, access-token signing/verification, and opaque-token
helpers. No database or network access is required.
"""

from __future__ import annotations

import hashlib
import uuid
from datetime import UTC, datetime, timedelta

import jwt
import pytest

from app.core.config import Settings
from app.core.errors import UnauthorizedError
from app.core.security import (
    create_access_token,
    decode_access_token,
    generate_token,
    hash_password,
    hash_token,
    password_needs_rehash,
    verify_password,
    verify_token_hash,
)
from app.db.models import UserRole

SETTINGS = Settings(
    jwt_secret_key="unit-test-secret-key-with-enough-entropy",
    jwt_algorithm="HS256",
    jwt_access_token_expire_minutes=15,
)


# --------------------------------------------------------------------------- #
# password hashing
# --------------------------------------------------------------------------- #


def test_password_hash_is_argon2id_and_verifiable() -> None:
    password = "correct horse battery staple"
    hashed = hash_password(password)

    assert hashed.startswith("$argon2id$")
    # A fresh random salt makes two hashes of the same password differ.
    assert hash_password(password) != hashed
    assert verify_password(password, hashed) is True
    assert verify_password("wrong password", hashed) is False
    assert password_needs_rehash(hashed) is False


def test_verify_password_is_false_for_malformed_hashes() -> None:
    # A corrupt DB row must not turn login into a 500.
    assert verify_password("anything", "not-a-hash") is False
    assert verify_password("anything", "") is False


def test_password_needs_rehash_flags_malformed_hashes() -> None:
    assert password_needs_rehash("not-a-hash") is True


def test_hash_password_rejects_empty_password() -> None:
    with pytest.raises(ValueError):
        hash_password("")


# --------------------------------------------------------------------------- #
# access tokens
# --------------------------------------------------------------------------- #


def test_access_token_roundtrip_carries_rbac_and_tenant_claims() -> None:
    user_id = uuid.uuid4()
    company_id = uuid.uuid4()
    office_id = uuid.uuid4()

    token = create_access_token(
        user_id,
        UserRole.OFFICE_ADMIN,
        company_id,
        office_id,
        settings=SETTINGS,
    )
    claims = decode_access_token(token, settings=SETTINGS)

    assert claims.user_id == user_id
    assert claims.role is UserRole.OFFICE_ADMIN
    assert claims.company_id == company_id
    assert claims.office_id == office_id
    assert isinstance(claims.token_id, uuid.UUID)
    assert claims.expires_at - claims.issued_at == timedelta(minutes=15)
    assert claims.issued_at <= datetime.now(UTC)


def test_super_admin_token_has_no_tenant_scope() -> None:
    token = create_access_token(
        uuid.uuid4(), UserRole.SUPER_ADMIN, settings=SETTINGS
    )
    claims = decode_access_token(token, settings=SETTINGS)

    assert claims.company_id is None
    assert claims.office_id is None
    assert claims.role is UserRole.SUPER_ADMIN


def test_string_inputs_are_normalized_to_uuids_and_role_values() -> None:
    user_id = uuid.uuid4()
    company_id = uuid.uuid4()

    token = create_access_token(
        str(user_id), "company_owner", str(company_id), None, settings=SETTINGS
    )
    claims = decode_access_token(token, settings=SETTINGS)

    assert claims.user_id == user_id
    assert claims.company_id == company_id
    assert claims.role is UserRole.COMPANY_OWNER


def test_expired_access_token_is_rejected() -> None:
    token = create_access_token(
        uuid.uuid4(),
        UserRole.SUPER_ADMIN,
        settings=SETTINGS,
        expires_delta=timedelta(seconds=-1),
    )

    with pytest.raises(UnauthorizedError) as excinfo:
        decode_access_token(token, settings=SETTINGS)
    assert excinfo.value.status_code == 401
    assert excinfo.value.code == "INVALID_TOKEN"


def test_tampered_access_token_is_rejected() -> None:
    token = create_access_token(
        uuid.uuid4(), UserRole.COMPANY_ADMIN, uuid.uuid4(), settings=SETTINGS
    )
    header, payload, signature = token.split(".")
    tampered = ".".join([header, payload, signature[::-1]])

    with pytest.raises(UnauthorizedError):
        decode_access_token(tampered, settings=SETTINGS)


def test_token_signed_with_another_secret_is_rejected() -> None:
    token = create_access_token(
        uuid.uuid4(), UserRole.COMPANY_ADMIN, uuid.uuid4(), settings=SETTINGS
    )
    other = Settings(
        jwt_secret_key="different-secret-key-with-at-least-32-bytes",
        jwt_algorithm="HS256",
    )

    with pytest.raises(UnauthorizedError):
        decode_access_token(token, settings=other)


def test_non_access_token_type_is_rejected() -> None:
    now = datetime.now(UTC)
    token = jwt.encode(
        {
            "sub": str(uuid.uuid4()),
            "role": "company_owner",
            "company_id": str(uuid.uuid4()),
            "office_id": None,
            "type": "refresh",
            "jti": str(uuid.uuid4()),
            "iat": now,
            "exp": now + timedelta(days=7),
        },
        SETTINGS.jwt_secret_key,
        algorithm="HS256",
    )

    with pytest.raises(UnauthorizedError):
        decode_access_token(token, settings=SETTINGS)


def test_access_token_missing_required_claim_is_rejected() -> None:
    now = datetime.now(UTC)
    token = jwt.encode(
        {
            "sub": str(uuid.uuid4()),
            "role": "company_owner",
            "type": "access",
            "jti": str(uuid.uuid4()),
            "iat": now,
            "exp": now + timedelta(minutes=15),
        },
        SETTINGS.jwt_secret_key,
        algorithm="HS256",
    )

    with pytest.raises(UnauthorizedError):
        decode_access_token(token, settings=SETTINGS)


def test_invalid_role_claim_is_rejected() -> None:
    now = datetime.now(UTC)
    token = jwt.encode(
        {
            "sub": str(uuid.uuid4()),
            "role": "employee",
            "company_id": str(uuid.uuid4()),
            "office_id": None,
            "type": "access",
            "jti": str(uuid.uuid4()),
            "iat": now,
            "exp": now + timedelta(minutes=15),
        },
        SETTINGS.jwt_secret_key,
        algorithm="HS256",
    )

    with pytest.raises(UnauthorizedError):
        decode_access_token(token, settings=SETTINGS)


def test_invalid_uuid_input_is_rejected_when_signing() -> None:
    with pytest.raises(ValueError):
        create_access_token("not-a-uuid", UserRole.SUPER_ADMIN, settings=SETTINGS)


def test_unsupported_jwt_algorithm_is_refused() -> None:
    weak = Settings(
        jwt_secret_key="unit-test-secret-key-with-enough-entropy",
        jwt_algorithm="none",
    )

    with pytest.raises(ValueError, match="unsupported JWT algorithm"):
        create_access_token(uuid.uuid4(), UserRole.SUPER_ADMIN, settings=weak)


def test_jwt_settings_defaults_match_the_environment_template() -> None:
    settings = Settings()

    assert settings.jwt_access_token_expire_minutes == 15
    assert settings.jwt_refresh_token_expire_days == 7
    assert settings.jwt_algorithm == "HS256"
    assert settings.jwt_secret_key


# --------------------------------------------------------------------------- #
# opaque one-shot tokens
# --------------------------------------------------------------------------- #


def test_generate_token_is_url_safe_and_unique() -> None:
    tokens = {generate_token() for _ in range(50)}
    allowed = set(
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
    )

    assert len(tokens) == 50
    assert all(len(token) >= 43 for token in tokens)
    assert all(set(token) <= allowed for token in tokens)


def test_generate_token_requires_enough_entropy() -> None:
    with pytest.raises(ValueError):
        generate_token(8)


def test_hash_token_is_sha256_hex_and_compares_constant_time() -> None:
    token = generate_token()
    digest = hash_token(token)

    assert digest == hashlib.sha256(token.encode("utf-8")).hexdigest()
    assert len(digest) == 64
    assert verify_token_hash(token, digest) is True
    assert verify_token_hash(token + "x", digest) is False
