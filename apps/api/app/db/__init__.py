"""Package init for ORM models.

Importing this module registers every table on ``Base.metadata`` so Alembic
autogenerate/`alembic check` sees the full schema. Each domain module owns its
own models file; add it to the imports below as modules land.
"""

from __future__ import annotations

from app.db.base import Base, TenantModel
from app.db.models import (
    AssetCategory,
    AuthToken,
    AuthTokenPurpose,
    Company,
    Invoice,
    Notification,
    Office,
    RefreshToken,
    Subscription,
    SubscriptionPlan,
    User,
    UserInvitation,
    UserRole,
)

__all__ = [
    "AssetCategory",
    "AuthToken",
    "AuthTokenPurpose",
    "Base",
    "Company",
    "Invoice",
    "Notification",
    "Office",
    "RefreshToken",
    "Subscription",
    "SubscriptionPlan",
    "TenantModel",
    "User",
    "UserInvitation",
    "UserRole",
]
