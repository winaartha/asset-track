"""QR lookup ``GET /api/v1/assets/by-qr/{payload}`` (module 06, task 2.5).

- Unit: ``parse_qr_payload`` accepts only the canonical
  ``assettrack://assets/<uuid>`` token, in raw or URL-encoded form.
- Integration (live PostgreSQL): the lookup is confined to the caller's
  company through ``TenantSession`` RLS, skips archived assets, keeps the
  office scope of ``office_admin``/``inventory_manager``, and answers every
  miss (unknown, malformed, archived, another tenant) with the same ``404``.
"""

from __future__ import annotations

from urllib.parse import quote
from uuid import UUID, uuid4

import pytest

from app.db.models import UserRole
from app.modules.assets.qr import MAX_QR_PAYLOAD_LENGTH, build_qr_payload, parse_qr_payload
from tests.support import API, bearer, create_office, create_user, login, register_owner

ASSETS = f"{API}/assets"
ASSET_ID = UUID("6f1c2d3e-4a5b-4c6d-8e7f-901234567890")
CANONICAL = f"assettrack://assets/{ASSET_ID}"


# --------------------------------------------------------------------------- #
# Unit: payload parsing
# --------------------------------------------------------------------------- #


def test_build_qr_payload_uses_the_canonical_scheme() -> None:
    assert build_qr_payload(ASSET_ID) == CANONICAL


@pytest.mark.parametrize(
    "raw",
    [
        pytest.param(CANONICAL, id="raw"),
        pytest.param(quote(CANONICAL, safe=""), id="url-encoded"),
        pytest.param(quote(quote(CANONICAL, safe=""), safe=""), id="double-encoded"),
        pytest.param(f"  {CANONICAL}\n", id="surrounding-whitespace"),
        pytest.param(f"{CANONICAL}/", id="trailing-slash"),
        pytest.param(f"AssetTrack://Assets/{ASSET_ID}", id="scheme-and-host-case"),
        pytest.param(f"assettrack:/assets/{ASSET_ID}", id="proxy-merged-slashes"),
        pytest.param(f"assettrack://assets/{str(ASSET_ID).upper()}", id="uppercase-uuid"),
    ],
)
def test_parse_qr_payload_accepts_canonical_token_variants(raw: str) -> None:
    assert parse_qr_payload(raw) == ASSET_ID


@pytest.mark.parametrize(
    "raw",
    [
        pytest.param("", id="empty"),
        pytest.param(str(ASSET_ID), id="bare-uuid"),
        pytest.param(f"https://evil.example/assets/{ASSET_ID}", id="foreign-url"),
        pytest.param(f"assettrack://offices/{ASSET_ID}", id="wrong-resource"),
        pytest.param("assettrack://assets/not-a-uuid", id="invalid-uuid"),
        pytest.param(f"assettrack://assets/{ASSET_ID}/photos", id="extra-segment"),
        pytest.param(f"assettrack://assets/{ASSET_ID}?x=1", id="query-string"),
        pytest.param(f"{CANONICAL}%", id="broken-encoding"),
        pytest.param(f"{CANONICAL}%FF", id="invalid-utf8-encoding"),
        pytest.param("a" * (MAX_QR_PAYLOAD_LENGTH + 1), id="oversized"),
    ],
)
def test_parse_qr_payload_rejects_anything_else(raw: str) -> None:
    assert parse_qr_payload(raw) is None


# --------------------------------------------------------------------------- #
# Integration helpers
# --------------------------------------------------------------------------- #


async def _create_asset(harness, actor: dict, *, office_id: str | None = None) -> dict:
    offices = await harness.client.get(f"{API}/offices", headers=bearer(actor))
    assert offices.status_code == 200, offices.text
    categories = await harness.client.get(f"{API}/company/categories", headers=bearer(actor))
    assert categories.status_code == 200, categories.text
    response = await harness.client.post(
        ASSETS,
        json={
            "home_office_id": office_id or offices.json()[0]["id"],
            "category_id": categories.json()[0]["id"],
            "asset_name": "Laptop QR",
            "is_depreciable": False,
        },
        headers=bearer(actor),
    )
    assert response.status_code == 201, response.text
    return response.json()


