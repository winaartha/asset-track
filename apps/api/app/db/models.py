"""SQLAlchemy models for the bootstrap, auth, and notification tables.

Tables are grouped by ownership:

- bootstrap: ``subscription_plans``, ``companies``, ``offices``,
  ``asset_categories``, ``subscriptions``;
- auth & membership: ``users``, ``refresh_tokens``, ``auth_tokens``,
  ``user_invitations``;
- notifications: ``notifications`` (module ``03-notifications-center``);
- billing: ``invoices`` (module 04, task 1.1).

Tenant RLS policies are applied by each owning Alembic revision
(``20261208_0002`` for the module 02 tables, ``20261215_0005`` for
``notifications``); this module fixes the shape of the schema, including the
role/office CHECK constraints that reject invalid combinations before they
reach the API.
Column choices follow ``prd.md`` Bagian 25/18:

- money is ``NUMERIC(15,2)`` (``Decimal`` in Python), never float;
- ``*_unlimited`` booleans accompany quota columns so "Unlimited" is explicit
  instead of an arbitrary magic number;
- emails are stored lower-cased so uniqueness is case-insensitive;
- one-shot tokens (refresh/invitation/verification) are stored only as SHA-256
  hex hashes; the raw token never touches the database.
"""

from __future__ import annotations

import enum
import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TenantModel
from app.db.mixins import uuid_pk_column


class UserRole(enum.StrEnum):
    """RBAC roles. There is intentionally no ``employee``/``office_member``.

    ``super_admin`` is platform-only (``company_id`` and ``office_id`` are
    ``NULL``); ``company_owner``/``company_admin`` are company-level
    (``office_id`` ``NULL``); ``office_admin``/``inventory_manager`` are bound
    to exactly one office.

    Members are upper-case because SQLAlchemy stores a native enum's *member
    names*; API input/output uses the lower-case database value instead.
    """

    SUPER_ADMIN = "super_admin"
    COMPANY_OWNER = "company_owner"
    COMPANY_ADMIN = "company_admin"
    OFFICE_ADMIN = "office_admin"
    INVENTORY_MANAGER = "inventory_manager"


# PostgreSQL enum type name; shared by every table that stores a role.
# The database stores the lower-case wire value (``super_admin``) so raw SQL,
# seeds and the API all speak the same vocabulary.
USER_ROLE_ENUM = Enum(
    UserRole,
    name="user_role",
    native_enum=True,
    validate_strings=True,
    values_callable=lambda enum_cls: [member.value for member in enum_cls],
)


def _enum_values(enum_type: type[enum.Enum]) -> list[str]:
    """Labels SQLAlchemy emits for a native enum (the wire values)."""
    return [member.value for member in enum_type]


class SubscriptionPlan(Base):
    """Subscription tier configuration (data-driven entitlements)."""

    __tablename__ = "subscription_plans"

    id: Mapped[uuid.UUID] = uuid_pk_column()
    code: Mapped[str] = mapped_column(String(32), nullable=False, unique=True)
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    price_monthly: Mapped[Decimal] = mapped_column(
        Numeric(15, 2), nullable=False, server_default=text("0")
    )
    currency: Mapped[str] = mapped_column(String(3), nullable=False, server_default=text("'IDR'"))

    # Quotas: ``*_unlimited`` wins over the numeric limit so the "Unlimited"
    # tier does not need a sentinel like 999.
    max_offices: Mapped[int] = mapped_column(Integer, nullable=False)
    max_offices_unlimited: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    max_assets: Mapped[int] = mapped_column(Integer, nullable=False)
    max_assets_unlimited: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    max_users: Mapped[int] = mapped_column(Integer, nullable=False)
    max_users_unlimited: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )

    # Feature flags (PRD Bagian 18) — consumed by the module 04 EntitlementGuard.
    inter_office_borrowing: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    company_dashboard: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    full_reports: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    export_reports: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    email_alerts: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    entitlements_json: Mapped[dict] = mapped_column(
        JSONB, nullable=False, server_default=text("'{}'::jsonb")
    )

    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )

    __table_args__ = (
        CheckConstraint("price_monthly >= 0", name="ck_subscription_plans_price_non_negative"),
        CheckConstraint("max_offices >= 0", name="ck_subscription_plans_max_offices"),
        CheckConstraint("max_assets >= 0", name="ck_subscription_plans_max_assets"),
        CheckConstraint("max_users >= 0", name="ck_subscription_plans_max_users"),
    )


