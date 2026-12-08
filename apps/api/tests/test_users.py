"""Integration tests for ``/api/v1/users`` member management (task 2.3)."""

from __future__ import annotations

from uuid import UUID

from sqlalchemy import select

from app.db.models import RefreshToken, User, UserRole
from tests.support import (
    API,
    AUTH,
    PASSWORD,
    bearer,
    create_office,
    create_user,
    login,
    register_owner,
    set_user_limit,
    unique_email,
)

USERS = f"{API}/users"
INVITATIONS = f"{API}/invitations"


async def _company_id(owner: dict) -> UUID:
    return UUID(owner["user"]["company_id"])


async def test_owner_lists_members_with_pagination_and_filters(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = await _company_id(owner)

    office_a = await create_office(
        harness.maker, company_id=company_id, name="Kantor A", code="A"
    )
    office_b = await create_office(
        harness.maker, company_id=company_id, name="Kantor B", code="B"
    )
    await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.OFFICE_ADMIN,
        office_id=office_a.id,
        name="Admin A",
        email=unique_email("admin-a"),
    )
    await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.INVENTORY_MANAGER,
        office_id=office_a.id,
        name="Staf A",
        email=unique_email("staf-a"),
    )
    await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.INVENTORY_MANAGER,
        office_id=office_b.id,
        name="Staf B",
        email=unique_email("staf-b"),
    )

    first_page = await harness.client.get(
        USERS, params={"limit": 2, "offset": 0}, headers=bearer(owner)
    )
    assert first_page.status_code == 200, first_page.text
    body = first_page.json()
    assert body["total"] == 4
    assert body["limit"] == 2
    assert body["offset"] == 0
    assert len(body["items"]) == 2

    all_members = await harness.client.get(USERS, headers=bearer(owner))
    assert all_members.status_code == 200
    assert all_members.json()["total"] == 4
    assert {item["role"] for item in all_members.json()["items"]} == {
        "company_owner",
        "office_admin",
        "inventory_manager",
    }

    by_office = await harness.client.get(
        USERS, params={"office_id": str(office_a.id)}, headers=bearer(owner)
    )
    assert by_office.status_code == 200
    assert by_office.json()["total"] == 2
    assert {item["office_name"] for item in by_office.json()["items"]} == {"Kantor A"}

    by_role = await harness.client.get(
        USERS, params={"role": "inventory_manager"}, headers=bearer(owner)
    )
    assert by_role.status_code == 200
    assert by_role.json()["total"] == 2

    search = await harness.client.get(
        USERS, params={"search": "Staf B"}, headers=bearer(owner)
    )
    assert search.status_code == 200
    assert search.json()["total"] == 1
    assert search.json()["items"][0]["name"] == "Staf B"

    inactive = await harness.client.get(
        USERS, params={"is_active": "false"}, headers=bearer(owner)
    )
    assert inactive.status_code == 200
    assert inactive.json()["total"] == 0


