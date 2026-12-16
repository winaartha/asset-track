"""Live-PostgreSQL integration tests for asset photo upload/delete (task 2.3).

The object-storage boundary is replaced with :class:`tests.support.FakeStorage`
so the tests exercise validation, metadata, presigned URLs, and cleanup without
requiring a running MinIO instance.
"""

from __future__ import annotations

import uuid
from uuid import UUID

from app.db.models import UserRole
from tests.support import (
    API,
    bearer,
    create_office,
    create_user,
    login,
    register_owner,
    unique_email,
)

ASSETS = f"{API}/assets"
CATEGORIES = f"{API}/company/categories"
OFFICES = f"{API}/offices"

JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 32 + b"\xff\xd9"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
WEBP = b"RIFF" + (16).to_bytes(4, "little") + b"WEBP" + b"VP8 " + b"\x00" * 32
MAX_BYTES = 5 * 1024 * 1024


async def _context(harness, owner: dict) -> tuple[UUID, UUID, UUID]:
    company_id = UUID(owner["user"]["company_id"])
    offices = await harness.client.get(OFFICES, headers=bearer(owner))
    assert offices.status_code == 200, offices.text
    office_id = UUID(offices.json()[0]["id"])
    categories = await harness.client.get(CATEGORIES, headers=bearer(owner))
    assert categories.status_code == 200, categories.text
    category_id = UUID(categories.json()[0]["id"])
    return company_id, office_id, category_id


async def _create_asset(harness, owner: dict, office_id: UUID, category_id: UUID) -> dict:
    response = await harness.client.post(
        ASSETS,
        json={
            "home_office_id": str(office_id),
            "category_id": str(category_id),
            "asset_name": "Laptop Foto",
            "is_depreciable": False,
        },
        headers=bearer(owner),
    )
    assert response.status_code == 201, response.text
    return response.json()


def _upload(harness, owner: dict, asset_id: str, *, data: bytes, name: str, type_: str):
    return harness.client.post(
        f"{ASSETS}/{asset_id}/photos",
        files={"file": (name, data, type_)},
        headers=bearer(owner),
    )


# --------------------------------------------------------------------------- #
# Upload happy path, magic bytes, presigned URLs
# --------------------------------------------------------------------------- #


