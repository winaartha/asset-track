"""Declarative base shared by every tenant-scoped model.

Tenant tables set `__rls__ = True`; the owning Alembic migration then enables
`FORCE ROW LEVEL SECURITY` and applies `RLS_POLICY_EXPRESSION` via the helpers
in `app.db.rls`. The contract lives here so every module opts in the same way.
"""

from __future__ import annotations

from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    """Base class for all ORM models."""


class TenantModel(Base):
    """Marker base for tables that must be isolated per tenant (company_id)."""

    __abstract__ = True
    __rls__ = True