async def test_office_admin_only_sees_and_manages_own_office(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = await _company_id(owner)
    await set_user_limit(harness.maker, company_id=company_id, limit=10)

    office_a = await create_office(
        harness.maker, company_id=company_id, name="Kantor A", code="A"
    )
    office_b = await create_office(
        harness.maker, company_id=company_id, name="Kantor B", code="B"
    )
    admin_email = unique_email("office-admin")
    await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.OFFICE_ADMIN,
        office_id=office_a.id,
        email=admin_email,
    )
    member_a = await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.INVENTORY_MANAGER,
        office_id=office_a.id,
        name="Staf A",
        email=unique_email("staf-a"),
    )
    member_b = await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.INVENTORY_MANAGER,
        office_id=office_b.id,
        name="Staf B",
        email=unique_email("staf-b"),
    )
    admin_login = await login(harness.client, email=admin_email)

    listing = await harness.client.get(USERS, headers=bearer(admin_login))
    assert listing.status_code == 200, listing.text
    assert listing.json()["total"] == 2
    assert {item["id"] for item in listing.json()["items"]} == {
        str(admin_login["user"]["id"]),
        str(member_a.id),
    }

    cross_office_filter = await harness.client.get(
        USERS, params={"office_id": str(office_b.id)}, headers=bearer(admin_login)
    )
    assert cross_office_filter.status_code == 403
    assert cross_office_filter.json()["error"]["code"] == "OFFICE_ACCESS_DENIED"

    # office_admin may invite an inventory_manager into their own office only.
    promote = await harness.client.post(
        INVITATIONS,
        json={
            "email": unique_email("new-staf"),
            "role": "inventory_manager",
            "office_id": str(office_a.id),
        },
        headers=bearer(admin_login),
    )
    assert promote.status_code == 201, promote.text

    other_office = await harness.client.post(
        INVITATIONS,
        json={
            "email": unique_email("other-staf"),
            "role": "inventory_manager",
            "office_id": str(office_b.id),
        },
        headers=bearer(admin_login),
    )
    assert other_office.status_code == 403
    assert other_office.json()["error"]["code"] == "OFFICE_ACCESS_DENIED"

    escalation = await harness.client.post(
        INVITATIONS,
        json={"email": unique_email("escalate"), "role": "company_admin"},
        headers=bearer(admin_login),
    )
    assert escalation.status_code == 403
    assert escalation.json()["error"]["code"] == "ROLE_ESCALATION_FORBIDDEN"

    peer = await harness.client.post(
        INVITATIONS,
        json={
            "email": unique_email("peer"),
            "role": "office_admin",
            "office_id": str(office_a.id),
        },
        headers=bearer(admin_login),
    )
    assert peer.status_code == 403
    assert peer.json()["error"]["code"] == "ROLE_ESCALATION_FORBIDDEN"

    cross_office_role_change = await harness.client.patch(
        f"{USERS}/{member_b.id}/role",
        json={"role": "inventory_manager", "office_id": str(office_b.id)},
        headers=bearer(admin_login),
    )
    assert cross_office_role_change.status_code == 403
    assert (
        cross_office_role_change.json()["error"]["code"] == "OFFICE_ACCESS_DENIED"
    )

    promote_to_peer = await harness.client.patch(
        f"{USERS}/{member_a.id}/role",
        json={"role": "office_admin", "office_id": str(office_a.id)},
        headers=bearer(admin_login),
    )
    assert promote_to_peer.status_code == 403
    assert promote_to_peer.json()["error"]["code"] == "ROLE_ESCALATION_FORBIDDEN"

    demote_own_office = await harness.client.patch(
        f"{USERS}/{member_a.id}/role",
        json={"role": "inventory_manager", "office_id": str(office_a.id)},
        headers=bearer(admin_login),
    )
    assert demote_own_office.status_code == 200, demote_own_office.text


async def test_company_admin_cannot_manage_owner_or_peer(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = await _company_id(owner)
    await set_user_limit(harness.maker, company_id=company_id, limit=10)

    office = await create_office(
        harness.maker, company_id=company_id, name="Kantor", code="OPS"
    )
    admin_email = unique_email("company-admin")
    await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.COMPANY_ADMIN,
        email=admin_email,
    )
    peer_admin = await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.COMPANY_ADMIN,
        email=unique_email("company-admin-peer"),
    )
    office_admin = await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.OFFICE_ADMIN,
        office_id=office.id,
        email=unique_email("office-admin"),
    )
    admin_login = await login(harness.client, email=admin_email)

    listing = await harness.client.get(USERS, headers=bearer(admin_login))
    assert listing.status_code == 200
    assert listing.json()["total"] == 4

    invite_peer = await harness.client.post(
        INVITATIONS,
        json={"email": unique_email("peer-invite"), "role": "company_admin"},
        headers=bearer(admin_login),
    )
    assert invite_peer.status_code == 403
    assert invite_peer.json()["error"]["code"] == "ROLE_ESCALATION_FORBIDDEN"

    invite_office_admin = await harness.client.post(
        INVITATIONS,
        json={
            "email": unique_email("office-invite"),
            "role": "office_admin",
            "office_id": str(office.id),
        },
        headers=bearer(admin_login),
    )
    assert invite_office_admin.status_code == 201, invite_office_admin.text

    for target_id in (owner["user"]["id"], str(peer_admin.id)):
        role_change = await harness.client.patch(
            f"{USERS}/{target_id}/role",
            json={"role": "inventory_manager", "office_id": str(office.id)},
            headers=bearer(admin_login),
        )
        assert role_change.status_code == 403
        assert role_change.json()["error"]["code"] == "ROLE_ESCALATION_FORBIDDEN"

        status_change = await harness.client.patch(
            f"{USERS}/{target_id}/status",
            json={"is_active": False},
            headers=bearer(admin_login),
        )
        assert status_change.status_code == 403
        assert status_change.json()["error"]["code"] == "ROLE_ESCALATION_FORBIDDEN"

    manage_subordinate = await harness.client.patch(
        f"{USERS}/{office_admin.id}/role",
        json={"role": "inventory_manager", "office_id": str(office.id)},
        headers=bearer(admin_login),
    )
    assert manage_subordinate.status_code == 200, manage_subordinate.text
    assert manage_subordinate.json()["role"] == "inventory_manager"