class Company(Base):
    """Tenant root. One company = one tenant (Strict Single-Company)."""

    __tablename__ = "companies"

    id: Mapped[uuid.UUID] = uuid_pk_column()
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    email: Mapped[str] = mapped_column(String(254), nullable=False, unique=True)
    phone: Mapped[str | None] = mapped_column(String(32), nullable=True)
    address: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, server_default=text("'active'"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )

    __table_args__ = (
        CheckConstraint(
            "status IN ('active', 'suspended', 'inactive')",
            name="ck_companies_status",
        ),
    )


class Office(TenantModel):
    """Office/branch of a company."""

    __tablename__ = "offices"

    id: Mapped[uuid.UUID] = uuid_pk_column()
    company_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("companies.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    code: Mapped[str] = mapped_column(String(32), nullable=False)
    address: Mapped[str | None] = mapped_column(Text, nullable=True)
    city: Mapped[str | None] = mapped_column(String(80), nullable=True)
    is_primary: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )

    __table_args__ = (
        UniqueConstraint("company_id", "code", name="uq_offices_company_code"),
        # At most one primary office per company.
        Index(
            "uq_offices_one_primary_per_company",
            "company_id",
            unique=True,
            postgresql_where=text("is_primary"),
        ),
        Index("ix_offices_company_id", "company_id"),
    )


class AssetCategory(TenantModel):
    """Per-company asset category (dynamic, editable by the company)."""

    __tablename__ = "asset_categories"

    id: Mapped[uuid.UUID] = uuid_pk_column()
    company_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("companies.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )

    __table_args__ = (
        # Case-insensitive uniqueness inside a company.
        Index(
            "uq_asset_categories_company_name_lower",
            "company_id",
            text("lower(name)"),
            unique=True,
        ),
        Index("ix_asset_categories_company_id", "company_id"),
    )


class Subscription(TenantModel):
    """One subscription per company; billing fields are filled by module 04."""

    __tablename__ = "subscriptions"

    id: Mapped[uuid.UUID] = uuid_pk_column()
    company_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("companies.id", ondelete="CASCADE"), nullable=False
    )
    plan_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("subscription_plans.id"), nullable=False
    )
    status: Mapped[str] = mapped_column(String(20), nullable=False, server_default=text("'active'"))
    current_period_start: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    current_period_end: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    trial_ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    # Billing cycle / Soft Lock columns (module 04, task 1.1).
    #
    # ``grace_period_ends_at`` is the 7-day window after a failed renewal;
    # ``pending_downgrade_plan_id`` schedules the downgrade for the end of the
    # paid period; ``soft_locked`` is the stored result of the entitlement
    # evaluation (usage exceeds the plan quota) so guards stay a single read.
    grace_period_ends_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    pending_downgrade_plan_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey(
            "subscription_plans.id",
            ondelete="SET NULL",
            name="fk_subscriptions_pending_downgrade_plan_id",
        ),
        nullable=True,
    )
    soft_locked: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )

    __table_args__ = (
        # Exactly one subscription per company.
        Index("uq_subscriptions_company_id", "company_id", unique=True),
        Index("ix_subscriptions_plan_id", "plan_id"),
        Index("ix_subscriptions_pending_downgrade_plan_id", "pending_downgrade_plan_id"),
        CheckConstraint(
            "status IN ('active', 'past_due', 'cancelled', 'expired')",
            name="ck_subscriptions_status",
        ),
    )


