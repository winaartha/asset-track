"""Shared helpers for the live-PostgreSQL API integration tests (module 02)."""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.security import hash_password
from app.db.models import (
    Notification,
    Office,
    Subscription,
    SubscriptionPlan,
    User,
    UserRole,
)

API = "/api/v1"
AUTH = f"{API}/auth"
PASSWORD = "Rahasia123"


@dataclass
class FakeEmailAdapter:
    """Captures transactional email instead of talking to SMTP."""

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
            {
                "to": to,
                "subject": subject,
                "text": body_text,
                "html": body_html or "",
            }
        )
        return True

    def last_token(self, subject_contains: str) -> str:
        matches = [email for email in self.sent if subject_contains in email["subject"]]
        assert matches, f"no '{subject_contains}' email in {self.sent!r}"
        token = re.search(r"Token: (\S+)", matches[-1]["text"])
        assert token is not None, matches[-1]["text"]
        return token.group(1)


@dataclass
class FakeStorage:
    """In-memory stand-in for ``S3Storage`` used by integration tests."""

    objects: dict[str, bytes] = field(default_factory=dict)
    content_types: dict[str, str] = field(default_factory=dict)
    deleted: list[str] = field(default_factory=list)

    async def upload(
        self,
        key: str,
        data: bytes,
        *,
        content_type: str = "application/octet-stream",
    ) -> str:
        self.objects[key] = data
        self.content_types[key] = content_type
        return key

    async def delete(self, key: str) -> None:
        self.objects.pop(key, None)
        self.content_types.pop(key, None)
        self.deleted.append(key)

    async def presigned_get_url(self, key: str, *, expires_in: int = 3600) -> str:
        return f"https://storage.test/{key}?expires={expires_in}"

    async def healthcheck(self) -> bool:
        return True


@dataclass
class AppHarness:
    client: httpx.AsyncClient
    email: FakeEmailAdapter
    maker: async_sessionmaker[AsyncSession]
    storage: FakeStorage = field(default_factory=FakeStorage)


def unique_email(prefix: str = "user") -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}@example.com"


async def register_owner(
    harness: AppHarness,
    *,
    email: str | None = None,
    company_name: str = "PT Acme Indonesia",
    office_name: str = "Kantor Pusat",
    office_code: str = "MAIN",
) -> tuple[dict[str, str], dict]:
    """Register + verify + login a fresh company owner."""
    payload = {
        "name": "Budi Santoso",
        "email": email or unique_email("owner"),
        "password": PASSWORD,
        "company_name": company_name,
        "office_name": office_name,
        "office_code": office_code,
    }
    response = await harness.client.post(f"{AUTH}/register", json=payload)
    assert response.status_code == 201, response.text

    token = harness.email.last_token("Verifikasi")
    response = await harness.client.post(f"{AUTH}/verify-email", json={"token": token})
    assert response.status_code == 200, response.text

    login_body = await login(harness.client, email=payload["email"])
    return payload, login_body


async def login(
    client: httpx.AsyncClient, *, email: str, password: str = PASSWORD
) -> dict:
    response = await client.post(
        f"{AUTH}/login", json={"email": email, "password": password}
    )
    assert response.status_code == 200, response.text
    return response.json()


def bearer(login_body: dict) -> dict[str, str]:
    return {"Authorization": f"Bearer {login_body['access_token']}"}


async def create_office(
    maker: async_sessionmaker[AsyncSession],
    *,
    company_id: uuid.UUID,
    name: str,
    code: str,
    is_active: bool = True,
) -> Office:
    async with maker() as session:
        office = Office(
            id=uuid.uuid4(),
            company_id=company_id,
            name=name,
            code=code,
            is_primary=False,
            is_active=is_active,
            created_at=datetime.now(UTC),
            updated_at=datetime.now(UTC),
        )
        session.add(office)
        await session.commit()
        return office


