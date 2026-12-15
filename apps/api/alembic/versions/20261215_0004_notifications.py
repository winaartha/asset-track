"""In-App notifications table with tenant RLS (module 03, task 1.1).

Creates ``notifications`` with per-user rows scoped to a company. RLS uses the
canonical tenant policy so a company can never see another tenant's inbox, and
the composite index ``(user_id, is_read, created_at)`` supports listing,
unread-count, and mark-all-read queries.

Revision ID: 20261215_0004
Revises: 20261208_0003
Create Date: 2026-12-15
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op
from app.db.rls import disable_tenant_rls, enable_tenant_rls

revision: str = "20261215_0004"
down_revision: str | None = "20261208_0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

INDEX_NAME = "ix_notifications_user_id_is_read_created_at"


def upgrade() -> None:
    op.create_table(
        "notifications",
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
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("type", sa.String(64), nullable=False),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("reference_type", sa.String(64), nullable=True),
        sa.Column("reference_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("is_read", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.create_index(
        INDEX_NAME,
        "notifications",
        ["user_id", "is_read", "created_at"],
    )
    enable_tenant_rls("notifications")


def downgrade() -> None:
    disable_tenant_rls("notifications")
    op.drop_index(INDEX_NAME, table_name="notifications")
    op.drop_table("notifications")