class Invoice(TenantModel):
    """Billing invoice for an upgrade/renewal (module 04, task 1.1).

    One row is written when checkout starts (``pending``) and the simulated
    payment callback moves it to ``paid`` or ``failed``. Money is
    ``NUMERIC(15,2)`` like every other price column; ``provider`` names the
    adapter (``internal_simulator`` in V1) and ``external_reference`` stores the
    provider-side payment id for idempotent callbacks.
    """

    __tablename__ = "invoices"

    id: Mapped[uuid.UUID] = uuid_pk_column()
    company_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("companies.id", ondelete="CASCADE"), nullable=False
    )
    subscription_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("subscriptions.id", ondelete="CASCADE"), nullable=False
    )
    plan_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("subscription_plans.id"), nullable=False
    )
    amount: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False, server_default=text("'IDR'"))
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, server_default=text("'pending'")
    )
    provider: Mapped[str] = mapped_column(
        String(40), nullable=False, server_default=text("'internal_simulator'")
    )
    external_reference: Mapped[str | None] = mapped_column(String(120), nullable=True)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )

    __table_args__ = (
        CheckConstraint("amount >= 0", name="ck_invoices_amount_non_negative"),
        CheckConstraint(
            "status IN ('pending', 'paid', 'failed')",
            name="ck_invoices_status",
        ),
        Index("ix_invoices_company_id", "company_id"),
        Index("ix_invoices_subscription_id", "subscription_id"),
        Index("ix_invoices_plan_id", "plan_id"),
        Index("ix_invoices_status", "status"),
        Index("ix_invoices_external_reference", "external_reference"),
    )


class User(Base):
    """Company or platform user.

    ``users`` is deliberately **not** RLS-protected: login and refresh happen
    before a tenant context exists. Cross-tenant reads are still blocked at the
    application level (a query for a user must match the caller's company).
    `users` keeps an explicit `company_id` index because "list members" and
    "count users for quota" filter on it.
    """

    __tablename__ = "users"

    id: Mapped[uuid.UUID] = uuid_pk_column()
    company_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("companies.id", ondelete="CASCADE"), nullable=True
    )
    office_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("offices.id", ondelete="RESTRICT"), nullable=True
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(254), nullable=False)
    password_hash: Mapped[str] = mapped_column(Text, nullable=False)
    role: Mapped[UserRole] = mapped_column(USER_ROLE_ENUM, nullable=False)
    is_email_verified: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    email_verified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )

    __table_args__ = (
        # One account per email across the whole platform (Strict Single-Company).
        Index("uq_users_email_lower", text("lower(email)"), unique=True),
        Index("ix_users_company_id", "company_id"),
        Index("ix_users_company_role", "company_id", "role"),
        Index("ix_users_office_id", "office_id"),
        CheckConstraint(
            "(role = 'super_admin' AND company_id IS NULL AND office_id IS NULL) "
            "OR (role IN ('company_owner', 'company_admin') "
            "AND company_id IS NOT NULL AND office_id IS NULL) "
            "OR (role IN ('office_admin', 'inventory_manager') "
            "AND company_id IS NOT NULL AND office_id IS NOT NULL)",
            name="ck_users_role_company_office",
        ),
    )


class RefreshToken(Base):
    """Hashed refresh token row; supports rotation and revocation."""

    __tablename__ = "refresh_tokens"

    id: Mapped[uuid.UUID] = uuid_pk_column()
    user_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    family_id: Mapped[uuid.UUID] = mapped_column(PG_UUID(as_uuid=True), nullable=False)
    issued_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    replaced_by_token_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String(255), nullable=True)
    ip_address: Mapped[str | None] = mapped_column(String(45), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )

    __table_args__ = (
        Index("ix_refresh_tokens_user_id", "user_id"),
        Index("ix_refresh_tokens_family_id", "family_id"),
        Index("ix_refresh_tokens_expires_at", "expires_at"),
    )


