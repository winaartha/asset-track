"""Unit tests for the shared RBAC dependencies (module 02, task 2.2).

``require_roles`` is exercised through a tiny FastAPI app whose
``get_current_user`` dependency is overridden, while ``assert_office_access``
and ``get_current_tenant_db`` are tested directly. No database is required.
"""

from __future__ import annotations

import asyncio
import contextlib
import uuid
from typing import Annotated

import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from app.core.dependencies import (
    COMPANY_WIDE_ROLES,
    OFFICE_SCOPED_ROLES,
    assert_office_access,
    get_current_tenant_db,
    get_current_user,
    require_roles,
)
from app.core.errors import ForbiddenError, install_error_handlers
from app.db.models import User, UserRole


def _user(
    role: UserRole,
    *,
    company_id: uuid.UUID | None = uuid.uuid4(),
    office_id: uuid.UUID | None = None,
) -> User:
    return User(
        id=uuid.uuid4(),
        company_id=company_id,
        office_id=office_id,
        name="Test User",
        email=f"user-{uuid.uuid4().hex[:10]}@example.com",
        password_hash="not-a-real-hash",
        role=role,
        is_email_verified=True,
        is_active=True,
    )


def _client_for(user: User) -> TestClient:
    app = FastAPI()
    install_error_handlers(app)
    app.dependency_overrides[get_current_user] = lambda: user

    @app.get("/guarded")
    async def guarded(
        current_user: Annotated[
            User,
            Depends(
                require_roles(UserRole.COMPANY_OWNER, UserRole.COMPANY_ADMIN)
            ),
        ],
    ) -> dict[str, str]:
        return {"role": current_user.role.value}

    return TestClient(app)


# --------------------------------------------------------------------------- #
# require_roles
# --------------------------------------------------------------------------- #


@pytest.mark.parametrize(
    "role", [UserRole.COMPANY_OWNER, UserRole.COMPANY_ADMIN]
)
def test_require_roles_allows_listed_roles(role: UserRole) -> None:
    response = _client_for(_user(role)).get("/guarded")

    assert response.status_code == 200
    assert response.json() == {"role": role.value}


@pytest.mark.parametrize(
    "role", [UserRole.OFFICE_ADMIN, UserRole.INVENTORY_MANAGER, UserRole.SUPER_ADMIN]
)
def test_require_roles_rejects_other_roles_with_envelope(role: UserRole) -> None:
    response = _client_for(_user(role)).get("/guarded")

    assert response.status_code == 403
    error = response.json()["error"]
    assert error["code"] == "ROLE_FORBIDDEN"
    assert error["details"]["current_role"] == role.value
    assert error["details"]["required_roles"] == ["company_admin", "company_owner"]


def test_require_roles_requires_at_least_one_role() -> None:
    with pytest.raises(ValueError, match="at least one role"):
        require_roles()


def test_require_roles_accepts_string_roles() -> None:
    user = _user(UserRole.COMPANY_OWNER)

    resolved = asyncio.run(require_roles("company_owner")(user))

    assert resolved is user


def test_require_roles_rejects_unknown_role() -> None:
    with pytest.raises(ValueError):
        require_roles("not_a_role")


# --------------------------------------------------------------------------- #
# assert_office_access
# --------------------------------------------------------------------------- #


@pytest.mark.parametrize("role", sorted(COMPANY_WIDE_ROLES, key=lambda r: r.value))
def test_company_wide_roles_may_access_any_office(role: UserRole) -> None:
    user = _user(role, office_id=None)
    # No exception even for an office the user is not personally bound to.
    assert_office_access(uuid.uuid4(), user)


def test_company_wide_roles_may_access_without_office() -> None:
    assert_office_access(None, _user(UserRole.COMPANY_OWNER))


@pytest.mark.parametrize("role", sorted(OFFICE_SCOPED_ROLES, key=lambda r: r.value))
def test_office_scoped_roles_may_access_their_own_office(role: UserRole) -> None:
    office_id = uuid.uuid4()
    user = _user(role, office_id=office_id)

    assert_office_access(office_id, user)


@pytest.mark.parametrize("role", sorted(OFFICE_SCOPED_ROLES, key=lambda r: r.value))
def test_office_scoped_roles_are_rejected_for_another_office(role: UserRole) -> None:
    user = _user(role, office_id=uuid.uuid4())

    with pytest.raises(ForbiddenError) as excinfo:
        assert_office_access(uuid.uuid4(), user)
    assert excinfo.value.status_code == 403
    assert excinfo.value.code == "OFFICE_ACCESS_DENIED"


@pytest.mark.parametrize("role", sorted(OFFICE_SCOPED_ROLES, key=lambda r: r.value))
def test_office_scoped_roles_are_rejected_without_office_target(role: UserRole) -> None:
    user = _user(role, office_id=uuid.uuid4())

    with pytest.raises(ForbiddenError):
        assert_office_access(None, user)


# --------------------------------------------------------------------------- #
# get_current_tenant_db
# --------------------------------------------------------------------------- #


async def test_tenant_session_requires_a_company_context() -> None:
    super_admin = _user(UserRole.SUPER_ADMIN, company_id=None, office_id=None)

    with pytest.raises(ForbiddenError) as excinfo:
        async for _session in get_current_tenant_db(super_admin):
            pytest.fail("super_admin must not get a tenant session")
    assert excinfo.value.code == "TENANT_CONTEXT_REQUIRED"


async def test_tenant_session_is_bound_to_the_user_company(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    captured: dict[str, object] = {}

    @contextlib.asynccontextmanager
    async def fake_tenant_session(company_id):
        captured["company_id"] = company_id
        yield "tenant-session"

    monkeypatch.setattr(
        "app.core.dependencies.tenant_session", fake_tenant_session
    )

    company_id = uuid.uuid4()
    user = _user(UserRole.COMPANY_ADMIN, company_id=company_id)
    sessions = [session async for session in get_current_tenant_db(user)]

    assert sessions == ["tenant-session"]
    assert captured["company_id"] == company_id
