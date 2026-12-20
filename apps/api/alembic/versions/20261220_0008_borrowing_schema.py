"""Borrowing requests, borrowing items, and extension requests (module 08, task 1.1).

Creates the ``borrowing_request_status``, ``borrowing_item_status``,
``borrowing_return_condition``, and ``borrowing_extension_status`` enums plus
the ``borrowing_requests``, ``borrowing_items``, and ``borrowing_extensions``
tables with tenant RLS policies, composite office/status indexes, and the
partial unique allocation lock index on ``borrowing_items``.

Revision ID: 20261220_0008
Revises: 20261216_0007
Create Date: 2026-12-20
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op
from app.db.models import (
    BorrowingExtensionStatus,
    BorrowingItemStatus,
    BorrowingRequestStatus,
    BorrowingReturnCondition,
)
from app.db.rls import disable_tenant_rls, enable_tenant_rls

revision: str = "20261220_0008"
down_revision: str | None = "20261216_0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

REQUEST_STATUS_VALUES = tuple(m.value for m in BorrowingRequestStatus)
ITEM_STATUS_VALUES = tuple(m.value for m in BorrowingItemStatus)
RETURN_CONDITION_VALUES = tuple(m.value for m in BorrowingReturnCondition)
EXTENSION_STATUS_VALUES = tuple(m.value for m in BorrowingExtensionStatus)


def _request_status_enum(*, create_type: bool = False) -> postgresql.ENUM:
    return postgresql.ENUM(
        *REQUEST_STATUS_VALUES,
        name="borrowing_request_status",
        create_type=create_type,
    )


def _item_status_enum(*, create_type: bool = False) -> postgresql.ENUM:
    return postgresql.ENUM(
        *ITEM_STATUS_VALUES,
        name="borrowing_item_status",
        create_type=create_type,
    )


def _return_condition_enum(*, create_type: bool = False) -> postgresql.ENUM:
    return postgresql.ENUM(
        *RETURN_CONDITION_VALUES,
        name="borrowing_return_condition",
        create_type=create_type,
    )


def _extension_status_enum(*, create_type: bool = False) -> postgresql.ENUM:
    return postgresql.ENUM(
        *EXTENSION_STATUS_VALUES,
        name="borrowing_extension_status",
        create_type=create_type,
    )


def upgrade() -> None:
    bind = op.get_bind()
    _request_status_enum(create_type=True).create(bind, checkfirst=True)
    _item_status_enum(create_type=True).create(bind, checkfirst=True)
    _return_condition_enum(create_type=True).create(bind, checkfirst=True)
    _extension_status_enum(create_type=True).create(bind, checkfirst=True)

    op.create_table(
        "borrowing_requests",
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
        sa.Column("request_code", sa.String(50), nullable=False),
        sa.Column(
            "source_office_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("offices.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "target_office_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("offices.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "requested_by_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "approved_by_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "received_by_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "status",
            _request_status_enum(create_type=False),
            nullable=False,
            server_default=sa.text("'pending_approval'"),
        ),
        sa.Column("requested_start_date", sa.Date(), nullable=False),
        sa.Column("expected_return_date", sa.Date(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("handover_notes", sa.Text(), nullable=True),
        sa.Column("rejection_reason", sa.Text(), nullable=True),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("ready_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("received_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("expires_at", sa.Date(), nullable=True),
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
        sa.CheckConstraint(
            "source_office_id <> target_office_id",
            name="ck_borrowing_requests_distinct_offices",
        ),
        sa.CheckConstraint(
            "expected_return_date >= requested_start_date",
            name="ck_borrowing_requests_date_order",
        ),
    )

    op.create_index(
        "uq_borrowing_requests_company_code",
        "borrowing_requests",
        ["company_id", "request_code"],
        unique=True,
    )
    op.create_index(
        "ix_borrowing_requests_company_source_status",
        "borrowing_requests",
        ["company_id", "source_office_id", "status"],
    )
    op.create_index(
        "ix_borrowing_requests_company_target_status",
        "borrowing_requests",
        ["company_id", "target_office_id", "status"],
    )
    op.create_index(
        "ix_borrowing_requests_company_status_return_date",
        "borrowing_requests",
        ["company_id", "status", "expected_return_date"],
    )
    enable_tenant_rls("borrowing_requests")

    op.create_table(
        "borrowing_items",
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
            "borrowing_request_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("borrowing_requests.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "asset_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("assets.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "status",
            _item_status_enum(create_type=False),
            nullable=False,
            server_default=sa.text("'pending'"),
        ),
        sa.Column("return_requested_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "return_requested_by_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("returned_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "return_confirmed_by_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "return_condition",
            _return_condition_enum(create_type=False),
            nullable=True,
        ),
        sa.Column("return_notes", sa.Text(), nullable=True),
        sa.Column("rejection_reason", sa.Text(), nullable=True),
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
    )

    op.create_index(
        "uq_borrowing_items_request_asset",
        "borrowing_items",
        ["borrowing_request_id", "asset_id"],
        unique=True,
    )
    op.create_index(
        "uq_borrowing_items_active_asset",
        "borrowing_items",
        ["asset_id"],
        unique=True,
        postgresql_where=sa.text(
            "status IN ('approved', 'ready_for_handover', 'borrowed', 'return_requested')"
        ),
    )
    op.create_index(
        "ix_borrowing_items_company_request",
        "borrowing_items",
        ["company_id", "borrowing_request_id"],
    )
    op.create_index(
        "ix_borrowing_items_company_asset_status",
        "borrowing_items",
        ["company_id", "asset_id", "status"],
    )
    enable_tenant_rls("borrowing_items")

    op.create_table(
        "borrowing_extensions",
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
            "borrowing_request_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("borrowing_requests.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "requested_by_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "reviewed_by_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("previous_expected_return_date", sa.Date(), nullable=False),
        sa.Column("requested_expected_return_date", sa.Date(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column(
            "status",
            _extension_status_enum(create_type=False),
            nullable=False,
            server_default=sa.text("'pending'"),
        ),
        sa.Column("review_notes", sa.Text(), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint(
            "requested_expected_return_date > previous_expected_return_date",
            name="ck_borrowing_extensions_later_date",
        ),
    )

    op.create_index(
        "ix_borrowing_extensions_company_request",
        "borrowing_extensions",
        ["company_id", "borrowing_request_id", "created_at"],
    )
    enable_tenant_rls("borrowing_extensions")


def downgrade() -> None:
    disable_tenant_rls("borrowing_extensions")
    op.drop_index(
        "ix_borrowing_extensions_company_request",
        table_name="borrowing_extensions",
    )
    op.drop_table("borrowing_extensions")

    disable_tenant_rls("borrowing_items")
    op.drop_index(
        "ix_borrowing_items_company_asset_status",
        table_name="borrowing_items",
    )
    op.drop_index(
        "ix_borrowing_items_company_request",
        table_name="borrowing_items",
    )
    op.drop_index(
        "uq_borrowing_items_active_asset",
        table_name="borrowing_items",
    )
    op.drop_index(
        "uq_borrowing_items_request_asset",
        table_name="borrowing_items",
    )
    op.drop_table("borrowing_items")

    disable_tenant_rls("borrowing_requests")
    op.drop_index(
        "ix_borrowing_requests_company_status_return_date",
        table_name="borrowing_requests",
    )
    op.drop_index(
        "ix_borrowing_requests_company_target_status",
        table_name="borrowing_requests",
    )
    op.drop_index(
        "ix_borrowing_requests_company_source_status",
        table_name="borrowing_requests",
    )
    op.drop_index(
        "uq_borrowing_requests_company_code",
        table_name="borrowing_requests",
    )
    op.drop_table("borrowing_requests")

    bind = op.get_bind()
    _extension_status_enum().drop(bind, checkfirst=True)
    _return_condition_enum().drop(bind, checkfirst=True)
    _item_status_enum().drop(bind, checkfirst=True)
    _request_status_enum().drop(bind, checkfirst=True)