class AuthTokenPurpose(enum.StrEnum):
    """Why a one-shot auth token was issued (task 2.1)."""

    EMAIL_VERIFICATION = "email_verification"
    PASSWORD_RESET = "password_reset"


class AuthToken(Base):
    """Hashed one-shot token for email verification or password reset.

    Kept outside RLS (like ``users``/``refresh_tokens``) because both flows run
    before a tenant context exists. The raw token is only ever sent by email;
    the database stores its SHA-256 digest and marks ``used_at`` so replaying a
    link is rejected even if it has not expired yet.
    """

    __tablename__ = "auth_tokens"

    id: Mapped[uuid.UUID] = uuid_pk_column()
    user_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    purpose: Mapped[str] = mapped_column(String(32), nullable=False)
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )

    __table_args__ = (
        CheckConstraint(
            "purpose IN ('email_verification', 'password_reset')",
            name="ck_auth_tokens_purpose",
        ),
        Index("ix_auth_tokens_user_purpose", "user_id", "purpose"),
        Index("ix_auth_tokens_expires_at", "expires_at"),
    )


class UserInvitation(TenantModel):
    """Pending invitation to join a company/office (hashed, single-use token)."""

    __tablename__ = "user_invitations"

    id: Mapped[uuid.UUID] = uuid_pk_column()
    company_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("companies.id", ondelete="CASCADE"), nullable=False
    )
    office_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("offices.id", ondelete="RESTRICT"), nullable=True
    )
    email: Mapped[str] = mapped_column(String(254), nullable=False)
    role: Mapped[UserRole] = mapped_column(USER_ROLE_ENUM, nullable=False)
    invited_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )

    __table_args__ = (
        # One pending invitation per email per company. Expired/revoked rows are
        # excluded so the same address can be re-invited later.
        Index(
            "uq_user_invitations_pending_email",
            "company_id",
            text("lower(email)"),
            unique=True,
            postgresql_where=text("accepted_at IS NULL AND revoked_at IS NULL"),
        ),
        Index("ix_user_invitations_company_id", "company_id"),
        Index("ix_user_invitations_email_lower", text("lower(email)")),
        CheckConstraint(
            "(role IN ('company_owner', 'company_admin') AND office_id IS NULL) "
            "OR (role IN ('office_admin', 'inventory_manager') AND office_id IS NOT NULL)",
            name="ck_user_invitations_role_office",
        ),
        # Platform-level role cannot be granted through an invitation.
        CheckConstraint("role <> 'super_admin'", name="ck_user_invitations_no_super_admin"),
    )


class Notification(TenantModel):
    """In-App notification for one recipient (module 03, task 1.1).

    Tenant-isolated through ``company_id`` + RLS, with the composite index
    ``(user_id, is_read, created_at)`` backing the inbox list, unread badge,
    and mark-all-read queries. ``reference_type``/``reference_id`` form a
    soft reference so mobile can deep-link without cross-module foreign keys.
    """

    __tablename__ = "notifications"

    id: Mapped[uuid.UUID] = uuid_pk_column()
    company_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("companies.id", ondelete="CASCADE"),
        nullable=False,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    type: Mapped[str] = mapped_column(String(64), nullable=False)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    reference_type: Mapped[str | None] = mapped_column(String(64), nullable=True)
    reference_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), nullable=True
    )
    is_read: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    read_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )

    __table_args__ = (
        Index(
            "ix_notifications_user_id_is_read_created_at",
            "user_id",
            "is_read",
            "created_at",
        ),
    )


__all__ = [
    "AssetCategory",
    "AuthToken",
    "AuthTokenPurpose",
    "Company",
    "Invoice",
    "Notification",
    "Office",
    "RefreshToken",
    "Subscription",
    "SubscriptionPlan",
    "User",
    "UserInvitation",
    "UserRole",
    "_enum_values",
]
