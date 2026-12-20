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
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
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


class AssetCondition(enum.StrEnum):
    """Physical condition of a fixed asset (PRD Bagian 13)."""

    GOOD = "good"
    DAMAGED = "damaged"
    UNDER_REPAIR = "under_repair"


class AssetOperationalStatus(enum.StrEnum):
    """Operational availability of a fixed asset (PRD Bagian 13)."""

    AVAILABLE = "available"
    BORROWED = "borrowed"
    UNDER_MAINTENANCE = "under_maintenance"
    RETIRED = "retired"
    LOST = "lost"


ASSET_CONDITION_ENUM = Enum(
    AssetCondition,
    name="asset_condition",
    native_enum=True,
    validate_strings=True,
    values_callable=lambda enum_cls: [member.value for member in enum_cls],
)

ASSET_OPERATIONAL_STATUS_ENUM = Enum(
    AssetOperationalStatus,
    name="asset_operational_status",
    native_enum=True,
    validate_strings=True,
    values_callable=lambda enum_cls: [member.value for member in enum_cls],
)


class Asset(TenantModel):
    """Tenant fixed asset with separated official owner and physical office."""

    __tablename__ = "assets"

    id: Mapped[uuid.UUID] = uuid_pk_column()
    company_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("companies.id", ondelete="CASCADE"),
        nullable=False,
    )
    home_office_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("offices.id", ondelete="RESTRICT"),
        nullable=False,
    )
    current_office_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("offices.id", ondelete="RESTRICT"),
        nullable=False,
    )
    category_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("asset_categories.id", ondelete="RESTRICT"),
        nullable=False,
    )
    asset_code: Mapped[str] = mapped_column(String(50), nullable=False)
    qr_payload: Mapped[str] = mapped_column(String(100), nullable=False)
    asset_name: Mapped[str] = mapped_column(String(150), nullable=False)
    brand: Mapped[str | None] = mapped_column(String(100), nullable=True)
    model: Mapped[str | None] = mapped_column(String(100), nullable=True)
    serial_number: Mapped[str | None] = mapped_column(String(100), nullable=True)
    condition: Mapped[AssetCondition] = mapped_column(
        ASSET_CONDITION_ENUM,
        nullable=False,
        server_default=text("'good'"),
    )
    operational_status: Mapped[AssetOperationalStatus] = mapped_column(
        ASSET_OPERATIONAL_STATUS_ENUM,
        nullable=False,
        server_default=text("'available'"),
    )
    is_depreciable: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        server_default=text("true"),
    )
    depreciation_method: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        server_default=text("'straight_line'"),
    )
    purchase_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    purchase_price: Mapped[Decimal | None] = mapped_column(Numeric(15, 2), nullable=True)
    residual_value: Mapped[Decimal] = mapped_column(
        Numeric(15, 2),
        nullable=False,
        server_default=text("0"),
    )
    useful_life_months: Mapped[int | None] = mapped_column(Integer, nullable=True)
    depreciation_start_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    depreciation_stopped_at: Mapped[date | None] = mapped_column(Date, nullable=True)
    warranty_expiration: Mapped[date | None] = mapped_column(Date, nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    archived_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )

    __table_args__ = (
        CheckConstraint(
            "depreciation_method IN ('straight_line')",
            name="ck_assets_depreciation_method",
        ),
        CheckConstraint(
            "purchase_price IS NULL OR purchase_price >= 0",
            name="ck_assets_purchase_price_non_negative",
        ),
        CheckConstraint(
            "residual_value >= 0",
            name="ck_assets_residual_value_non_negative",
        ),
        CheckConstraint(
            "useful_life_months IS NULL OR useful_life_months > 0",
            name="ck_assets_useful_life_positive",
        ),
        CheckConstraint(
            "purchase_price IS NULL OR residual_value <= purchase_price",
            name="ck_assets_residual_le_purchase",
        ),
        CheckConstraint(
            "(NOT is_depreciable) OR ("
            "purchase_date IS NOT NULL "
            "AND purchase_price IS NOT NULL "
            "AND useful_life_months IS NOT NULL)",
            name="ck_assets_depreciable_fields",
        ),
        CheckConstraint(
            "(condition = 'good') OR (operational_status <> 'available')",
            name="ck_assets_condition_not_available_when_impaired",
        ),
        Index(
            "uq_assets_company_asset_code_active",
            "company_id",
            "asset_code",
            unique=True,
            postgresql_where=text("archived_at IS NULL"),
        ),
        Index("uq_assets_qr_payload", "qr_payload", unique=True),
        Index("ix_assets_company_home_office", "company_id", "home_office_id"),
        Index("ix_assets_company_current_office", "company_id", "current_office_id"),
        Index("ix_assets_company_operational_status", "company_id", "operational_status"),
        Index("ix_assets_company_condition", "company_id", "condition"),
        Index("ix_assets_company_category", "company_id", "category_id"),
    )