async def test_inventory_manager_is_forbidden_everywhere(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = await _company_id(owner)
    office = await create_office(
        harness.maker, company_id=company_id, name="Kantor", code="OPS"
    )
    manager = await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.INVENTORY_MANAGER,
        office_id=office.id,
        email=unique_email("manager"),
    )
    target = await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.INVENTORY_MANAGER,
        office_id=office.id,
        email=unique_email("target"),
    )
    manager_login = await login(harness.client, email=manager.email)
    headers = bearer(manager_login)

    calls = [
        await harness.client.get(USERS, headers=headers),
        await harness.client.post(
            INVITATIONS,
            json={
                "email": unique_email("nope"),
                "role": "inventory_manager",
                "office_id": str(office.id),
            },
            headers=headers,
        ),
        await harness.client.patch(
            f"{USERS}/{target.id}/role",
            json={"role": "inventory_manager", "office_id": str(office.id)},
            headers=headers,
        ),
        await harness.client.patch(
            f"{USERS}/{target.id}/status",
            json={"is_active": False},
            headers=headers,
        ),
    ]
    for response in calls:
        assert response.status_code == 403, response.text
        assert response.json()["error"]["code"] == "ROLE_FORBIDDEN"


async def test_deactivation_revokes_sessions_and_reactivation_restores(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = await _company_id(owner)
    office = await create_office(
        harness.maker, company_id=company_id, name="Kantor", code="OPS"
    )
    member_email = unique_email("member")
    member = await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.INVENTORY_MANAGER,
        office_id=office.id,
        email=member_email,
    )
    member_login = await login(harness.client, email=member_email)

    deactivated = await harness.client.patch(
        f"{USERS}/{member.id}/status",
        json={"is_active": False},
        headers=bearer(owner),
    )
    assert deactivated.status_code == 200, deactivated.text
    assert deactivated.json()["is_active"] is False

    # The access token is rejected immediately and every refresh token revoked.
    me = await harness.client.get(
        f"{AUTH}/me", headers=bearer(member_login)
    )
    assert me.status_code == 401
    assert me.json()["error"]["code"] == "INVALID_TOKEN"

    refresh = await harness.client.post(
        f"{AUTH}/refresh",
        json={"refresh_token": member_login["refresh_token"]},
    )
    assert refresh.status_code == 401

    async with harness.maker() as session:
        tokens = (
            await session.scalars(
                select(RefreshToken).where(RefreshToken.user_id == member.id)
            )
        ).all()
        assert tokens
        assert all(token.revoked_at is not None for token in tokens)
        stored = await session.get(User, member.id)
        assert stored is not None and stored.is_active is False

    reactivated = await harness.client.patch(
        f"{USERS}/{member.id}/status",
        json={"is_active": True},
        headers=bearer(owner),
    )
    assert reactivated.status_code == 200
    assert reactivated.json()["is_active"] is True
    await login(harness.client, email=member_email)


async def test_role_change_requires_office_and_invalidates_tokens(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = await _company_id(owner)
    office = await create_office(
        harness.maker, company_id=company_id, name="Kantor", code="OPS"
    )
    admin_email = unique_email("promoted")
    admin = await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.COMPANY_ADMIN,
        email=admin_email,
    )
    admin_login = await login(harness.client, email=admin_email)

    missing_office = await harness.client.patch(
        f"{USERS}/{admin.id}/role",
        json={"role": "office_admin"},
        headers=bearer(owner),
    )
    assert missing_office.status_code == 422
    assert missing_office.json()["error"]["code"] == "OFFICE_REQUIRED"

    unknown_office = await harness.client.patch(
        f"{USERS}/{admin.id}/role",
        json={"role": "office_admin", "office_id": str(UUID(int=0))},
        headers=bearer(owner),
    )
    assert unknown_office.status_code == 404
    assert unknown_office.json()["error"]["code"] == "OFFICE_NOT_FOUND"

    changed = await harness.client.patch(
        f"{USERS}/{admin.id}/role",
        json={"role": "office_admin", "office_id": str(office.id)},
        headers=bearer(owner),
    )
    assert changed.status_code == 200, changed.text
    assert changed.json()["role"] == "office_admin"
    assert changed.json()["office_id"] == str(office.id)
    assert changed.json()["office_name"] == "Kantor"

    # The old access token no longer matches the database role/office claims.
    stale = await harness.client.get(f"{AUTH}/me", headers=bearer(admin_login))
    assert stale.status_code == 401
    assert stale.json()["error"]["code"] == "STALE_TOKEN"

    fresh_login = await login(harness.client, email=admin_email)
    me = await harness.client.get(f"{AUTH}/me", headers=bearer(fresh_login))
    assert me.status_code == 200
    assert me.json()["role"] == "office_admin"
    assert me.json()["office_id"] == str(office.id)