async def create_user(
    maker: async_sessionmaker[AsyncSession],
    *,
    company_id: uuid.UUID,
    role: UserRole,
    email: str | None = None,
    name: str = "Anggota",
    office_id: uuid.UUID | None = None,
    password: str = PASSWORD,
    is_active: bool = True,
) -> User:
    async with maker() as session:
        user = User(
            id=uuid.uuid4(),
            company_id=company_id,
            office_id=office_id,
            name=name,
            email=(email or unique_email(role.value)).lower(),
            password_hash=hash_password(password),
            role=role,
            is_email_verified=True,
            is_active=is_active,
            email_verified_at=datetime.now(UTC),
            created_at=datetime.now(UTC),
            updated_at=datetime.now(UTC),
        )
        session.add(user)
        await session.commit()
        return user


async def create_super_admin(
    maker: async_sessionmaker[AsyncSession],
    *,
    email: str | None = None,
    name: str = "Super Admin",
    password: str = PASSWORD,
) -> User:
    """Create a platform-only account (``company_id``/``office_id`` NULL)."""
    async with maker() as session:
        user = User(
            id=uuid.uuid4(),
            company_id=None,
            office_id=None,
            name=name,
            email=(email or unique_email("superadmin")).lower(),
            password_hash=hash_password(password),
            role=UserRole.SUPER_ADMIN,
            is_email_verified=True,
            is_active=True,
            email_verified_at=datetime.now(UTC),
            created_at=datetime.now(UTC),
            updated_at=datetime.now(UTC),
        )
        session.add(user)
        await session.commit()
        return user


async def create_notification(
    maker: async_sessionmaker[AsyncSession],
    *,
    company_id: uuid.UUID,
    user_id: uuid.UUID,
    title: str = "Notifikasi",
    body: str = "Isi notifikasi",
    type_: str = "borrowing_request",
    reference_type: str | None = None,
    reference_id: uuid.UUID | None = None,
    is_read: bool = False,
    created_at: datetime | None = None,
) -> Notification:
    """Insert one row into the RLS-protected ``notifications`` inbox."""
    async with maker() as session:
        now = datetime.now(UTC)
        notification = Notification(
            id=uuid.uuid4(),
            company_id=company_id,
            user_id=user_id,
            type=type_,
            title=title,
            body=body,
            reference_type=reference_type,
            reference_id=reference_id,
            is_read=is_read,
            read_at=now if is_read else None,
            created_at=created_at or now,
        )
        session.add(notification)
        await session.commit()
        return notification


async def set_user_limit(
    maker: async_sessionmaker[AsyncSession],
    *,
    company_id: uuid.UUID,
    limit: int,
) -> None:
    """Raise the company's plan user limit for tests with many members."""
    async with maker() as session:
        subscription = await session.scalar(
            select(Subscription)
            .where(Subscription.company_id == company_id)
            .order_by(Subscription.created_at.desc())
            .limit(1)
        )
        assert subscription is not None
        plan = await session.get(SubscriptionPlan, subscription.plan_id)
        assert plan is not None
        plan.max_users = limit
        plan.max_users_unlimited = False
        await session.commit()


async def set_subscription_plan(
    maker: async_sessionmaker[AsyncSession],
    *,
    company_id: uuid.UUID,
    plan_code: str,
) -> None:
    """Assign a seeded plan to one test company's subscription."""
    async with maker() as session:
        subscription = await session.scalar(
            select(Subscription)
            .where(Subscription.company_id == company_id)
            .order_by(Subscription.created_at.desc())
            .limit(1)
        )
        plan = await session.scalar(
            select(SubscriptionPlan).where(
                SubscriptionPlan.code == plan_code,
                SubscriptionPlan.is_active.is_(True),
            )
        )
        assert subscription is not None
        assert plan is not None
        subscription.plan_id = plan.id
        await session.commit()


__all__ = [
    "API",
    "AUTH",
    "AppHarness",
    "FakeEmailAdapter",
    "FakeStorage",
    "PASSWORD",
    "bearer",
    "create_notification",
    "create_office",
    "create_super_admin",
    "create_user",
    "login",
    "register_owner",
    "set_subscription_plan",
    "set_user_limit",
    "unique_email",
]
