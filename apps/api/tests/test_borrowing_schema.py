"""Schema, RLS, and contract-first skeleton tests for Wave 3 Phase 0."""

from __future__ import annotations

import uuid
from datetime import date

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from app.db.models import (
    Asset,
    AssetCategory,
    BorrowingItem,
    BorrowingItemStatus,
    BorrowingRequest,
    Company,
    Office,
)
from tests.conftest import AppHarness
from tests.support import bearer, register_owner


async def _seed_company_and_two_offices(
    harness: AppHarness,
) -> tuple[Company, Office, Office, Asset]:
    async with harness.maker() as session:
        async with session.begin():
            company = Company(
                name="PT Pinjam Nusantara",
                email=f"owner-{uuid.uuid4().hex[:8]}@example.com",
            )
            session.add(company)
            await session.flush()

            office_a = Office(
                company_id=company.id,
                name="Kantor Bali",
                code="BAL",
                is_primary=True,
            )
            office_b = Office(
                company_id=company.id,
                name="Kantor Jakarta",
                code="JKT",
                is_primary=False,
            )
            category = AssetCategory(
                company_id=company.id,
                name="Elektronik",
            )
            session.add_all([office_a, office_b, category])
            await session.flush()

            asset_id = uuid.uuid4()
            asset = Asset(
                id=asset_id,
                company_id=company.id,
                home_office_id=office_a.id,
                current_office_id=office_a.id,
                category_id=category.id,
                asset_code="AST-BAL-0001",
                qr_payload=f"assettrack://assets/{asset_id}",
                asset_name="Laptop Operasional",
                is_depreciable=False,
            )
            session.add(asset)
            await session.flush()
            return company, office_a, office_b, asset


@pytest.mark.asyncio
async def test_borrowing_tables_have_rls_and_composite_indexes(
    app_harness: AppHarness,
) -> None:
    async with app_harness.maker() as session:
        rows = (
            await session.execute(
                text(
                    "SELECT relname, relrowsecurity, relforcerowsecurity "
                    "FROM pg_class WHERE relname IN "
                    "('borrowing_requests', 'borrowing_items', 'borrowing_extensions')"
                )
            )
        ).all()
        assert len(rows) == 3
        for _name, rls_enabled, rls_forced in rows:
            assert rls_enabled is True
            assert rls_forced is True

        index_names = {
            row[0]
            for row in (
                await session.execute(
                    text(
                        "SELECT indexname FROM pg_indexes WHERE tablename IN "
                        "('borrowing_requests', 'borrowing_items', 'borrowing_extensions')"
                    )
                )
            ).all()
        }
        assert "ix_borrowing_requests_company_source_status" in index_names
        assert "ix_borrowing_requests_company_target_status" in index_names
        assert "uq_borrowing_items_active_asset" in index_names


@pytest.mark.asyncio
async def test_borrowing_active_asset_partial_unique_lock(
    app_harness: AppHarness,
) -> None:
    company, office_a, office_b, asset = await _seed_company_and_two_offices(app_harness)

    async with app_harness.maker() as session:
        async with session.begin():
            req_1 = BorrowingRequest(
                company_id=company.id,
                request_code="BRW-0001",
                source_office_id=office_a.id,
                target_office_id=office_b.id,
                requested_start_date=date(2026, 12, 20),
                expected_return_date=date(2026, 12, 27),
                reason="Operasional proyek",
            )
            req_2 = BorrowingRequest(
                company_id=company.id,
                request_code="BRW-0002",
                source_office_id=office_a.id,
                target_office_id=office_b.id,
                requested_start_date=date(2026, 12, 20),
                expected_return_date=date(2026, 12, 28),
                reason="Operasional cadangan",
            )
            session.add_all([req_1, req_2])
            await session.flush()

            # Competing pending requests are allowed while one item is approved.
            session.add_all(
                [
                    BorrowingItem(
                        company_id=company.id,
                        borrowing_request_id=req_1.id,
                        asset_id=asset.id,
                        status=BorrowingItemStatus.APPROVED,
                    ),
                    BorrowingItem(
                        company_id=company.id,
                        borrowing_request_id=req_2.id,
                        asset_id=asset.id,
                        status=BorrowingItemStatus.PENDING,
                    ),
                ]
            )
            await session.flush()

            # Promoting a second active allocation for the same asset is blocked at DB level.
            with pytest.raises(IntegrityError):
                await session.execute(
                    text(
                        "UPDATE borrowing_items SET status = 'approved' "
                        "WHERE borrowing_request_id = :req_id"
                    ),
                    {"req_id": req_2.id},
                )


@pytest.mark.asyncio
async def test_wave3_contract_skeletons_return_501(app_harness: AppHarness) -> None:
    _payload, login_body = await register_owner(app_harness)
    headers = bearer(login_body)

    for path in (
        "/api/v1/borrowings",
        "/api/v1/dashboard/office",
        "/api/v1/dashboard/company",
        "/api/v1/reports/all_assets",
    ):
        resp = await app_harness.client.get(path, headers=headers)
        assert resp.status_code == 501, f"{path}: {resp.text}"
        assert resp.json()["error"]["code"] == "NOT_IMPLEMENTED"
