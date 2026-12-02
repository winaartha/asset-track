"""Declarative base shared by every tenant-scoped model.

Tenant tables set `__rls__ = True`; Alembic then enables `FORCE ROW LEVEL
SECURITY` and applies `RLS_POLICY_EXPRESSION` via the helpers in
`app.db.rls`. Nothing uses this yet (first model arrives in task 2.x), but the
contract is fixed here so modules stay consistent.
"""

from __future__ import annotations

from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    """Base class for all ORM models."""


class TenantModel(Base):
    """Marker base for tables that must be isolated per tenant (company_id)."""

    __abstract__ = True
    __rls__ = True
