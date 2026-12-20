"""Integration tests for ``/api/v1/auth/*`` (module 02, task 2.1).

A throwaway PostgreSQL database is migrated to ``head`` per test, then the real
FastAPI app is exercised through ``httpx.ASGITransport``. The audited
``get_bypass_rls_db`` dependency is overridden with a session factory bound to
that scratch database, and the SMTP adapter is replaced with an in-memory fake so
no network/Mailpit is required.

Run from ``apps/api``:

    $env:TEST_MIGRATION_DATABASE_URL=$env:MIGRATION_DATABASE_URL
    .venv\\Scripts\\python -m pytest tests/test_auth_endpoints.py -v
"""

from __future__ import annotations

import asyncio
import contextlib
import os
import re
import uuid
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from urllib.parse import urlsplit
from uuid import UUID

import httpx
import pytest
from alembic.config import Config
from sqlalchemy import func, select, text
from sqlalchemy.engine import URL, make_url
from sqlalchemy.ext.asyncio import (
    AsyncConnection,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from alembic import command
from app.core.config import get_settings
from app.core.database import get_bypass_rls_db, get_db_session
from app.core.email import get_email_adapter
from app.core.rate_limit import reset_rate_limits
from app.core.security import hash_token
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
from app.main import create_app

pytestmark = pytest.mark.skipif(
    not os.getenv("TEST_MIGRATION_DATABASE_URL"),
    reason="TEST_MIGRATION_DATABASE_URL not set; skipping auth integration tests",
)

API_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRATCH_DB = "asset_track_auth_test"
AUTH = "/api/v1/auth"
PASSWORD = "Rahasia123"


# --------------------------------------------------------------------------- #
# Scratch database + app client
# --------------------------------------------------------------------------- #


def _async_url(url: str) -> str:
    parsed = make_url(url)
    if parsed.drivername in {"postgresql", "postgresql+psycopg"}:
        parsed = parsed.set(drivername="postgresql+asyncpg")
    return parsed.render_as_string(hide_password=False)


def _alembic_config(url: str) -> Config:
    config = Config(os.path.join(API_ROOT, "alembic.ini"))
    config.set_main_option("script_location", os.path.join(API_ROOT, "alembic"))
    config.set_main_option("sqlalchemy.url", url.replace("%", "%%"))
    config.set_main_option("path_separator", "os")
    return config


@contextlib.asynccontextmanager
async def _admin_connection(url: URL) -> AsyncIterator[AsyncConnection]:
    engine = create_async_engine(
        _async_url(url.set(database="postgres").render_as_string(hide_password=False)),
        isolation_level="AUTOCOMMIT",
    )
    try:
        async with engine.connect() as conn:
            yield conn
    finally:
        await engine.dispose()


async def _drop_scratch_database(conn: AsyncConnection) -> None:
    await conn.execute(
        text(
            "SELECT pg_terminate_backend(pid) FROM pg_stat_activity "
            "WHERE datname = :name AND pid <> pg_backend_pid()"
        ),
        {"name": SCRATCH_DB},
    )
    await conn.execute(text(f'DROP DATABASE IF EXISTS "{SCRATCH_DB}"'))


@dataclass
class FakeEmailAdapter:
    """Captures the transactional emails instead of talking to SMTP."""

    sent: list[dict[str, str]] = field(default_factory=list)

    async def send_safe(
        self,
        to: str,
        subject: str,
        body_text: str,
        *,
        body_html: str | None = None,
    ) -> bool:
        self.sent.append(
            {"to": to, "subject": subject, "text": body_text, "html": body_html or ""}
        )
        return True

    def last_token(self, *, purpose: str) -> str:
        assert self.sent, "expected an email to have been sent"
        subject = "Verifikasi" if purpose == "verification" else "Reset"
        matches = [email for email in self.sent if subject in email["subject"]]
        assert matches, f"no '{subject}' email in {self.sent!r}"
        token = re.search(r"Token: (\S+)", matches[-1]["text"])
        assert token is not None, matches[-1]["text"]
        return token.group(1)


@pytest.fixture
async def auth(
    monkeypatch: pytest.MonkeyPatch,
) -> AsyncIterator[tuple[httpx.AsyncClient, FakeEmailAdapter, async_sessionmaker[AsyncSession]]]:
    raw = os.environ["TEST_MIGRATION_DATABASE_URL"]
    base = make_url(raw)
    sync_url = base.set(drivername="postgresql+psycopg", database=SCRATCH_DB)
    sync_url_string = sync_url.render_as_string(hide_password=False)

    async with _admin_connection(base) as admin:
        await _drop_scratch_database(admin)
        await admin.execute(text(f'CREATE DATABASE "{SCRATCH_DB}"'))

    engine = create_async_engine(_async_url(sync_url_string))
    try:
        await asyncio.to_thread(command.upgrade, _alembic_config(sync_url_string), "head")
        maker = async_sessionmaker(
            bind=engine,
            class_=AsyncSession,
            expire_on_commit=False,
            autoflush=False,
        )
        email = FakeEmailAdapter()

        async def override_bypass() -> AsyncIterator[AsyncSession]:
            async with maker() as session:
                async with session.begin():
                    await session.execute(
                        text("SELECT set_config('app.bypass_rls', 'on', true)")
                    )
                    yield session

        async def override_db() -> AsyncIterator[AsyncSession]:
            # ``get_current_user`` only reads users/companies (not RLS tables).
            async with maker() as session:
                yield session

        app = create_app()
        app.dependency_overrides[get_bypass_rls_db] = override_bypass
        app.dependency_overrides[get_db_session] = override_db
        app.dependency_overrides[get_email_adapter] = lambda: email
        reset_rate_limits()

        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(
            transport=transport, base_url="http://testserver"
        ) as client:
            yield client, email, maker

        app.dependency_overrides.clear()
    finally:
        await engine.dispose()
        async with _admin_connection(base) as admin:
            await _drop_scratch_database(admin)


# --------------------------------------------------------------------------- #
# Helpers
# --------------------------------------------------------------------------- #


def _registration(email: str | None = None, password: str = PASSWORD) -> dict[str, str]:
    suffix = uuid.uuid4().hex[:10]
    return {
        "name": "Budi Santoso",
        "email": email or f"owner-{suffix}@example.com",
        "password": password,
        "company_name": "PT Acme Indonesia",
        "office_name": "Kantor Pusat",
    }


async def _register(client: httpx.AsyncClient, payload: dict[str, str]) -> dict:
    response = await client.post(f"{AUTH}/register", json=payload)
    assert response.status_code == 201, response.text
    return response.json()


async def _verify(client: httpx.AsyncClient, email: FakeEmailAdapter) -> None:
    token = email.last_token(purpose="verification")
    response = await client.post(f"{AUTH}/verify-email", json={"token": token})
    assert response.status_code == 200, response.text


async def _login(
    client: httpx.AsyncClient, *, email: str, password: str = PASSWORD
) -> dict:
    response = await client.post(
        f"{AUTH}/login", json={"email": email, "password": password}
    )
    assert response.status_code == 200, response.text
    return response.json()


def _email_link(email: FakeEmailAdapter, *, purpose: str) -> str:
    subject = "Verifikasi" if purpose == "verification" else "Reset"
    matches = [sent for sent in email.sent if subject in sent["subject"]]
    assert matches, f"no '{subject}' email in {email.sent!r}"
    link = re.search(r"https?://\S+", matches[-1]["text"])
    assert link is not None, matches[-1]["text"]
    return link.group(0)


def _request_target(link: str) -> str:
    parsed = urlsplit(link)
    return f"{parsed.path}?{parsed.query}" if parsed.query else parsed.path


async def _ready_user(
    client: httpx.AsyncClient, email_adapter: FakeEmailAdapter
) -> tuple[dict[str, str], dict]:
    payload = _registration()
    await _register(client, payload)
    await _verify(client, email_adapter)
    session = await _login(client, email=payload["email"])
    return payload, session


# --------------------------------------------------------------------------- #
# Registration
# --------------------------------------------------------------------------- #


async def test_register_bootstraps_tenant_and_sends_verification(auth) -> None:
    client, email, maker = auth
    payload = _registration()

    body = await _register(client, payload)

    assert body["user"]["role"] == UserRole.COMPANY_OWNER.value
    assert body["user"]["office_id"] is None
    assert body["user"]["is_email_verified"] is False
    assert body["user"]["email"] == payload["email"].lower()
    assert "verifikasi" in body["message"].lower()

    token = email.last_token(purpose="verification")
    assert email.sent[-1]["to"] == payload["email"].lower()

    async with maker() as session:
        company = await session.get(Company, UUID(body["user"]["company_id"]))
        assert company is not None
        assert company.name == "PT Acme Indonesia"

        office = await session.scalar(
            select(Office).where(Office.company_id == company.id)
        )
        assert office is not None
        assert office.is_primary is True
        assert office.code == "MAIN"

        categories = (
            await session.scalars(
                select(AssetCategory).where(AssetCategory.company_id == company.id)
            )
        ).all()
        assert len(categories) == 4

        subscription = await session.scalar(
            select(Subscription).where(Subscription.company_id == company.id)
        )
        assert subscription is not None and subscription.status == "active"
        plan = await session.get(SubscriptionPlan, subscription.plan_id)
        assert plan is not None
        assert plan.code == "free"

        user = await session.get(User, UUID(body["user"]["id"]))
        assert user is not None
        assert user.password_hash.startswith("$argon2id$")
        assert user.last_login_at is None

        stored = await session.scalar(
            select(AuthToken).where(
                AuthToken.user_id == user.id,
                AuthToken.purpose == AuthTokenPurpose.EMAIL_VERIFICATION.value,
            )
        )
        assert stored is not None
        assert stored.token_hash == hash_token(token)
        assert stored.used_at is None


async def test_register_accepts_custom_office_code(auth) -> None:
    client, _email, maker = auth
    payload = _registration()
    payload["office_code"] = "jkt-01"

    body = await _register(client, payload)

    async with maker() as session:
        office = await session.scalar(
            select(Office).where(Office.company_id == UUID(body["user"]["company_id"]))
        )
        assert office is not None
        assert office.code == "JKT-01"


async def test_register_rejects_duplicate_email_case_insensitively(auth) -> None:
    client, _email, maker = auth
    payload = _registration()
    await _register(client, payload)

    duplicate = _registration(email=payload["email"].upper())
    response = await client.post(f"{AUTH}/register", json=duplicate)

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "EMAIL_TAKEN"

    async with maker() as session:
        companies = await session.scalar(select(func.count()).select_from(Company))
        users = await session.scalar(select(func.count()).select_from(User))
    assert companies == 1
    assert users == 1


async def test_register_enforces_password_policy(auth) -> None:
    client, _email, _maker = auth

    too_short = _registration(password="Ab1")
    response = await client.post(f"{AUTH}/register", json=too_short)
    assert response.status_code == 422

    letters_only = _registration(password="allletters")
    response = await client.post(f"{AUTH}/register", json=letters_only)
    assert response.status_code == 422
    fields = response.json()["error"]["details"]["fields"]
    assert any(field["field"] == "password" for field in fields)


# --------------------------------------------------------------------------- #
# Login / me
# --------------------------------------------------------------------------- #


async def test_login_requires_verified_email(auth) -> None:
    client, _email, _maker = auth
    payload = _registration()
    await _register(client, payload)

    response = await client.post(
        f"{AUTH}/login", json={"email": payload["email"], "password": PASSWORD}
    )

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "EMAIL_NOT_VERIFIED"


async def test_verify_email_then_login_and_me(auth) -> None:
    client, email, maker = auth
    payload, login = await _ready_user(client, email)

    assert login["access_token"]
    assert login["refresh_token"]
    assert login["token_type"] == "bearer"
    assert login["expires_in"] == 15 * 60
    assert login["user"]["is_email_verified"] is True

    response = await client.get(
        f"{AUTH}/me",
        headers={"Authorization": f"Bearer {login['access_token']}"},
    )
    assert response.status_code == 200, response.text
    profile = response.json()
    assert profile["email"] == payload["email"].lower()
    assert profile["company"]["name"] == "PT Acme Indonesia"
    # A company_owner is company-level, so it has no office scope.
    assert profile["office"] is None

    async with maker() as session:
        stored = await session.scalar(
            select(RefreshToken).where(
                RefreshToken.token_hash == hash_token(login["refresh_token"])
            )
        )
        assert stored is not None
        assert stored.revoked_at is None


async def test_access_token_becomes_stale_after_role_change(auth) -> None:
    client, email, maker = auth
    payload, login = await _ready_user(client, email)

    async with maker() as session:
        user = await session.scalar(
            select(User).where(func.lower(User.email) == payload["email"].lower())
        )
        assert user is not None
        user.role = UserRole.COMPANY_ADMIN
        await session.commit()

    response = await client.get(
        f"{AUTH}/me",
        headers={"Authorization": f"Bearer {login['access_token']}"},
    )
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "STALE_TOKEN"


async def test_deactivated_user_is_blocked_immediately(auth) -> None:
    client, email, maker = auth
    payload, login = await _ready_user(client, email)

    async with maker() as session:
        user = await session.scalar(
            select(User).where(func.lower(User.email) == payload["email"].lower())
        )
        assert user is not None
        user.is_active = False
        await session.commit()

    response = await client.get(
        f"{AUTH}/me",
        headers={"Authorization": f"Bearer {login['access_token']}"},
    )
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "INVALID_TOKEN"


async def test_suspended_company_blocks_access_immediately(auth) -> None:
    client, email, maker = auth
    _payload, login = await _ready_user(client, email)

    async with maker() as session:
        user = await session.scalar(
            select(User).where(User.id == UUID(login["user"]["id"]))
        )
        assert user is not None and user.company_id is not None
        company = await session.get(Company, user.company_id)
        assert company is not None
        company.status = "suspended"
        await session.commit()

    response = await client.get(
        f"{AUTH}/me",
        headers={"Authorization": f"Bearer {login['access_token']}"},
    )
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "COMPANY_INACTIVE"


async def test_me_requires_bearer_token(auth) -> None:
    client, _email, _maker = auth

    missing = await client.get(f"{AUTH}/me")
    assert missing.status_code == 401
    assert missing.json()["error"]["code"] == "MISSING_TOKEN"

    garbage = await client.get(
        f"{AUTH}/me", headers={"Authorization": "Bearer not-a-jwt"}
    )
    assert garbage.status_code == 401
    assert garbage.json()["error"]["code"] == "INVALID_TOKEN"


# --------------------------------------------------------------------------- #
# Refresh / logout
# --------------------------------------------------------------------------- #


async def test_refresh_rotates_and_detects_reuse(auth) -> None:
    client, email, maker = auth
    _payload, login = await _ready_user(client, email)

    refreshed = await client.post(
        f"{AUTH}/refresh", json={"refresh_token": login["refresh_token"]}
    )
    assert refreshed.status_code == 200, refreshed.text
    rotated = refreshed.json()
    assert rotated["refresh_token"] != login["refresh_token"]

    # Replaying the already-rotated token revokes the whole family.
    reused = await client.post(
        f"{AUTH}/refresh", json={"refresh_token": login["refresh_token"]}
    )
    assert reused.status_code == 401
    assert reused.json()["error"]["code"] == "REFRESH_TOKEN_REUSED"

    # ... so the freshly rotated token can no longer be used either.
    chained = await client.post(
        f"{AUTH}/refresh", json={"refresh_token": rotated["refresh_token"]}
    )
    assert chained.status_code == 401

    async with maker() as session:
        active = await session.scalar(
            select(func.count())
            .select_from(RefreshToken)
            .where(RefreshToken.revoked_at.is_(None))
        )
    assert active == 0


async def test_logout_revokes_refresh_token_and_is_idempotent(auth) -> None:
    client, email, _maker = auth
    _payload, login = await _ready_user(client, email)

    response = await client.post(
        f"{AUTH}/logout", json={"refresh_token": login["refresh_token"]}
    )
    assert response.status_code == 204
    assert response.content == b""

    after_logout = await client.post(
        f"{AUTH}/refresh", json={"refresh_token": login["refresh_token"]}
    )
    assert after_logout.status_code == 401

    unknown = await client.post(
        f"{AUTH}/logout", json={"refresh_token": "unknown-token-value"}
    )
    assert unknown.status_code == 204


async def test_logout_revokes_the_whole_rotated_family(auth) -> None:
    client, email, _maker = auth
    _payload, login = await _ready_user(client, email)

    rotated = await client.post(
        f"{AUTH}/refresh", json={"refresh_token": login["refresh_token"]}
    )
    assert rotated.status_code == 200, rotated.text
    rotated_token = rotated.json()["refresh_token"]

    # Logging out with the newest token must also keep the already-rotated
    # token dead (same family), and vice versa.
    logout = await client.post(
        f"{AUTH}/logout", json={"refresh_token": rotated_token}
    )
    assert logout.status_code == 204

    for token in (login["refresh_token"], rotated_token):
        response = await client.post(
            f"{AUTH}/refresh", json={"refresh_token": token}
        )
        assert response.status_code == 401


# --------------------------------------------------------------------------- #
# Email verification & password reset
# --------------------------------------------------------------------------- #


async def test_verification_email_link_verifies_account_and_replay_is_status_page(
    auth,
) -> None:
    client, email, _maker = auth
    payload = _registration()
    await _register(client, payload)

    sent = email.sent[-1]
    link = _email_link(email, purpose="verification")
    token = email.last_token(purpose="verification")
    base = get_settings().app_base_url.rstrip("/")
    assert link.startswith(f"{base}/api/v1/auth/verify-email?token=")
    assert f"token={token}" in link
    assert "POST " not in sent["text"]
    assert f"Token: {token}" in sent["text"]
    assert link in sent["html"]

    verified_page = await client.get(_request_target(link))
    assert verified_page.status_code == 200, verified_page.text
    assert verified_page.headers["content-type"].startswith("text/html")
    assert verified_page.headers["cache-control"] == "no-store"
    assert "Email berhasil diverifikasi" in verified_page.text
    assert 'href="assettrack://login"' in verified_page.text

    # The GET link consumed the one-shot token, so the existing app endpoint
    # immediately recognizes the account as verified.
    login = await _login(client, email=payload["email"])
    assert login["user"]["is_email_verified"] is True

    replay = await client.get(_request_target(link))
    assert replay.status_code == 400
    assert replay.headers["content-type"].startswith("text/html")
    assert "Tautan verifikasi tidak valid" in replay.text
    assert f"assettrack://verify-email?token={token}" in replay.text
    assert 'href="assettrack://login"' in replay.text


async def test_verification_link_without_token_returns_html_error_page(auth) -> None:
    client, _email, _maker = auth

    response = await client.get(f"{AUTH}/verify-email")

    assert response.status_code == 400
    assert response.headers["content-type"].startswith("text/html")
    assert "Tautan verifikasi tidak valid" in response.text
    assert 'href="assettrack://verify-email"' in response.text


async def test_password_reset_email_link_opens_app_page_without_consuming_token(
    auth,
) -> None:
    client, email, _maker = auth
    payload, _login_body = await _ready_user(client, email)

    forgot = await client.post(
        f"{AUTH}/forgot-password", json={"email": payload["email"]}
    )
    assert forgot.status_code == 202
    sent = email.sent[-1]
    assert sent["subject"] == "Reset kata sandi AssetTrack"
    assert "POST " not in sent["text"]

    link = _email_link(email, purpose="password_reset")
    token = email.last_token(purpose="password_reset")
    base = get_settings().app_base_url.rstrip("/")
    assert link.startswith(f"{base}/api/v1/auth/reset-password?token=")
    assert f"token={token}" in link
    assert link in sent["html"]

    page = await client.get(_request_target(link))
    assert page.status_code == 200, page.text
    assert page.headers["content-type"].startswith("text/html")
    assert page.headers["cache-control"] == "no-store"
    assert f'href="assettrack://reset-password?token={token}"' in page.text
    assert f"Token manual: <code>{token}</code>" in page.text

    # Opening the landing page must not consume the token: the existing POST
    # reset endpoint still completes the password change.
    new_password = "KataSandiBaru456"
    reset = await client.post(
        f"{AUTH}/reset-password",
        json={"token": token, "new_password": new_password},
    )
    assert reset.status_code == 200, reset.text
    new_login = await _login(client, email=payload["email"], password=new_password)
    assert new_login["access_token"]


async def test_reset_password_link_without_token_returns_html_error_page(auth) -> None:
    client, _email, _maker = auth

    response = await client.get(f"{AUTH}/reset-password")

    assert response.status_code == 400
    assert response.headers["content-type"].startswith("text/html")
    assert "Token reset tidak ditemukan" in response.text
    assert 'href="assettrack://login"' in response.text


async def test_reset_password_revokes_sessions_and_rotates_hash(auth) -> None:
    client, email, _maker = auth
    payload, login = await _ready_user(client, email)

    forgot = await client.post(
        f"{AUTH}/forgot-password", json={"email": payload["email"]}
    )
    assert forgot.status_code == 202
    reset_token = email.last_token(purpose="password_reset")

    new_password = "KataSandiBaru456"
    reset = await client.post(
        f"{AUTH}/reset-password",
        json={"token": reset_token, "new_password": new_password},
    )
    assert reset.status_code == 200, reset.text

    # The token is single use.
    replay = await client.post(
        f"{AUTH}/reset-password",
        json={"token": reset_token, "new_password": "LainLagi789"},
    )
    assert replay.status_code == 400
    assert replay.json()["error"]["code"] == "INVALID_TOKEN"

    # Old password and old refresh token are dead.
    old_login = await client.post(
        f"{AUTH}/login", json={"email": payload["email"], "password": PASSWORD}
    )
    assert old_login.status_code == 401
    assert old_login.json()["error"]["code"] == "INVALID_CREDENTIALS"

    old_refresh = await client.post(
        f"{AUTH}/refresh", json={"refresh_token": login["refresh_token"]}
    )
    assert old_refresh.status_code == 401

    # The new password works.
    new_login = await _login(client, email=payload["email"], password=new_password)
    assert new_login["access_token"]


async def test_reset_password_revokes_every_refresh_token_family(auth) -> None:
    client, email, maker = auth
    payload, session_a = await _ready_user(client, email)
    session_b = await _login(client, email=payload["email"])

    rotated = await client.post(
        f"{AUTH}/refresh", json={"refresh_token": session_a["refresh_token"]}
    )
    assert rotated.status_code == 200, rotated.text
    rotated_a = rotated.json()["refresh_token"]

    forgot = await client.post(
        f"{AUTH}/forgot-password", json={"email": payload["email"]}
    )
    assert forgot.status_code == 202
    reset_token = email.last_token(purpose="password_reset")

    reset = await client.post(
        f"{AUTH}/reset-password",
        json={"token": reset_token, "new_password": "KataSandiBaru456"},
    )
    assert reset.status_code == 200, reset.text

    # Reset revokes every family for the user: the pre-rotation token, the
    # rotated token, and the second device's token all stop working.
    for token in (
        session_a["refresh_token"],
        rotated_a,
        session_b["refresh_token"],
    ):
        response = await client.post(
            f"{AUTH}/refresh", json={"refresh_token": token}
        )
        assert response.status_code == 401

    async with maker() as session:
        active = await session.scalar(
            select(func.count())
            .select_from(RefreshToken)
            .where(RefreshToken.revoked_at.is_(None))
        )
    assert active == 0


async def test_change_password_rotates_credentials_and_keeps_current_session(auth) -> None:
    client, email, _maker = auth
    payload, login = await _ready_user(client, email)
    headers = {"Authorization": f"Bearer {login['access_token']}"}
    new_password = "KataSandiBaru456"

    response = await client.post(
        f"{AUTH}/change-password",
        headers=headers,
        json={"current_password": PASSWORD, "new_password": new_password},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["user"]["id"] == login["user"]["id"]
    assert body["access_token"]
    assert body["refresh_token"] != login["refresh_token"]

    # The previous refresh token family is dead, but the freshly minted one
    # keeps the current device signed in.
    old_refresh = await client.post(
        f"{AUTH}/refresh", json={"refresh_token": login["refresh_token"]}
    )
    assert old_refresh.status_code == 401

    rotated = await client.post(
        f"{AUTH}/refresh", json={"refresh_token": body["refresh_token"]}
    )
    assert rotated.status_code == 200, rotated.text

    # Old credentials no longer work; the new password does.
    old_login = await client.post(
        f"{AUTH}/login", json={"email": payload["email"], "password": PASSWORD}
    )
    assert old_login.status_code == 401
    assert old_login.json()["error"]["code"] == "INVALID_CREDENTIALS"

    new_login = await _login(client, email=payload["email"], password=new_password)
    assert new_login["access_token"]


async def test_change_password_rejects_wrong_or_unchanged_password(auth) -> None:
    client, email, _maker = auth
    _payload, login = await _ready_user(client, email)
    headers = {"Authorization": f"Bearer {login['access_token']}"}

    wrong = await client.post(
        f"{AUTH}/change-password",
        headers=headers,
        json={"current_password": "SalahBanget1", "new_password": "KataSandiBaru456"},
    )
    assert wrong.status_code == 422
    assert wrong.json()["error"]["code"] == "INVALID_CURRENT_PASSWORD"

    unchanged = await client.post(
        f"{AUTH}/change-password",
        headers=headers,
        json={"current_password": PASSWORD, "new_password": PASSWORD},
    )
    assert unchanged.status_code == 422
    assert unchanged.json()["error"]["code"] == "PASSWORD_UNCHANGED"

    # The failed attempts did not rotate anything.
    still_valid = await _login(client, email=_payload["email"], password=PASSWORD)
    assert still_valid["access_token"]


async def test_change_password_requires_authentication(auth) -> None:
    client, _email, _maker = auth

    response = await client.post(
        f"{AUTH}/change-password",
        json={"current_password": PASSWORD, "new_password": "KataSandiBaru456"},
    )
    assert response.status_code == 401


async def test_forgot_password_does_not_reveal_unknown_email(auth) -> None:
    client, email, _maker = auth

    response = await client.post(
        f"{AUTH}/forgot-password", json={"email": "nobody@example.com"}
    )
    assert response.status_code == 202
    assert "Jika email terdaftar" in response.json()["message"]
    assert email.sent == []


async def test_login_rate_limit_blocks_after_threshold(auth) -> None:
    client, _email, _maker = auth

    for attempt in range(10):
        response = await client.post(
            f"{AUTH}/login",
            json={"email": f"missing-{attempt}@example.com", "password": PASSWORD},
        )
        assert response.status_code == 401, response.text

    blocked = await client.post(
        f"{AUTH}/login",
        json={"email": "one-too-many@example.com", "password": PASSWORD},
    )
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "RATE_LIMITED"
    assert blocked.json()["error"]["details"]["retry_after_seconds"] >= 1
