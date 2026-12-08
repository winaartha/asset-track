"""Tenant RLS policies for the bootstrap schema (module 02, task 1.2).

Enables and *forces* PostgreSQL Row Level Security on the initial tenant tables
with the canonical policy from ``app.db.rls``:

- ``offices``
- ``asset_categories``
- ``subscriptions``
- ``user_invitations``

``users`` and ``refresh_tokens`` are intentionally left without RLS: login,
registration and refresh must resolve an identity before a tenant context
exists. Those flows use the audited ``bypass_rls_session`` and every tenant
query still filters by ``company_id``.

The role-vs-office CHECK constraints (``ck_users_role_company_office``,
``ck_user_invitations_role_office`` and ``ck_user_invitations_no_super_admin``)
already ship with the table definitions in revision ``20261208_0001`` so the
constraints are in place before any row can be written. This revision adds the
runtime enforcement; ``tests/test_tenant_rls_migration.py`` pins both the
policies and the constraint behaviour against a live PostgreSQL database.

Revision ID: 20261208_0002
Revises: 20261208_0001
Create Date: 2026-12-08
"""

from __future__ import annotations

from collections.abc import Sequence

from app.db.rls import disable_tenant_rls, enable_tenant_rls

revision: str = "20261208_0002"
down_revision: str | None = "20261208_0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Tenant tables present at this point in the schema. New tenant tables added by
# later modules enable RLS in their own migration via ``enable_tenant_rls``.
TENANT_TABLES: tuple[str, ...] = (
    "offices",
    "asset_categories",
    "subscriptions",
    "user_invitations",
)


def upgrade() -> None:
    for table in TENANT_TABLES:
        enable_tenant_rls(table)


def downgrade() -> None:
    # Reverse order keeps the downgrade symmetric with ``upgrade``; policy drops
    # do not depend on each other, but the ordering makes the intent obvious.
    for table in reversed(TENANT_TABLES):
        disable_tenant_rls(table)