class AssetPhoto(TenantModel):
    """Photo metadata stored on S3/MinIO for a fixed asset (max 5 per asset)."""

    __tablename__ = "asset_photos"

    id: Mapped[uuid.UUID] = uuid_pk_column()
    company_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("companies.id", ondelete="CASCADE"),
        nullable=False,
    )
    asset_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("assets.id", ondelete="CASCADE"),
        nullable=False,
    )
    object_key: Mapped[str] = mapped_column(String(255), nullable=False)
    content_type: Mapped[str] = mapped_column(String(64), nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    sort_order: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
    uploaded_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )

    __table_args__ = (
        CheckConstraint(
            "file_size_bytes > 0 AND file_size_bytes <= 5242880",
            name="ck_asset_photos_size",
        ),
        CheckConstraint(
            "content_type IN ('image/jpeg', 'image/png', 'image/webp')",
            name="ck_asset_photos_content_type",
        ),
        Index("uq_asset_photos_object_key", "object_key", unique=True),
        Index("ix_asset_photos_company_asset", "company_id", "asset_id"),
    )


class AssetActivityLog(TenantModel):
    """Append-only audit trail for every mutation on an asset."""

    __tablename__ = "asset_activity_logs"

    id: Mapped[uuid.UUID] = uuid_pk_column()
    company_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("companies.id", ondelete="CASCADE"),
        nullable=False,
    )
    asset_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("assets.id", ondelete="CASCADE"),
        nullable=False,
    )
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    action: Mapped[str] = mapped_column(String(64), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    old_values: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    new_values: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )

    __table_args__ = (
        Index(
            "ix_asset_activity_logs_company_asset_created",
            "company_id",
            "asset_id",
            "created_at",
        ),
    )


class BorrowingRequestStatus(enum.StrEnum):
    """Header lifecycle status for ``borrowing_requests`` (module 08)."""

    PENDING_APPROVAL = "pending_approval"
    APPROVED = "approved"
    READY_FOR_HANDOVER = "ready_for_handover"
    BORROWED = "borrowed"
    PARTIALLY_RETURNED = "partially_returned"
    OVERDUE = "overdue"
    RETURN_REQUESTED = "return_requested"
    COMPLETED = "completed"
    REJECTED = "rejected"
    CANCELLED = "cancelled"
    EXPIRED = "expired"


BORROWING_REQUEST_STATUS_ENUM = Enum(
    BorrowingRequestStatus,
    name="borrowing_request_status",
    native_enum=True,
    validate_strings=True,
    values_callable=_enum_values,
)


class BorrowingItemStatus(enum.StrEnum):
    """Per-asset line item lifecycle status for ``borrowing_items``."""

    PENDING = "pending"
    APPROVED = "approved"
    READY_FOR_HANDOVER = "ready_for_handover"
    BORROWED = "borrowed"
    RETURN_REQUESTED = "return_requested"
    RETURNED_GOOD = "returned_good"
    RETURNED_DAMAGED = "returned_damaged"
    LOST = "lost"
    REJECTED = "rejected"
    CANCELLED = "cancelled"
    EXPIRED = "expired"


BORROWING_ITEM_STATUS_ENUM = Enum(
    BorrowingItemStatus,
    name="borrowing_item_status",
    native_enum=True,
    validate_strings=True,
    values_callable=_enum_values,
)


class BorrowingReturnCondition(enum.StrEnum):
    """Physical inspection outcome recorded on item return."""

    GOOD = "good"
    DAMAGED = "damaged"
    LOST = "lost"


BORROWING_RETURN_CONDITION_ENUM = Enum(
    BorrowingReturnCondition,
    name="borrowing_return_condition",
    native_enum=True,
    validate_strings=True,
    values_callable=_enum_values,
)


class BorrowingExtensionStatus(enum.StrEnum):
    """Review status for borrowing due-date extension requests."""

    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"


BORROWING_EXTENSION_STATUS_ENUM = Enum(
    BorrowingExtensionStatus,
    name="borrowing_extension_status",
    native_enum=True,
    validate_strings=True,
    values_callable=_enum_values,
)


