"""Tests for the idempotent QA dummy data seeder (Issue #166)."""

from __future__ import annotations

from scripts.seed_dummy_data import (
    DEFAULT_PASSWORD,
    SUPER_ADMIN_EMAIL,
    seed_dummy_dataset,
)
from tests.support import AUTH, AppHarness, bearer


async def test_seed_dummy_dataset_is_idempotent_and_loggable(
    app_harness: AppHarness,
) -> None:
    # First run creates all dummy records.
    async with app_harness.maker() as session:
        async with session.begin():
            first = await seed_dummy_dataset(session, storage=app_harness.storage)

    assert first.companies_created == 2
    assert first.offices_created == 4
    assert first.users_created == 9
    assert first.assets_created == 30
    assert first.photos_created == 30
    assert first.borrowings_created == 4
    assert first.invoices_created == 2

    # Second run is a clean no-op (zero duplicates).
    async with app_harness.maker() as session:
        async with session.begin():
            second = await seed_dummy_dataset(session, storage=app_harness.storage)

    assert second.companies_created == 0
    assert second.offices_created == 0
    assert second.users_created == 0
    assert second.assets_created == 0
    assert second.photos_created == 0
    assert second.borrowings_created == 0
    assert second.invoices_created == 0

    # Seeded accounts across all roles can log in and query live endpoints.
    for email in (
        SUPER_ADMIN_EMAIL,
        "owner@nusantara.example.com",
        "office.hq@nusantara.example.com",
        "inv.hq@nusantara.example.com",
        "owner@sinarmandiri.example.com",
    ):
        resp = await app_harness.client.post(
            f"{AUTH}/login",
            json={"email": email, "password": DEFAULT_PASSWORD},
        )
        assert resp.status_code == 200, (email, resp.text)

    # Pro owner sees company dashboard, borrowings, and invoices.
    pro_login = (
        await app_harness.client.post(
            f"{AUTH}/login",
            json={"email": "owner@nusantara.example.com", "password": DEFAULT_PASSWORD},
        )
    ).json()
    headers = bearer(pro_login)

    dash = await app_harness.client.get("/api/v1/dashboard/company", headers=headers)
    assert dash.status_code == 200, dash.text
    assert dash.json()["total_offices"] == 3
    assert dash.json()["total_assets"] == 24

    assets_resp = await app_harness.client.get("/api/v1/assets?limit=30", headers=headers)
    assert assets_resp.status_code == 200, assets_resp.text
    assert assets_resp.json()["total"] == 24
    assert all(item["primary_photo_url"] is not None for item in assets_resp.json()["items"])

    invoices = await app_harness.client.get("/api/v1/subscriptions/invoices", headers=headers)
    assert invoices.status_code == 200
    assert invoices.json()["total"] == 2
