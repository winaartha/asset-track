"""Subscription billing cycle columns and invoices table (module 04, task 1.1).

Extends ``subscriptions`` with the billing-cycle state consumed by the
EntitlementGuard and the 7-day Grace Period job:

- ``grace_period_ends_at`` — deadline of the ``past_due`` grace window;
- ``pending_downgrade_plan_id`` — plan to activate at the end of the paid
  period when a downgrade is scheduled.

``soft_locked`` already ships with revision ``20261215_0004``. Creates
``invoices`` (money as ``NUMERIC(15,2)``) and enables the canonical tenant RLS
policy via ``enable_tenant_rls``. ``company_id`` is denormalized on the invoice
as required by PRD Bagian 6 so the policy and indexes need no joins.

Revision ID: 20261215_0006
Revises: 20261215_0005
Create Date: 2026-12-15
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op
from app.db.rls import disable_tenant_rls, enable_tenant_rls

revision: str = "20261215_0006"
down_revision: str | None = "20261215_0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "subscriptions",
        sa.Column("grace_period_ends_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "subscriptions",
        sa.Column("pending_downgrade_plan_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_foreign_key(
        "fk_subscriptions_pending_downgrade_plan_id",
        "subscriptions",
        "subscription_plans",
        ["pending_downgrade_plan_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index(
        "ix_subscriptions_pending_downgrade_plan_id",
        "subscriptions",
        ["pending_downgrade_plan_id"],
    )

    op.create_table(
        "invoices",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "company_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("companies.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "subscription_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("subscriptions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "plan_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("subscription_plans.id"),
            nullable=False,
        ),
        sa.Column("amount", sa.Numeric(15, 2), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False, server_default=sa.text("'IDR'")),
        sa.Column(
            "status", sa.String(20), nullable=False, server_default=sa.text("'pending'")
        ),
        sa.Column(
            "provider",
            sa.String(40),
            nullable=False,
            server_default=sa.text("'internal_simulator'"),
        ),
        sa.Column("external_reference", sa.String(120)),
        sa.Column("paid_at", sa.DateTime(timezone=True)),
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
        sa.CheckConstraint("amount >= 0", name="ck_invoices_amount_non_negative"),
        sa.CheckConstraint(
            "status IN ('pending', 'paid', 'failed')",
            name="ck_invoices_status",
        ),
    )
    op.create_index("ix_invoices_company_id", "invoices", ["company_id"])
    op.create_index("ix_invoices_subscription_id", "invoices", ["subscription_id"])
    op.create_index("ix_invoices_plan_id", "invoices", ["plan_id"])
    op.create_index("ix_invoices_status", "invoices", ["status"])
    op.create_index("ix_invoices_external_reference", "invoices", ["external_reference"])

    enable_tenant_rls("invoices")


def downgrade() -> None:
    disable_tenant_rls("invoices")

    op.drop_index("ix_invoices_external_reference", table_name="invoices")
    op.drop_index("ix_invoices_status", table_name="invoices")
    op.drop_index("ix_invoices_plan_id", table_name="invoices")
    op.drop_index("ix_invoices_subscription_id", table_name="invoices")
    op.drop_index("ix_invoices_company_id", table_name="invoices")
    op.drop_table("invoices")

    op.drop_index(
        "ix_subscriptions_pending_downgrade_plan_id", table_name="subscriptions"
    )
    op.drop_constraint(
        "fk_subscriptions_pending_downgrade_plan_id",
        "subscriptions",
        type_="foreignkey",
    )
    op.drop_column("subscriptions", "pending_downgrade_plan_id")
    op.drop_column("subscriptions", "grace_period_ends_at")
