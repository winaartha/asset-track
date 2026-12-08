"""Cross-cutting acceptance tests for module ``02-auth-and-rbac`` (task 4.1).

The focused suites already cover registration, refresh rotation, password reset,
quotas, and the RBAC matrix. This module adds the remaining end-to-end
guarantees from issue #39 that are not exercised by a dedicated test:

- AC-08: a platform ``super_admin`` is rejected by tenant management endpoints.
- Both office-scoped roles (``office_admin`` and ``inventory_manager``) require
  an ``office_id`` when invited through the HTTP API.
"""

from __future__ import annotations

from uuid import UUID

import pytest

from tests.support import (
    API,
    bearer,
    create_office,
    create_super_admin,
    login,
    register_owner,
    unique_email,
)

USERS = f"{API}/users"
INVITATIONS = f"{API}/invitations"
OFFICES = f"{API}/offices"


async def test_ac08_super_admin_is_rejected_by_tenant_management_endpoints(
    app_harness,
) -> None:
    """A platform admin has no tenant context and must never manage a company."""
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = UUID(owner["user"]["company_id"])
    office = await create_office(
        harness.maker, company_id=company_id, name="Kantor", code="OPS"
    )

    super_admin = await create_super_admin(harness.maker)
    super_login = await login(harness.client, email=super_admin.email)
    headers = bearer(super_login)

    calls = [
        ("GET", USERS, None),
        ("GET", OFFICES, None),
        (
            "POST",
            INVITATIONS,
            {"email": unique_email("nope"), "role": "company_admin"},
        ),
        (
            "PATCH",
            f"{USERS}/{owner['user']['id']}/role",
            {"role": "inventory_manager", "office_id": str(office.id)},
        ),
        (
            "PATCH",
            f"{USERS}/{owner['user']['id']}/status",
            {"is_active": False},
        ),
    ]

    for method, url, body in calls:
        response = await harness.client.request(
            method, url, json=body, headers=headers
        )
        assert response.status_code == 403, (method, url, response.text)
        assert response.json()["error"]["code"] == "ROLE_FORBIDDEN"


@pytest.mark.parametrize("role", ["office_admin", "inventory_manager"])
async def test_office_scoped_invitations_require_an_office(
    app_harness, role: str
) -> None:
    """Office-scoped roles cannot be invited without an explicit office."""
    harness = app_harness
    _payload, owner = await register_owner(harness)

    response = await harness.client.post(
        INVITATIONS,
        json={"email": unique_email("no-office"), "role": role},
        headers=bearer(owner),
    )

    assert response.status_code == 422, response.text
    error = response.json()["error"]
    assert error["code"] == "OFFICE_REQUIRED"
    assert error["details"]["role"] == role
