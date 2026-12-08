"""Integration tests for ``/api/v1/invitations`` (module 02, task 2.3)."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import select

from app.core.security import hash_token
from app.db.models import Company, User, UserInvitation, UserRole
from tests.support import (
    API,
    AUTH,
    PASSWORD,
    bearer,
    create_office,
    login,
    register_owner,
    unique_email,
)

INVITATIONS = f"{API}/invitations"


async def test_owner_invites_and_invitee_accepts(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = UUID(owner["user"]["company_id"])
    branch = await create_office(
        harness.maker, company_id=company_id, name="Cabang Bali", code="BALI"
    )

    invitee_email = unique_email("staf")
    response = await harness.client.post(
        INVITATIONS,
        json={
            "email": invitee_email,
            "role": UserRole.INVENTORY_MANAGER.value,
            "office_id": str(branch.id),
        },
        headers=bearer(owner),
    )
    assert response.status_code == 201, response.text
    invitation = response.json()["invitation"]
    assert invitation["email"] == invitee_email
    assert invitation["role"] == "inventory_manager"
    assert invitation["office_id"] == str(branch.id)
    assert invitation["office_name"] == "Cabang Bali"
    assert invitation["status"] == "pending"

    raw_token = harness.email.last_token("Undangan")
    async with harness.maker() as session:
        stored = await session.scalar(
            select(UserInvitation).where(
                UserInvitation.token_hash == hash_token(raw_token)
            )
        )
        assert stored is not None
        assert stored.accepted_at is None
        assert stored.revoked_at is None
        assert stored.invited_by_user_id == UUID(owner["user"]["id"])

    accept = await harness.client.post(
        f"{INVITATIONS}/accept",
        json={
            "token": raw_token,
            "name": "Siti Rahma",
            "password": PASSWORD,
        },
    )
    assert accept.status_code == 200, accept.text
    member = accept.json()["user"]
    assert member["role"] == "inventory_manager"
    assert member["office_id"] == str(branch.id)
    assert member["office_name"] == "Cabang Bali"
    assert member["is_email_verified"] is True
    assert member["is_active"] is True

    # The invited account can log in and is scoped to its office.
    member_login = await login(harness.client, email=invitee_email)
    me = await harness.client.get(f"{AUTH}/me", headers=bearer(member_login))
    assert me.status_code == 200
    assert me.json()["role"] == "inventory_manager"
    assert me.json()["office_id"] == str(branch.id)

    async with harness.maker() as session:
        stored = await session.scalar(
            select(UserInvitation).where(
                UserInvitation.token_hash == hash_token(raw_token)
            )
        )
        assert stored is not None and stored.accepted_at is not None
        created = await session.scalar(
            select(User).where(User.email == invitee_email)
        )
        assert created is not None and created.role == UserRole.INVENTORY_MANAGER


async def test_office_scoped_invitation_requires_office(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = UUID(owner["user"]["company_id"])
    branch = await create_office(
        harness.maker, company_id=company_id, name="Cabang", code="BRANCH"
    )

    missing_office = await harness.client.post(
        INVITATIONS,
        json={"email": unique_email("adm"), "role": "office_admin"},
        headers=bearer(owner),
    )
    assert missing_office.status_code == 422
    assert missing_office.json()["error"]["code"] == "OFFICE_REQUIRED"

    office_for_company_role = await harness.client.post(
        INVITATIONS,
        json={
            "email": unique_email("cadm"),
            "role": "company_admin",
            "office_id": str(branch.id),
        },
        headers=bearer(owner),
    )
    assert office_for_company_role.status_code == 422
    assert (
        office_for_company_role.json()["error"]["code"] == "OFFICE_NOT_ALLOWED"
    )


async def test_owner_cannot_invite_owner_or_super_admin(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)

    for role in ("company_owner", "super_admin"):
        response = await harness.client.post(
            INVITATIONS,
            json={"email": unique_email("nope"), "role": role},
            headers=bearer(owner),
        )
        assert response.status_code == 422, response.text
        assert response.json()["error"]["code"] == "VALIDATION_ERROR"


async def test_duplicate_pending_invitation_and_expired_reinvite(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    email = unique_email("dup")
    payload = {"email": email, "role": "company_admin"}

    first = await harness.client.post(
        INVITATIONS, json=payload, headers=bearer(owner)
    )
    assert first.status_code == 201, first.text
    old_token = harness.email.last_token("Undangan")

    duplicate = await harness.client.post(
        INVITATIONS, json=payload, headers=bearer(owner)
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "INVITATION_PENDING"

    # Expire the pending invitation, then re-invite: the old row is revoked so
    # the partial unique index frees the address.
    async with harness.maker() as session:
        row = await session.scalar(
            select(UserInvitation).where(UserInvitation.email == email)
        )
        assert row is not None
        row.expires_at = datetime.now(UTC) - timedelta(minutes=1)
        await session.commit()

    reinvite = await harness.client.post(
        INVITATIONS, json=payload, headers=bearer(owner)
    )
    assert reinvite.status_code == 201, reinvite.text
    new_token = harness.email.last_token("Undangan")
    assert new_token != old_token

    async with harness.maker() as session:
        rows = (
            await session.scalars(
                select(UserInvitation)
                .where(UserInvitation.email == email)
                .order_by(UserInvitation.created_at)
            )
        ).all()
        assert len(rows) == 2
        assert rows[0].revoked_at is not None
        assert rows[1].revoked_at is None

    # The re-issued token works, while the expired/revoked one does not.
    accepted = await harness.client.post(
        f"{INVITATIONS}/accept",
        json={"token": new_token, "name": "Test", "password": PASSWORD},
    )
    assert accepted.status_code == 200, accepted.text

    replay_old = await harness.client.post(
        f"{INVITATIONS}/accept",
        json={"token": old_token, "name": "Test", "password": PASSWORD},
    )
    assert replay_old.status_code == 400
    assert replay_old.json()["error"]["code"] == "INVALID_TOKEN"


async def test_free_plan_user_quota_rejects_fourth_seat(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)

    # Free plan: max_users = 3 (owner + two pending invitations).
    invitations = []
    for index in range(2):
        response = await harness.client.post(
            INVITATIONS,
            json={"email": unique_email(f"seat{index}"), "role": "company_admin"},
            headers=bearer(owner),
        )
        assert response.status_code == 201, response.text
        invitations.append(response.json()["invitation"])

    over_quota = await harness.client.post(
        INVITATIONS,
        json={"email": unique_email("seat-over"), "role": "company_admin"},
        headers=bearer(owner),
    )
    assert over_quota.status_code == 403
    error = over_quota.json()["error"]
    assert error["code"] == "USER_QUOTA_EXCEEDED"
    assert error["details"]["limit"] == 3
    assert error["details"]["used"] == 3

    # Accepting the seat that fills the plan is allowed (total stays at 3).
    token = harness.email.last_token("Undangan")
    accept = await harness.client.post(
        f"{INVITATIONS}/accept",
        json={"token": token, "name": "Seat One", "password": PASSWORD},
    )
    assert accept.status_code == 200, accept.text

    still_full = await harness.client.post(
        INVITATIONS,
        json={"email": unique_email("seat-still"), "role": "company_admin"},
        headers=bearer(owner),
    )
    assert still_full.status_code == 403
    assert still_full.json()["error"]["code"] == "USER_QUOTA_EXCEEDED"


async def test_accept_rejects_invalid_replayed_and_suspended(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = UUID(owner["user"]["company_id"])

    invalid = await harness.client.post(
        f"{INVITATIONS}/accept",
        json={"token": "not-a-real-token", "name": "Nope", "password": PASSWORD},
    )
    assert invalid.status_code == 400
    assert invalid.json()["error"]["code"] == "INVALID_TOKEN"

    invited_email = unique_email("replay")
    created = await harness.client.post(
        INVITATIONS,
        json={"email": invited_email, "role": "company_admin"},
        headers=bearer(owner),
    )
    assert created.status_code == 201, created.text
    token = harness.email.last_token("Undangan")

    accepted = await harness.client.post(
        f"{INVITATIONS}/accept",
        json={"token": token, "name": "Replay User", "password": PASSWORD},
    )
    assert accepted.status_code == 200, accepted.text

    replay = await harness.client.post(
        f"{INVITATIONS}/accept",
        json={"token": token, "name": "Replay Again", "password": PASSWORD},
    )
    assert replay.status_code == 400
    assert replay.json()["error"]["code"] == "INVALID_TOKEN"

    suspended_email = unique_email("susp")
    created = await harness.client.post(
        INVITATIONS,
        json={"email": suspended_email, "role": "company_admin"},
        headers=bearer(owner),
    )
    assert created.status_code == 201, created.text
    suspended_token = harness.email.last_token("Undangan")

    async with harness.maker() as session:
        company = await session.get(Company, company_id)
        assert company is not None
        company.status = "suspended"
        await session.commit()

    suspended = await harness.client.post(
        f"{INVITATIONS}/accept",
        json={"token": suspended_token, "name": "Susp User", "password": PASSWORD},
    )
    assert suspended.status_code == 403
    assert suspended.json()["error"]["code"] == "COMPANY_INACTIVE"
