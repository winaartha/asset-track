"""Unit tests for the RBAC policy helpers used by task 2.3."""

from __future__ import annotations

import uuid

import pytest
from pydantic import BaseModel, ValidationError

from app.core.errors import ForbiddenError, ValidationFailedError
from app.core.rbac import (
    MANAGEABLE_ROLES,
    ManageableRole,
    ensure_can_manage_role,
    ensure_role_office_pair,
    managed_roles,
)
from app.db.models import UserRole


class _RolePayload(BaseModel):
    role: ManageableRole


def test_manageable_roles_match_the_rbac_matrix() -> None:
    assert managed_roles(UserRole.COMPANY_OWNER) == frozenset(
        {
            UserRole.COMPANY_ADMIN,
            UserRole.OFFICE_ADMIN,
            UserRole.INVENTORY_MANAGER,
        }
    )
    assert managed_roles(UserRole.COMPANY_ADMIN) == frozenset(
        {UserRole.OFFICE_ADMIN, UserRole.INVENTORY_MANAGER}
    )
    assert managed_roles(UserRole.OFFICE_ADMIN) == frozenset(
        {UserRole.INVENTORY_MANAGER}
    )
    assert managed_roles(UserRole.INVENTORY_MANAGER) == frozenset()
    assert managed_roles(UserRole.SUPER_ADMIN) == frozenset()


@pytest.mark.parametrize(
    "actor,target",
    [
        (UserRole.COMPANY_OWNER, UserRole.COMPANY_ADMIN),
        (UserRole.COMPANY_OWNER, UserRole.OFFICE_ADMIN),
        (UserRole.COMPANY_OWNER, UserRole.INVENTORY_MANAGER),
        (UserRole.COMPANY_ADMIN, UserRole.OFFICE_ADMIN),
        (UserRole.COMPANY_ADMIN, UserRole.INVENTORY_MANAGER),
        (UserRole.OFFICE_ADMIN, UserRole.INVENTORY_MANAGER),
    ],
)
def test_allowed_role_assignments(actor: UserRole, target: UserRole) -> None:
    ensure_can_manage_role(actor, target)


@pytest.mark.parametrize(
    "actor,target",
    [
        (UserRole.COMPANY_ADMIN, UserRole.COMPANY_OWNER),
        (UserRole.COMPANY_ADMIN, UserRole.COMPANY_ADMIN),
        (UserRole.OFFICE_ADMIN, UserRole.COMPANY_OWNER),
        (UserRole.OFFICE_ADMIN, UserRole.COMPANY_ADMIN),
        (UserRole.OFFICE_ADMIN, UserRole.OFFICE_ADMIN),
        (UserRole.INVENTORY_MANAGER, UserRole.INVENTORY_MANAGER),
        (UserRole.SUPER_ADMIN, UserRole.COMPANY_ADMIN),
    ],
)
def test_forbidden_role_assignments(actor: UserRole, target: UserRole) -> None:
    with pytest.raises(ForbiddenError) as excinfo:
        ensure_can_manage_role(actor, target)
    assert excinfo.value.code == "ROLE_ESCALATION_FORBIDDEN"
    assert excinfo.value.status_code == 403


@pytest.mark.parametrize("role", [UserRole.COMPANY_OWNER, UserRole.SUPER_ADMIN])
def test_request_schema_rejects_unassignable_roles(role: UserRole) -> None:
    with pytest.raises(ValidationError):
        _RolePayload(role=role)


@pytest.mark.parametrize("role", sorted(MANAGEABLE_ROLES, key=lambda r: r.value))
def test_request_schema_accepts_manageable_roles(role: UserRole) -> None:
    assert _RolePayload(role=role).role is role


@pytest.mark.parametrize(
    "role",
    [UserRole.OFFICE_ADMIN, UserRole.INVENTORY_MANAGER],
)
def test_office_scoped_roles_require_an_office(role: UserRole) -> None:
    with pytest.raises(ValidationFailedError) as excinfo:
        ensure_role_office_pair(role, None)
    assert excinfo.value.code == "OFFICE_REQUIRED"


def test_company_level_roles_reject_an_office() -> None:
    with pytest.raises(ValidationFailedError) as excinfo:
        ensure_role_office_pair(UserRole.COMPANY_ADMIN, uuid.uuid4())
    assert excinfo.value.code == "OFFICE_NOT_ALLOWED"


def test_role_office_pair_accepts_valid_combinations() -> None:
    ensure_role_office_pair(UserRole.COMPANY_ADMIN, None)
    ensure_role_office_pair(UserRole.OFFICE_ADMIN, uuid.uuid4())
    ensure_role_office_pair(UserRole.INVENTORY_MANAGER, uuid.uuid4())
