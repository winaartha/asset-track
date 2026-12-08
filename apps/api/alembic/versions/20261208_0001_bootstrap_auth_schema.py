"""Bootstrap & auth schema (module 02, task 1.1).

Creates the ``user_role`` enum, the eight core tables, and the plan seeds. The
schema itself is defined by the ORM models (``app/db/models.py``) so models and
migrations cannot drift.

PostgreSQL note: passing **literal** ``sa.dialects.postgresql.ENUM`` types (and
no ``metadata``) makes ``Table.create()`` emit exactly one ``CREATE TYPE`` and
one ``DROP TYPE``, so the enum is neither duplicated nor orphaned, and both
``upgrade`` and ``downgrade`` are a single migration transaction.

Intentional first-cut limits, handled by later tasks:

- RLS policies are **not** created here (task 1.2) so this revision is a pure
  DDL step;
- billing columns on ``subscriptions`` (``grace_period_ends_at``,
  ``pending_downgrade_plan_id``, ``soft_locked``) arrive with module 04.

Revision ID: 20261208_0001
Revises:
Create Date: 2026-12-08
"""

from __future__ import annotations

import json
from collections.abc import Sequence
from typing import Any

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op
from app.db.models import UserRole
from app.db.seeds import SUBSCRIPTION_PLANS

revision: str = "20261208_0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# One source of truth: the enum members the ORM uses.
USER_ROLE_VALUES = tuple(member.value for member in UserRole)


def _role_enum() -> postgresql.ENUM:
    """Literal enum type: Table.create() owns CREATE/DROP TYPE exactly once."""
    return postgresql.ENUM(*USER_ROLE_VALUES, name="user_role")


def _uuid_pk(name: str = "id") -> sa.Column:
    return sa.Column(
        name,
        postgresql.UUID(as_uuid=True),
        primary_key=True,
        server_default=sa.text("gen_random_uuid()"),
    )


def _timestamps() -> list[sa.Column]:
    return [
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    ]


def _company_fk(
    column: str = "company_id", *, nullable: bool = False, ondelete: str = "CASCADE"
) -> sa.Column:
    return sa.Column(
        column,
        postgresql.UUID(as_uuid=True),
        sa.ForeignKey("companies.id", ondelete=ondelete),
        nullable=nullable,
    )