async def test_cross_company_targets_are_not_found(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    _other_payload, _other_owner = await register_owner(
        harness, company_name="PT Lain", office_name="Kantor Lain"
    )
    other_company_id = await _company_id(_other_owner)
    foreign_member = await create_user(
        harness.maker,
        company_id=other_company_id,
        role=UserRole.COMPANY_ADMIN,
        email=unique_email("foreign"),
    )

    response = await harness.client.patch(
        f"{USERS}/{foreign_member.id}/status",
        json={"is_active": False},
        headers=bearer(owner),
    )
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "USER_NOT_FOUND"


async def test_free_plan_quota_counts_only_active_users(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = await _company_id(owner)

    members = []
    for index in range(2):
        members.append(
            await create_user(
                harness.maker,
                company_id=company_id,
                role=UserRole.COMPANY_ADMIN,
                email=unique_email(f"quota{index}"),
            )
        )

    # Owner + 2 members == free-plan max_users (3): the next invite is rejected.
    quota = await harness.client.post(
        INVITATIONS,
        json={"email": unique_email("over"), "role": "inventory_manager",
              "office_id": None},
        headers=bearer(owner),
    )
    assert quota.status_code == 422  # office_id missing is validated first

    over = await harness.client.post(
        INVITATIONS,
        json={"email": unique_email("over"), "role": "company_admin"},
        headers=bearer(owner),
    )
    assert over.status_code == 403
    assert over.json()["error"]["code"] == "USER_QUOTA_EXCEEDED"

    # Deactivation frees an active seat on the free plan.
    await harness.client.patch(
        f"{USERS}/{members[0].id}/status",
        json={"is_active": False},
        headers=bearer(owner),
    )
    allowed = await harness.client.post(
        INVITATIONS,
        json={"email": unique_email("freed"), "role": "company_admin"},
        headers=bearer(owner),
    )
    assert allowed.status_code == 201, allowed.text


async def test_reactivation_rejected_when_quota_full(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = await _company_id(owner)

    members = [
        await create_user(
            harness.maker,
            company_id=company_id,
            role=UserRole.COMPANY_ADMIN,
            email=unique_email(f"reactivate{index}"),
        )
        for index in range(2)
    ]

    deactivated = await harness.client.patch(
        f"{USERS}/{members[0].id}/status",
        json={"is_active": False},
        headers=bearer(owner),
    )
    assert deactivated.status_code == 200, deactivated.text

    # active=2 + pending=0 -> the new invitation is allowed (used 2 < 3).
    invited_email = unique_email("seat-reuse")
    invite = await harness.client.post(
        INVITATIONS,
        json={"email": invited_email, "role": "company_admin"},
        headers=bearer(owner),
    )
    assert invite.status_code == 201, invite.text

    # active=2 + pending=1 == limit: reactivation would exceed max_users.
    reactivate = await harness.client.patch(
        f"{USERS}/{members[0].id}/status",
        json={"is_active": True},
        headers=bearer(owner),
    )
    assert reactivate.status_code == 403, reactivate.text
    error = reactivate.json()["error"]
    assert error["code"] == "USER_QUOTA_EXCEEDED"
    assert error["details"] == {
        "limit": 3,
        "used": 3,
        "active_users": 2,
        "pending_invitations": 1,
    }

    # Accepting the invitation fills the plan; reactivation is still rejected.
    token = harness.email.last_token("Undangan")
    accepted = await harness.client.post(
        f"{INVITATIONS}/accept",
        json={"token": token, "name": "Seat Reuse", "password": PASSWORD},
    )
    assert accepted.status_code == 200, accepted.text

    reactivate_after_accept = await harness.client.patch(
        f"{USERS}/{members[0].id}/status",
        json={"is_active": True},
        headers=bearer(owner),
    )
    assert reactivate_after_accept.status_code == 403
    assert (
        reactivate_after_accept.json()["error"]["code"] == "USER_QUOTA_EXCEEDED"
    )

    async with harness.maker() as session:
        stored = await session.get(User, members[0].id)
        assert stored is not None and stored.is_active is False


async def test_search_escapes_like_wildcards(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = await _company_id(owner)

    await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.COMPANY_ADMIN,
        name="Diskon 100% Staf",
        email=unique_email("persen"),
    )
    await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.COMPANY_ADMIN,
        name="Staf_Biasa",
        email=unique_email("garis-bawah"),
    )
    await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.COMPANY_ADMIN,
        name="Staf Biasa",
        email=unique_email("spasi"),
    )

    percent = await harness.client.get(
        USERS, params={"search": "%"}, headers=bearer(owner)
    )
    assert percent.status_code == 200, percent.text
    assert percent.json()["total"] == 1
    assert percent.json()["items"][0]["name"] == "Diskon 100% Staf"

    underscore = await harness.client.get(
        USERS, params={"search": "_"}, headers=bearer(owner)
    )
    assert underscore.status_code == 200, underscore.text
    assert underscore.json()["total"] == 1
    assert underscore.json()["items"][0]["name"] == "Staf_Biasa"