async def _lookup(harness, actor: dict, payload: str):
    """Mirror `api.assets.byQr`, which sends the payload `encodeURIComponent`-encoded."""
    return await harness.client.get(
        f"{ASSETS}/by-qr/{quote(payload, safe='')}", headers=bearer(actor)
    )


def _assert_not_found(response) -> None:
    assert response.status_code == 404, response.text
    assert response.json()["error"]["code"] == "ASSET_NOT_FOUND"


# --------------------------------------------------------------------------- #
# Integration: endpoint behaviour
# --------------------------------------------------------------------------- #


async def test_lookup_returns_asset_detail_for_own_company(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    asset = await _create_asset(harness, owner)

    response = await _lookup(harness, owner, asset["qr_payload"])

    assert response.status_code == 200, response.text
    detail = response.json()
    assert detail["id"] == asset["id"]
    assert detail["qr_payload"] == f"assettrack://assets/{asset['id']}"
    assert "depreciation" in detail
    assert "photos" in detail


async def test_lookup_accepts_unencoded_and_double_encoded_paths(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    asset = await _create_asset(harness, owner)
    payload = asset["qr_payload"]

    raw = await harness.client.get(f"{ASSETS}/by-qr/{payload}", headers=bearer(owner))
    double = await harness.client.get(
        f"{ASSETS}/by-qr/{quote(quote(payload, safe=''), safe='')}", headers=bearer(owner)
    )

    assert raw.status_code == 200, raw.text
    assert double.status_code == 200, double.text
    assert raw.json()["id"] == double.json()["id"] == asset["id"]


async def test_lookup_hides_assets_of_another_company(app_harness) -> None:
    harness = app_harness
    _payload_a, owner_a = await register_owner(harness, company_name="PT Alpha")
    _payload_b, owner_b = await register_owner(harness, company_name="PT Beta")
    asset_b = await _create_asset(harness, owner_b)

    _assert_not_found(await _lookup(harness, owner_a, asset_b["qr_payload"]))
    # The owner of the asset still resolves it, so the 404 above is tenant isolation.
    assert (await _lookup(harness, owner_b, asset_b["qr_payload"])).status_code == 200


@pytest.mark.parametrize(
    "payload",
    [
        pytest.param(f"assettrack://assets/{uuid4()}", id="unknown-asset"),
        pytest.param("assettrack://assets/not-a-uuid", id="malformed"),
        pytest.param("https://example.com/promo", id="arbitrary-qr"),
    ],
)
async def test_lookup_answers_unknown_or_arbitrary_qr_with_404(app_harness, payload: str) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)

    _assert_not_found(await _lookup(harness, owner, payload))


async def test_lookup_skips_archived_assets(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    asset = await _create_asset(harness, owner)
    archived = await harness.client.delete(f"{ASSETS}/{asset['id']}", headers=bearer(owner))
    assert archived.status_code == 200, archived.text

    _assert_not_found(await _lookup(harness, owner, asset["qr_payload"]))


async def test_lookup_keeps_office_scope_for_inventory_managers(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id = UUID(owner["user"]["company_id"])
    branch = await create_office(
        harness.maker, company_id=company_id, name="Cabang Bali", code="BAL"
    )
    own_office_asset = await _create_asset(harness, owner, office_id=str(branch.id))
    other_office_asset = await _create_asset(harness, owner)
    manager = await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.INVENTORY_MANAGER,
        office_id=branch.id,
    )
    manager_session = await login(harness.client, email=manager.email)

    own = await _lookup(harness, manager_session, own_office_asset["qr_payload"])
    other = await _lookup(harness, manager_session, other_office_asset["qr_payload"])

    assert own.status_code == 200, own.text
    assert other.status_code == 403, other.text
    assert other.json()["error"]["code"] == "OFFICE_ACCESS_DENIED"


async def test_lookup_requires_authentication(app_harness) -> None:
    harness = app_harness

    response = await harness.client.get(f"{ASSETS}/by-qr/{quote(CANONICAL, safe='')}")

    assert response.status_code == 401, response.text
