"""Role hierarchy and anti-escalation rules for user management (task 2.3).

The rules mirror the RBAC matrix in ``prd.md`` Bagian 7 and BR-12:

- ``company_owner`` may invite/manage ``company_admin``, ``office_admin`` and
  ``inventory_manager``;
- ``company_admin`` may invite/manage ``office_admin`` and
  ``inventory_manager`` only;
- ``office_admin`` may invite/manage ``inventory_manager`` in their own office;
- ``inventory_manager`` has no user-management access at all;
- nobody in a company may grant ``company_owner`` or ``super_admin``.

The helpers are pure policy (no database access) so they can be unit tested and
reused by both the ``users`` and ``invitations`` modules.
"""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from pydantic import AfterValidator

from app.core.dependencies import OFFICE_SCOPED_ROLES
from app.core.errors import ForbiddenError, ValidationFailedError
from app.db.models import UserRole

# Roles allowed to call user/invitation management endpoints.
MANAGE_USERS_ROLES = frozenset(
    {
        UserRole.COMPANY_OWNER,
        UserRole.COMPANY_ADMIN,
        UserRole.OFFICE_ADMIN,
    }
)

# Roles that may be granted through an invitation or role change. A company has
# exactly one owner and ``super_admin`` is platform-only, so neither is
# assignable here.
MANAGEABLE_ROLES = frozenset(
    {
        UserRole.COMPANY_ADMIN,
        UserRole.OFFICE_ADMIN,
        UserRole.INVENTORY_MANAGER,
    }
)

_MANAGED_ROLES: dict[UserRole, frozenset[UserRole]] = {
    UserRole.COMPANY_OWNER: MANAGEABLE_ROLES,
    UserRole.COMPANY_ADMIN: frozenset(
        {UserRole.OFFICE_ADMIN, UserRole.INVENTORY_MANAGER}
    ),
    UserRole.OFFICE_ADMIN: frozenset({UserRole.INVENTORY_MANAGER}),
}


def managed_roles(actor_role: UserRole) -> frozenset[UserRole]:
    """Return every role ``actor_role`` is allowed to grant/modify."""
    return _MANAGED_ROLES.get(actor_role, frozenset())


def ensure_can_manage_role(actor_role: UserRole, target_role: UserRole) -> None:
    """Reject a role assignment that exceeds the actor's authority."""
    allowed = managed_roles(actor_role)
    if target_role not in allowed:
        raise ForbiddenError(
            "Anda tidak berwenang mengelola role tersebut.",
            code="ROLE_ESCALATION_FORBIDDEN",
            details={
                "actor_role": actor_role.value,
                "target_role": target_role.value,
                "allowed_roles": sorted(role.value for role in allowed),
            },
        )


def _validate_manageable_role(value: UserRole) -> UserRole:
    if value not in MANAGEABLE_ROLES:
        allowed = ", ".join(sorted(role.value for role in MANAGEABLE_ROLES))
        raise ValueError(f"Role harus salah satu dari: {allowed}.")
    return value


# Pydantic-friendly alias used by request schemas. Invalid targets (including
# ``company_owner``/``super_admin``) become a 422 validation error.
ManageableRole = Annotated[UserRole, AfterValidator(_validate_manageable_role)]


def ensure_role_office_pair(role: UserRole, office_id: UUID | None) -> None:
    """Validate the role/office invariant shared by users and invitations.

    ``office_admin``/``inventory_manager`` require an office; company-level
    roles (``company_admin``) must not have one. The database CHECK constraints
    enforce the same contract, but rejecting early yields a clear 422.
    """
    if role in OFFICE_SCOPED_ROLES:
        if office_id is None:
            raise ValidationFailedError(
                "Role ini wajib memiliki office_id.",
                code="OFFICE_REQUIRED",
                details={"role": role.value},
            )
    elif office_id is not None:
        raise ValidationFailedError(
            "Role level perusahaan tidak boleh memiliki office_id.",
            code="OFFICE_NOT_ALLOWED",
            details={"role": role.value},
        )


__all__ = [
    "MANAGEABLE_ROLES",
    "MANAGE_USERS_ROLES",
    "ManageableRole",
    "ensure_can_manage_role",
    "ensure_role_office_pair",
    "managed_roles",
]