async def test_upload_stores_jpeg_and_returns_presigned_url(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id, office_id, category_id = await _context(harness, owner)
    asset = await _create_asset(harness, owner, office_id, category_id)

    response = await _upload(
        harness,
        owner,
        asset["id"],
        data=JPEG,
        name="foto.jpg",
        type_="image/jpeg",
    )
    assert response.status_code == 201, response.text
    photo = response.json()

    assert photo["asset_id"] == asset["id"]
    assert photo["content_type"] == "image/jpeg"
    assert photo["file_size_bytes"] == len(JPEG)
    assert photo["sort_order"] == 0
    assert photo["object_key"].startswith(f"{company_id}/assets/{asset['id']}/")
    assert photo["object_key"].endswith(".jpg")
    assert photo["url"].startswith("https://storage.test/")
    assert harness.storage.objects[photo["object_key"]] == JPEG
    assert harness.storage.content_types[photo["object_key"]] == "image/jpeg"

    detail = await harness.client.get(f"{ASSETS}/{asset['id']}", headers=bearer(owner))
    assert detail.status_code == 200, detail.text
    body = detail.json()
    assert body["primary_photo_url"] == photo["url"]
    assert [item["id"] for item in body["photos"]] == [photo["id"]]

    listing = await harness.client.get(
        ASSETS, params={"search": asset["asset_code"]}, headers=bearer(owner)
    )
    assert listing.status_code == 200, listing.text
    assert listing.json()["items"][0]["primary_photo_url"] == photo["url"]


async def test_magic_bytes_override_filename_and_content_type(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)
    asset = await _create_asset(harness, owner, office_id, category_id)

    png_response = await _upload(
        harness,
        owner,
        asset["id"],
        data=PNG,
        name="payload.exe",
        type_="application/octet-stream",
    )
    assert png_response.status_code == 201, png_response.text
    png = png_response.json()
    assert png["content_type"] == "image/png"
    assert png["object_key"].endswith(".png")

    webp_response = await _upload(
        harness,
        owner,
        asset["id"],
        data=WEBP,
        name="notes.txt",
        type_="text/plain",
    )
    assert webp_response.status_code == 201, webp_response.text
    webp = webp_response.json()
    assert webp["content_type"] == "image/webp"
    assert webp["object_key"].endswith(".webp")
    assert webp["sort_order"] == 1


async def test_upload_rejects_non_image_magic_bytes(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)
    asset = await _create_asset(harness, owner, office_id, category_id)

    for data in (b"MZ\x90\x00executable", b"<script>alert(1)</script>", b""):
        response = await _upload(
            harness,
            owner,
            asset["id"],
            data=data,
            name="gambar.jpg",
            type_="image/jpeg",
        )
        assert response.status_code == 422, response.text
        assert response.json()["error"]["code"] in {
            "ASSET_PHOTO_INVALID_TYPE",
            "ASSET_PHOTO_EMPTY",
        }

    assert harness.storage.objects == {}


async def test_upload_rejects_files_over_five_megabytes(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)
    asset = await _create_asset(harness, owner, office_id, category_id)

    oversized = b"\xff\xd8\xff" + b"0" * MAX_BYTES
    response = await _upload(
        harness,
        owner,
        asset["id"],
        data=oversized,
        name="besar.jpg",
        type_="image/jpeg",
    )
    assert response.status_code == 413, response.text
    error = response.json()["error"]
    assert error["code"] == "ASSET_PHOTO_TOO_LARGE"
    assert error["details"]["max_bytes"] == MAX_BYTES
    assert harness.storage.objects == {}


async def test_exactly_five_megabytes_is_accepted(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)
    asset = await _create_asset(harness, owner, office_id, category_id)

    at_limit = b"\xff\xd8\xff" + b"0" * (MAX_BYTES - 3)
    assert len(at_limit) == MAX_BYTES
    response = await _upload(
        harness,
        owner,
        asset["id"],
        data=at_limit,
        name="pas.jpg",
        type_="image/jpeg",
    )
    assert response.status_code == 201, response.text
    assert response.json()["file_size_bytes"] == MAX_BYTES


# --------------------------------------------------------------------------- #
# Five-photo limit and delete
# --------------------------------------------------------------------------- #


async def test_sixth_photo_is_rejected_and_no_orphan_is_left(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)
    asset = await _create_asset(harness, owner, office_id, category_id)

    for number in range(5):
        response = await _upload(
            harness,
            owner,
            asset["id"],
            data=JPEG,
            name=f"foto-{number}.jpg",
            type_="image/jpeg",
        )
        assert response.status_code == 201, response.text
        assert response.json()["sort_order"] == number

    rejected = await _upload(
        harness,
        owner,
        asset["id"],
        data=JPEG,
        name="keenam.jpg",
        type_="image/jpeg",
    )
    assert rejected.status_code == 409, rejected.text
    error = rejected.json()["error"]
    assert error["code"] == "ASSET_PHOTO_LIMIT_REACHED"
    assert error["details"] == {"max_photos": 5, "current_photos": 5}
    assert len(harness.storage.objects) == 5

    detail = await harness.client.get(f"{ASSETS}/{asset['id']}", headers=bearer(owner))
    assert len(detail.json()["photos"]) == 5


async def test_delete_photo_removes_row_and_object(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)
    asset = await _create_asset(harness, owner, office_id, category_id)

    uploaded = await _upload(
        harness,
        owner,
        asset["id"],
        data=PNG,
        name="hapus.png",
        type_="image/png",
    )
    photo = uploaded.json()

    deleted = await harness.client.delete(
        f"{ASSETS}/{asset['id']}/photos/{photo['id']}",
        headers=bearer(owner),
    )
    assert deleted.status_code == 200, deleted.text
    assert deleted.json()["message"]
    assert photo["object_key"] in harness.storage.deleted
    assert photo["object_key"] not in harness.storage.objects

    detail = await harness.client.get(f"{ASSETS}/{asset['id']}", headers=bearer(owner))
    assert detail.json()["photos"] == []
    assert detail.json()["primary_photo_url"] is None

    repeated = await harness.client.delete(
        f"{ASSETS}/{asset['id']}/photos/{photo['id']}",
        headers=bearer(owner),
    )
    assert repeated.status_code == 404
    assert repeated.json()["error"]["code"] == "ASSET_PHOTO_NOT_FOUND"


async def test_delete_rejects_photo_from_another_asset(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)
    first = await _create_asset(harness, owner, office_id, category_id)
    second = await _create_asset(harness, owner, office_id, category_id)

    uploaded = await _upload(
        harness,
        owner,
        first["id"],
        data=JPEG,
        name="foto.jpg",
        type_="image/jpeg",
    )
    photo = uploaded.json()

    response = await harness.client.delete(
        f"{ASSETS}/{second['id']}/photos/{photo['id']}",
        headers=bearer(owner),
    )
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "ASSET_PHOTO_NOT_FOUND"


# --------------------------------------------------------------------------- #
# Archived assets, office scope, tenant isolation
# --------------------------------------------------------------------------- #


async def test_archived_asset_rejects_photo_upload_and_delete(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    _company_id, office_id, category_id = await _context(harness, owner)
    asset = await _create_asset(harness, owner, office_id, category_id)

    uploaded = await _upload(
        harness,
        owner,
        asset["id"],
        data=JPEG,
        name="foto.jpg",
        type_="image/jpeg",
    )
    photo = uploaded.json()

    archived = await harness.client.delete(f"{ASSETS}/{asset['id']}", headers=bearer(owner))
    assert archived.status_code == 200, archived.text

    upload_blocked = await _upload(
        harness,
        owner,
        asset["id"],
        data=JPEG,
        name="baru.jpg",
        type_="image/jpeg",
    )
    assert upload_blocked.status_code == 409
    assert upload_blocked.json()["error"]["code"] == "ASSET_ARCHIVED"

    delete_blocked = await harness.client.delete(
        f"{ASSETS}/{asset['id']}/photos/{photo['id']}",
        headers=bearer(owner),
    )
    assert delete_blocked.status_code == 409
    assert delete_blocked.json()["error"]["code"] == "ASSET_ARCHIVED"


async def test_office_scoped_role_cannot_upload_to_another_office(app_harness) -> None:
    harness = app_harness
    _payload, owner = await register_owner(harness)
    company_id, office_a, category_id = await _context(harness, owner)
    office_b = await create_office(
        harness.maker,
        company_id=company_id,
        name="Kantor Cabang",
        code="BRANCH",
    )

    manager_email = unique_email("manager")
    await create_user(
        harness.maker,
        company_id=company_id,
        role=UserRole.INVENTORY_MANAGER,
        office_id=office_a,
        email=manager_email,
    )
    manager = await login(harness.client, email=manager_email)

    foreign_asset = await _create_asset(harness, owner, office_b.id, category_id)
    response = await _upload(
        harness,
        manager,
        foreign_asset["id"],
        data=JPEG,
        name="foto.jpg",
        type_="image/jpeg",
    )
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "OFFICE_ACCESS_DENIED"
    assert harness.storage.objects == {}


async def test_photos_are_isolated_between_tenants(app_harness) -> None:
    harness = app_harness
    _payload_a, owner_a = await register_owner(harness, company_name="Tenant A")
    _payload_b, owner_b = await register_owner(harness, company_name="Tenant B")
    _company_a, office_a, category_a = await _context(harness, owner_a)

    asset = await _create_asset(harness, owner_a, office_a, category_a)
    uploaded = await _upload(
        harness,
        owner_a,
        asset["id"],
        data=JPEG,
        name="foto.jpg",
        type_="image/jpeg",
    )
    assert uploaded.status_code == 201, uploaded.text

    detail = await harness.client.get(f"{ASSETS}/{asset['id']}", headers=bearer(owner_b))
    assert detail.status_code == 404
    assert detail.json()["error"]["code"] == "ASSET_NOT_FOUND"

    upload = await _upload(
        harness,
        owner_b,
        asset["id"],
        data=JPEG,
        name="foto.jpg",
        type_="image/jpeg",
    )
    assert upload.status_code == 404

    delete = await harness.client.delete(
        f"{ASSETS}/{asset['id']}/photos/{uuid.uuid4()}",
        headers=bearer(owner_b),
    )
    assert delete.status_code == 404
