"""Alembic helpers that enforce tenant Row Level Security on a table.

Usage in a migration:

    from app.db.rls import enable_tenant_rls

    def upgrade() -> None:
        op.create_table("assets", ...)  # includes company_id UUID NOT NULL
        enable_tenant_rls("assets")

This keeps the policy definition identical to the runtime contract declared in
`RLS_POLICY_EXPRESSION`.
"""

from __future__ import annotations

from sqlalchemy import text

from alembic import op
from app.core.database import RLS_POLICY_EXPRESSION

POLICY_NAME = "tenant_isolation_policy"


def enable_tenant_rls(table_name: str) -> None:
    """Enable and force RLS on `table_name` with the standard tenant policy."""
    quoted = f'"{table_name}"'
    op.execute(text(f"ALTER TABLE {quoted} ENABLE ROW LEVEL SECURITY"))
    op.execute(text(f"ALTER TABLE {quoted} FORCE ROW LEVEL SECURITY"))
    op.execute(
        text(
            f"CREATE POLICY {POLICY_NAME} ON {quoted} "
            f"USING ({RLS_POLICY_EXPRESSION}) "
            f"WITH CHECK ({RLS_POLICY_EXPRESSION})"
        )
    )


def disable_tenant_rls(table_name: str) -> None:
    """Drop the policy and switch RLS off (used by downgrade)."""
    quoted = f'"{table_name}"'
    op.execute(text(f"DROP POLICY IF EXISTS {POLICY_NAME} ON {quoted}"))
    op.execute(text(f"ALTER TABLE {quoted} NO FORCE ROW LEVEL SECURITY"))
    op.execute(text(f"ALTER TABLE {quoted} DISABLE ROW LEVEL SECURITY"))
