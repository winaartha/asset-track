"""Assets, asset photos, and append-only asset activity logs (module 06, tasks 1.1-1.2).

Creates the ``asset_condition`` and ``asset_operational_status`` PostgreSQL enums
plus the ``assets``, ``asset_photos``, and ``asset_activity_logs`` tables with
tenant RLS policies, partial unique ``(company_id, asset_code)`` on non-archived
assets, unique ``qr_payload``, condition/status integrity constraints, and
composite filter indexes.

Revision ID: 20261216_0007
Revises: 20261215_0006
Create Date: 2026-12-16
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op
from app.db.models import AssetCondition, AssetOperationalStatus
from app.db.rls import disable_tenant_rls, enable_tenant_rls

revision: str = "20261216_0007"
down_revision: str | None = "20261215_0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

ASSET_CONDITION_VALUES = tuple(member.value for member in AssetCondition)
ASSET_STATUS_VALUES = tuple(member.value for member in AssetOperationalStatus)


def _condition_enum(*, create_type: bool = False) -> postgresql.ENUM:
    return postgresql.ENUM(
        *ASSET_CONDITION_VALUES,
        name="asset_condition",
        create_type=create_type,
    )


def _status_enum(*, create_type: bool = False) -> postgresql.ENUM:
    return postgresql.ENUM(
        *ASSET_STATUS_VALUES,
        name="asset_operational_status",
        create_type=create_type,
    )


def upgrade() -> None:
    bind = op.get_bind()
    _condition_enum(create_type=True).create(bind, checkfirst=True)
    _status_enum(create_type=True).create(bind, checkfirst=True)

    op.create_table(
        "assets",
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
            "home_office_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("offices.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "current_office_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("offices.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "category_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("asset_categories.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("asset_code", sa.String(50), nullable=False),
        sa.Column("qr_payload", sa.String(100), nullable=False),
        sa.Column("asset_name", sa.String(150), nullable=False),
        sa.Column("brand", sa.String(100), nullable=True),
        sa.Column("model", sa.String(100), nullable=True),
        sa.Column("serial_number", sa.String(100), nullable=True),
        sa.Column(
            "condition",
            _condition_enum(create_type=False),
            nullable=False,
            server_default=sa.text("'good'"),
        ),
        sa.Column(
            "operational_status",
            _status_enum(create_type=False),
            nullable=False,
            server_default=sa.text("'available'"),
        ),
        sa.Column(
            "is_depreciable",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("true"),
        ),
        sa.Column(
            "depreciation_method",
            sa.String(32),
            nullable=False,
            server_default=sa.text("'straight_line'"),
        ),
        sa.Column("purchase_date", sa.Date(), nullable=True),
        sa.Column("purchase_price", sa.Numeric(15, 2), nullable=True),
        sa.Column(
            "residual_value",
            sa.Numeric(15, 2),
            nullable=False,
            server_default=sa.text("0"),
        ),
        sa.Column("useful_life_months", sa.Integer(), nullable=True),
        sa.Column("depreciation_start_date", sa.Date(), nullable=True),
        sa.Column("depreciation_stopped_at", sa.Date(), nullable=True),
        sa.Column("warranty_expiration", sa.Date(), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_by_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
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
            "depreciation_method IN ('straight_line')",
            name="ck_assets_depreciation_method",
        ),
        sa.CheckConstraint(
            "purchase_price IS NULL OR purchase_price >= 0",
            name="ck_assets_purchase_price_non_negative",
        ),
        sa.CheckConstraint(
            "residual_value >= 0",
            name="ck_assets_residual_value_non_negative",
        ),
        sa.CheckConstraint(
            "useful_life_months IS NULL OR useful_life_months > 0",
            name="ck_assets_useful_life_positive",
        ),
        sa.CheckConstraint(
            "purchase_price IS NULL OR residual_value <= purchase_price",
            name="ck_assets_residual_le_purchase",
        ),
        sa.CheckConstraint(
            "(NOT is_depreciable) OR ("
            "purchase_date IS NOT NULL "
            "AND purchase_price IS NOT NULL "
            "AND useful_life_months IS NOT NULL)",
            name="ck_assets_depreciable_fields",
        ),
        sa.CheckConstraint(
            "(condition = 'good') OR (operational_status <> 'available')",
            name="ck_assets_condition_not_available_when_impaired",
        ),
    )
    op.create_index(
        "uq_assets_company_asset_code_active",
        "assets",
        ["company_id", "asset_code"],
        unique=True,
        postgresql_where=sa.text("archived_at IS NULL"),
    )
    op.create_index("uq_assets_qr_payload", "assets", ["qr_payload"], unique=True)
    op.create_index(
        "ix_assets_company_home_office", "assets", ["company_id", "home_office_id"]
    )
    op.create_index(
        "ix_assets_company_current_office",
        "assets",
        ["company_id", "current_office_id"],
    )
    op.create_index(
        "ix_assets_company_operational_status",
        "assets",
        ["company_id", "operational_status"],
    )
    op.create_index(
        "ix_assets_company_condition", "assets", ["company_id", "condition"]
    )
    op.create_index(
        "ix_assets_company_category", "assets", ["company_id", "category_id"]
    )
    enable_tenant_rls("assets")

    op.create_table(
        "asset_photos",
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
            "asset_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("assets.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("object_key", sa.String(255), nullable=False),
        sa.Column("content_type", sa.String(64), nullable=False),
        sa.Column("file_size_bytes", sa.Integer(), nullable=False),
        sa.Column(
            "sort_order",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("0"),
        ),
        sa.Column(
            "uploaded_by_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint(
            "file_size_bytes > 0 AND file_size_bytes <= 5242880",
            name="ck_asset_photos_size",
        ),
        sa.CheckConstraint(
            "content_type IN ('image/jpeg', 'image/png', 'image/webp')",
            name="ck_asset_photos_content_type",
        ),
    )
    op.create_index(
        "uq_asset_photos_object_key", "asset_photos", ["object_key"], unique=True
    )
    op.create_index(
        "ix_asset_photos_company_asset", "asset_photos", ["company_id", "asset_id"]
    )
    enable_tenant_rls("asset_photos")

    op.create_table(
        "asset_activity_logs",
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
            "asset_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("assets.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "actor_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("action", sa.String(64), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("old_values", postgresql.JSONB(), nullable=True),
        sa.Column("new_values", postgresql.JSONB(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.create_index(
        "ix_asset_activity_logs_company_asset_created",
        "asset_activity_logs",
        ["company_id", "asset_id", "created_at"],
    )
    enable_tenant_rls("asset_activity_logs")


def downgrade() -> None:
    disable_tenant_rls("asset_activity_logs")
    op.drop_index(
        "ix_asset_activity_logs_company_asset_created",
        table_name="asset_activity_logs",
    )
    op.drop_table("asset_activity_logs")

    disable_tenant_rls("asset_photos")
    op.drop_index("ix_asset_photos_company_asset", table_name="asset_photos")
    op.drop_index("uq_asset_photos_object_key", table_name="asset_photos")
    op.drop_table("asset_photos")

    disable_tenant_rls("assets")
    op.drop_index("ix_assets_company_category", table_name="assets")
    op.drop_index("ix_assets_company_condition", table_name="assets")
    op.drop_index("ix_assets_company_operational_status", table_name="assets")
    op.drop_index("ix_assets_company_current_office", table_name="assets")
    op.drop_index("ix_assets_company_home_office", table_name="assets")
    op.drop_index("uq_assets_qr_payload", table_name="assets")
    op.drop_index("uq_assets_company_asset_code_active", table_name="assets")
    op.drop_table("assets")

    bind = op.get_bind()
    _status_enum(create_type=False).drop(bind, checkfirst=True)
    _condition_enum(create_type=False).drop(bind, checkfirst=True)
