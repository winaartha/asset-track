"""AC-01 acceptance suite: tenant-isolated QR lookup (module 06, task 4.1 Part B).

Maps the ``qr-code-tracking`` spec scenarios
(``openspec/changes/06-asset-management-and-qr/specs/qr-code-tracking/spec.md``):

1. A user of company A scanning a QR of company A gets ``200`` with the asset
   detail needed to open Asset Detail.
2. A user of company A scanning a QR of company B, or an arbitrary QR, gets
   ``404 Not Found``. Every miss returns the *same* error body, so the API is
   not an oracle for which payloads exist in other tenants.
3. Zero cross-tenant leakage holds in PostgreSQL itself: connected as the
   runtime ``app_user`` role (RLS enforced), company A cannot even read the
   ``assets`` row behind company B's ``qr_payload``.

The HTTP harness runs as the owner role, which bypasses RLS; test 3 therefore
opens its own runtime-role connection (``TEST_DATABASE_URL``), following
``test_notifications_acceptance.py``. Endpoint edge cases (payload encodings,
archived assets, office scope) live in ``test_asset_qr_lookup.py``.
"""

from __future__ import annotations

import os
import re
from urllib.parse import quote
from uuid import UUID, uuid4

import pytest
from sqlalchemy import select, text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.db.models import Asset
from tests.support import API, bearer, register_owner, unique_email

ASSETS = f"{API}/assets"


# --------------------------------------------------------------------------- #
# Helpers
# --------------------------------------------------------------------------- #


async def _register_two_tenants(harness) -> tuple[dict, dict]:
    _payload_a, owner_a = await register_owner(harness, company_name="PT Alpha")
    _payload_b, owner_b = await register_owner(
        harness, email=unique_email("owner-b"), company_name="PT Beta"
    )
    return owner_a, owner_b


async def _create_asset(harness, owner: dict, *, name: str) -> dict:
    offices = await harness.client.get(f"{API}/offices", headers=bearer(owner))
    assert offices.status_code == 200, offices.text
    categories = await harness.client.get(f"{API}/company/categories", headers=bearer(owner))
    assert categories.status_code == 200, categories.text
    response = await harness.client.post(
        ASSETS,
        json={
            "home_office_id": offices.json()[0]["id"],
            "category_id": categories.json()[0]["id"],
            "asset_name": name,
            "is_depreciable": False,
        },
        headers=bearer(owner),
    )
    assert response.status_code == 201, response.text
    return response.json()


async def _scan(harness, actor: dict, payload: str):
    """Send the payload the way the mobile scanner does (`api.assets.byQr`)."""
    return await harness.client.get(
        f"{ASSETS}/by-qr/{quote(payload, safe='')}", headers=bearer(actor)
    )


# --------------------------------------------------------------------------- #
# AC-01 through the HTTP API
# --------------------------------------------------------------------------- #


async def test_ac01_scanning_own_company_qr_returns_asset_detail(app_harness) -> None:
    harness = app_harness
    owner_a, _owner_b = await _register_two_tenants(harness)
    asset_a = await _create_asset(harness, owner_a, name="Laptop Alpha")

    response = await _scan(harness, owner_a, asset_a["qr_payload"])

    assert response.status_code == 200, response.text
    detail = response.json()
    assert detail["id"] == asset_a["id"]
    assert detail["company_id"] == owner_a["user"]["company_id"]
    assert detail["asset_name"] == "Laptop Alpha"
    assert detail["qr_payload"] == asset_a["qr_payload"]


async def test_ac01_foreign_or_arbitrary_qr_returns_identical_404(app_harness) -> None:
    harness = app_harness
    owner_a, owner_b = await _register_two_tenants(harness)
    asset_b = await _create_asset(harness, owner_b, name="Laptop Beta")

    foreign = await _scan(harness, owner_a, asset_b["qr_payload"])
    unknown = await _scan(harness, owner_a, f"assettrack://assets/{uuid4()}")
    arbitrary = await _scan(harness, owner_a, "https://example.com/promo?ref=qr")

    for response in (foreign, unknown, arbitrary):
        assert response.status_code == 404, response.text
    # Same body for every miss: company A learns nothing about company B.
    assert foreign.json() == unknown.json() == arbitrary.json()
    assert foreign.json()["error"]["code"] == "ASSET_NOT_FOUND"
    assert "Laptop Beta" not in foreign.text

    # Isolation is symmetric, and company B still resolves its own asset.
    asset_a = await _create_asset(harness, owner_a, name="Laptop Alpha")
    assert (await _scan(harness, owner_b, asset_a["qr_payload"])).status_code == 404
    assert (await _scan(harness, owner_b, asset_b["qr_payload"])).status_code == 200


# --------------------------------------------------------------------------- #
# AC-01 at the database: RLS as the runtime role
# --------------------------------------------------------------------------- #


def _runtime_url_for(database: str | None) -> str:
    parsed = make_url(os.environ["TEST_DATABASE_URL"])
    if parsed.drivername.startswith(("postgresql", "postgresql+psycopg")):
        parsed = parsed.set(drivername="postgresql+asyncpg")
    return parsed.set(database=database).render_as_string(hide_password=False)


async def _grant_runtime_select(engine: AsyncEngine, role: str) -> None:
    # The scratch database is created by the owner role; grant the runtime
    # role read access like the production migrations do.
    assert re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", role)
    async with engine.begin() as conn:
        await conn.execute(text(f'GRANT USAGE ON SCHEMA public TO "{role}"'))
        await conn.execute(text(f'GRANT SELECT ON assets TO "{role}"'))


async def _set_company_context(session: AsyncSession, company_id: UUID) -> None:
    await session.execute(
        text("SELECT set_config('app.current_company_id', :company_id, true)"),
        {"company_id": str(company_id)},
    )


@pytest.mark.skipif(
    not os.getenv("TEST_DATABASE_URL"),
    reason="TEST_DATABASE_URL not set; cannot connect as the RLS runtime role",
)
async def test_ac01_qr_payload_rows_are_isolated_by_postgres_rls(app_harness) -> None:
    harness = app_harness
    owner_a, owner_b = await _register_two_tenants(harness)
    asset_a = await _create_asset(harness, owner_a, name="Laptop Alpha")
    asset_b = await _create_asset(harness, owner_b, name="Laptop Beta")
    company_a = UUID(owner_a["user"]["company_id"])

    owner_engine: AsyncEngine = harness.maker.kw["bind"]
    runtime_url = _runtime_url_for(owner_engine.url.database)
    role = make_url(runtime_url).username
    assert role
    await _grant_runtime_select(owner_engine, role)

    runtime_engine = create_async_engine(runtime_url)
    runtime_sessions = async_sessionmaker(
        bind=runtime_engine, class_=AsyncSession, expire_on_commit=False
    )
    try:
        # No application filter on company_id: only RLS decides what is visible.
        async with runtime_sessions() as session:
            async with session.begin():
                await _set_company_context(session, company_a)
                own = await session.scalar(
                    select(Asset.id).where(Asset.qr_payload == asset_a["qr_payload"])
                )
                foreign = await session.scalar(
                    select(Asset.id).where(Asset.qr_payload == asset_b["qr_payload"])
                )
                visible = set((await session.scalars(select(Asset.company_id))).all())
        assert own == UUID(asset_a["id"])
        assert foreign is None
        assert visible == {company_a}

        # Without a tenant context PostgreSQL exposes no asset at all.
        async with runtime_sessions() as session:
            async with session.begin():
                assert (await session.scalars(select(Asset.id))).all() == []
    finally:
        await runtime_engine.dispose()