class BorrowingRequest(TenantModel):
    """Inter-office multi-asset borrowing header (module 08)."""

    __tablename__ = "borrowing_requests"

    id: Mapped[uuid.UUID] = uuid_pk_column()
    company_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("companies.id", ondelete="CASCADE"),
        nullable=False,
    )
    request_code: Mapped[str] = mapped_column(String(50), nullable=False)
    source_office_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("offices.id", ondelete="RESTRICT"),
        nullable=False,
    )
    target_office_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("offices.id", ondelete="RESTRICT"),
        nullable=False,
    )
    requested_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    approved_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    received_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    status: Mapped[BorrowingRequestStatus] = mapped_column(
        BORROWING_REQUEST_STATUS_ENUM,
        nullable=False,
        server_default=text("'pending_approval'"),
    )
    requested_start_date: Mapped[date] = mapped_column(Date, nullable=False)
    expected_return_date: Mapped[date] = mapped_column(Date, nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    handover_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    rejection_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    approved_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    ready_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    received_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    expires_at: Mapped[date | None] = mapped_column(Date, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )

    __table_args__ = (
        CheckConstraint(
            "source_office_id <> target_office_id",
            name="ck_borrowing_requests_distinct_offices",
        ),
        CheckConstraint(
            "expected_return_date >= requested_start_date",
            name="ck_borrowing_requests_date_order",
        ),
        Index(
            "uq_borrowing_requests_company_code",
            "company_id",
            "request_code",
            unique=True,
        ),
        Index(
            "ix_borrowing_requests_company_source_status",
            "company_id",
            "source_office_id",
            "status",
        ),
        Index(
            "ix_borrowing_requests_company_target_status",
            "company_id",
            "target_office_id",
            "status",
        ),
        Index(
            "ix_borrowing_requests_company_status_return_date",
            "company_id",
            "status",
            "expected_return_date",
        ),
    )


class BorrowingItem(TenantModel):
    """Per-asset line item under a borrowing request (supports partial return)."""

    __tablename__ = "borrowing_items"

    id: Mapped[uuid.UUID] = uuid_pk_column()
    company_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("companies.id", ondelete="CASCADE"),
        nullable=False,
    )
    borrowing_request_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("borrowing_requests.id", ondelete="CASCADE"),
        nullable=False,
    )
    asset_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("assets.id", ondelete="RESTRICT"),
        nullable=False,
    )
    status: Mapped[BorrowingItemStatus] = mapped_column(
        BORROWING_ITEM_STATUS_ENUM,
        nullable=False,
        server_default=text("'pending'"),
    )
    return_requested_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    return_requested_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    returned_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    return_confirmed_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    return_condition: Mapped[BorrowingReturnCondition | None] = mapped_column(
        BORROWING_RETURN_CONDITION_ENUM,
        nullable=True,
    )
    return_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    rejection_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )

    __table_args__ = (
        Index(
            "uq_borrowing_items_request_asset",
            "borrowing_request_id",
            "asset_id",
            unique=True,
        ),
        Index(
            "uq_borrowing_items_active_asset",
            "asset_id",
            unique=True,
            postgresql_where=text(
                "status IN ('approved', 'ready_for_handover', 'borrowed', 'return_requested')"
            ),
        ),
        Index(
            "ix_borrowing_items_company_request",
            "company_id",
            "borrowing_request_id",
        ),
        Index(
            "ix_borrowing_items_company_asset_status",
            "company_id",
            "asset_id",
            "status",
        ),
    )


class BorrowingExtension(TenantModel):
    """Requested due-date extensions for an active borrowing request."""

    __tablename__ = "borrowing_extensions"

    id: Mapped[uuid.UUID] = uuid_pk_column()
    company_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("companies.id", ondelete="CASCADE"),
        nullable=False,
    )
    borrowing_request_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("borrowing_requests.id", ondelete="CASCADE"),
        nullable=False,
    )
    requested_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    reviewed_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    previous_expected_return_date: Mapped[date] = mapped_column(Date, nullable=False)
    requested_expected_return_date: Mapped[date] = mapped_column(Date, nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[BorrowingExtensionStatus] = mapped_column(
        BORROWING_EXTENSION_STATUS_ENUM,
        nullable=False,
        server_default=text("'pending'"),
    )
    review_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )

    __table_args__ = (
        CheckConstraint(
            "requested_expected_return_date > previous_expected_return_date",
            name="ck_borrowing_extensions_later_date",
        ),
        Index(
            "ix_borrowing_extensions_company_request",
            "company_id",
            "borrowing_request_id",
            "created_at",
        ),
    )


__all__ = [
    "Asset",
    "AssetActivityLog",
    "AssetCategory",
    "AssetCondition",
    "AssetOperationalStatus",
    "AssetPhoto",
    "AuthToken",
    "AuthTokenPurpose",
    "BorrowingExtension",
    "BorrowingExtensionStatus",
    "BorrowingItem",
    "BorrowingItemStatus",
    "BorrowingRequest",
    "BorrowingRequestStatus",
    "BorrowingReturnCondition",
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