def upgrade() -> None:
    role = _role_enum()

    op.create_table(
        "subscription_plans",
        _uuid_pk(),
        sa.Column("code", sa.String(32), nullable=False, unique=True),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("description", sa.Text()),
        sa.Column("price_monthly", sa.Numeric(15, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("currency", sa.String(3), nullable=False, server_default=sa.text("'IDR'")),
        sa.Column("max_offices", sa.Integer(), nullable=False),
        sa.Column(
            "max_offices_unlimited", sa.Boolean(), nullable=False, server_default=sa.text("false")
        ),
        sa.Column("max_assets", sa.Integer(), nullable=False),
        sa.Column(
            "max_assets_unlimited", sa.Boolean(), nullable=False, server_default=sa.text("false")
        ),
        sa.Column("max_users", sa.Integer(), nullable=False),
        sa.Column(
            "max_users_unlimited", sa.Boolean(), nullable=False, server_default=sa.text("false")
        ),
        sa.Column(
            "inter_office_borrowing", sa.Boolean(), nullable=False, server_default=sa.text("false")
        ),
        sa.Column(
            "company_dashboard", sa.Boolean(), nullable=False, server_default=sa.text("false")
        ),
        sa.Column("full_reports", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("export_reports", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("email_alerts", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column(
            "entitlements_json",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default=sa.text("0")),
        *_timestamps(),
        sa.CheckConstraint("price_monthly >= 0", name="ck_subscription_plans_price_non_negative"),
        sa.CheckConstraint("max_offices >= 0", name="ck_subscription_plans_max_offices"),
        sa.CheckConstraint("max_assets >= 0", name="ck_subscription_plans_max_assets"),
        sa.CheckConstraint("max_users >= 0", name="ck_subscription_plans_max_users"),
    )

    op.create_table(
        "companies",
        _uuid_pk(),
        sa.Column("name", sa.String(160), nullable=False),
        sa.Column("email", sa.String(254), nullable=False, unique=True),
        sa.Column("phone", sa.String(32)),
        sa.Column("address", sa.Text()),
        sa.Column("status", sa.String(20), nullable=False, server_default=sa.text("'active'")),
        *_timestamps(),
        sa.CheckConstraint(
            "status IN ('active', 'suspended', 'inactive')", name="ck_companies_status"
        ),
    )

    op.create_table(
        "offices",
        _uuid_pk(),
        _company_fk(),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("code", sa.String(32), nullable=False),
        sa.Column("address", sa.Text()),
        sa.Column("city", sa.String(80)),
        sa.Column("is_primary", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        *_timestamps(),
        sa.UniqueConstraint("company_id", "code", name="uq_offices_company_code"),
    )
    op.create_index(
        "uq_offices_one_primary_per_company",
        "offices",
        ["company_id"],
        unique=True,
        postgresql_where=sa.text("is_primary"),
    )
    op.create_index("ix_offices_company_id", "offices", ["company_id"])

    op.create_table(
        "asset_categories",
        _uuid_pk(),
        _company_fk(),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("description", sa.Text()),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        *_timestamps(),
    )
    # Case-insensitive unique name inside a company.
    op.execute(
        "CREATE UNIQUE INDEX uq_asset_categories_company_name_lower "
        "ON asset_categories (company_id, lower(name))"
    )
    op.create_index("ix_asset_categories_company_id", "asset_categories", ["company_id"])

    op.create_table(
        "subscriptions",
        _uuid_pk(),
        _company_fk(),
        sa.Column(
            "plan_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("subscription_plans.id"),
            nullable=False,
        ),
        sa.Column("status", sa.String(20), nullable=False, server_default=sa.text("'active'")),
        sa.Column("current_period_start", sa.DateTime(timezone=True)),
        sa.Column("current_period_end", sa.DateTime(timezone=True)),
        sa.Column("trial_ends_at", sa.DateTime(timezone=True)),
        *_timestamps(),
        sa.CheckConstraint(
            "status IN ('active', 'past_due', 'cancelled', 'expired')",
            name="ck_subscriptions_status",
        ),
    )
    op.create_index("uq_subscriptions_company_id", "subscriptions", ["company_id"], unique=True)
    op.create_index("ix_subscriptions_plan_id", "subscriptions", ["plan_id"])

    op.create_table(
        "users",
        _uuid_pk(),
        _company_fk(nullable=True),
        sa.Column(
            "office_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("offices.id", ondelete="RESTRICT"),
            nullable=True,
        ),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("email", sa.String(254), nullable=False),
        sa.Column("password_hash", sa.Text(), nullable=False),
        sa.Column("role", role, nullable=False),
        sa.Column(
            "is_email_verified", sa.Boolean(), nullable=False, server_default=sa.text("false")
        ),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("email_verified_at", sa.DateTime(timezone=True)),
        sa.Column("last_login_at", sa.DateTime(timezone=True)),
        *_timestamps(),
        # Platform admin: no company. Company roles: no office. Staff: one office.
        sa.CheckConstraint(
            "(role = 'super_admin' AND company_id IS NULL AND office_id IS NULL) "
            "OR (role IN ('company_owner', 'company_admin') "
            "AND company_id IS NOT NULL AND office_id IS NULL) "
            "OR (role IN ('office_admin', 'inventory_manager') "
            "AND company_id IS NOT NULL AND office_id IS NOT NULL)",
            name="ck_users_role_company_office",
        ),
    )
    # One account per email platform-wide (Strict Single-Company).
    op.execute("CREATE UNIQUE INDEX uq_users_email_lower ON users (lower(email))")
    op.create_index("ix_users_company_id", "users", ["company_id"])
    op.create_index("ix_users_company_role", "users", ["company_id", "role"])
    op.create_index("ix_users_office_id", "users", ["office_id"])

    op.create_table(
        "refresh_tokens",
        _uuid_pk(),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("family_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "issued_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True)),
        sa.Column("replaced_by_token_hash", sa.String(64)),
        sa.Column("user_agent", sa.String(255)),
        sa.Column("ip_address", sa.String(45)),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.create_index("ix_refresh_tokens_user_id", "refresh_tokens", ["user_id"])
    op.create_index("ix_refresh_tokens_family_id", "refresh_tokens", ["family_id"])
    op.create_index("ix_refresh_tokens_expires_at", "refresh_tokens", ["expires_at"])

    op.create_table(
        "user_invitations",
        _uuid_pk(),
        _company_fk(),
        sa.Column(
            "office_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("offices.id", ondelete="RESTRICT"),
            nullable=True,
        ),
        sa.Column("email", sa.String(254), nullable=False),
        sa.Column("role", role, nullable=False),
        sa.Column(
            "invited_by_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("accepted_at", sa.DateTime(timezone=True)),
        sa.Column("revoked_at", sa.DateTime(timezone=True)),
        *_timestamps(),
        sa.CheckConstraint(
            "(role IN ('company_owner', 'company_admin') AND office_id IS NULL) "
            "OR (role IN ('office_admin', 'inventory_manager') AND office_id IS NOT NULL)",
            name="ck_user_invitations_role_office",
        ),
        sa.CheckConstraint("role <> 'super_admin'", name="ck_user_invitations_no_super_admin"),
    )
    # One *pending* invitation per email/company; accepted or revoked rows free
    # the slot so the address can be invited again.
    op.create_index(
        "uq_user_invitations_pending_email",
        "user_invitations",
        ["company_id", sa.text("lower(email)")],
        unique=True,
        postgresql_where=sa.text("accepted_at IS NULL AND revoked_at IS NULL"),
    )
    op.create_index("ix_user_invitations_company_id", "user_invitations", ["company_id"])
    op.execute("CREATE INDEX ix_user_invitations_email_lower ON user_invitations (lower(email))")

    _seed_plans()


def _seed_plans() -> None:
    plans = sa.table(
        "subscription_plans",
        sa.column("code", sa.String),
        sa.column("name", sa.String),
        sa.column("description", sa.Text),
        sa.column("price_monthly", sa.Numeric),
        sa.column("currency", sa.String),
        sa.column("max_offices", sa.Integer),
        sa.column("max_offices_unlimited", sa.Boolean),
        sa.column("max_assets", sa.Integer),
        sa.column("max_assets_unlimited", sa.Boolean),
        sa.column("max_users", sa.Integer),
        sa.column("max_users_unlimited", sa.Boolean),
        sa.column("inter_office_borrowing", sa.Boolean),
        sa.column("company_dashboard", sa.Boolean),
        sa.column("full_reports", sa.Boolean),
        sa.column("export_reports", sa.Boolean),
        sa.column("email_alerts", sa.Boolean),
        sa.column("entitlements_json", sa.JSON),
        sa.column("sort_order", sa.Integer),
    )
    rows: list[dict[str, Any]] = []
    for plan in SUBSCRIPTION_PLANS:
        row: dict[str, Any] = dict(plan)
        # Serialize explicitly so the JSONB seed is driver-independent.
        row["entitlements_json"] = json.dumps(plan["entitlements_json"])
        rows.append(row)
    op.get_bind().execute(plans.insert(), rows)


def downgrade() -> None:
    # Dropping the tables removes the enum columns; drop the type afterwards.
    for table in (
        "user_invitations",
        "refresh_tokens",
        "users",
        "subscriptions",
        "asset_categories",
        "offices",
        "companies",
        "subscription_plans",
    ):
        op.drop_table(table)
    op.execute("DROP TYPE IF EXISTS user_role")
