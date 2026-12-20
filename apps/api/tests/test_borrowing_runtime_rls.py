"""Validate borrowing migration 0008 against the engine needs (module 08, task 1.1).

Two layers:

1. Integrity: the database itself rejects same-office requests, return dates
   before the start date, extensions that do not move the date later, and a
   second active allocation of one asset (all as the owner role).
2. Isolation: connected as the runtime ``app_user`` role (the FastAPI test
   harness runs as the table owner, which bypasses RLS), tenant A can neither
   read, update, delete, nor insert tenant B rows in any of the three
   borrowing tables, and an empty tenant context exposes nothing.

The runtime part needs ``TEST_DATABASE_URL`` (the ``app_user`` connection
string) in addition to ``TEST_MIGRATION_DATABASE_URL``.
"""

from __future__ import annotations

import os
import re
import uuid
from datetime import date

import pytest
from sqlalchemy import select, text, update
from sqlalchemy.engine import make_url
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.db.models import (
    Asset,
    AssetCategory,
    BorrowingExtension,
    BorrowingItem,
    BorrowingItemStatus,
    BorrowingRequest,
    Company,
    Office,
)
from tests.conftest import AppHarness

BORROWING_TABLES = ("borrowing_requests", "borrowing_items", "borrowing_extensions")


async def _seed_tenant(
    harness: AppHarness, label: str
) -> tuple[Company, Office, Office, Asset, BorrowingRequest]:
    """One company with two offices, one asset, and one borrowing request."""
    async with harness.maker() as session:
        async with session.begin():
            company = Company(
                name=f"PT {label}",
                email=f"{label.lower()}-{uuid.uuid4().hex[:8]}@example.com",
            )
            session.add(company)
            await session.flush()

            source = Office(company_id=company.id, name="Asal", code="SRC", is_primary=True)
            target = Office(company_id=company.id, name="Peminjam", code="TGT", is_primary=False)
            category = AssetCategory(company_id=company.id, name="Elektronik")
            session.add_all([source, target, category])
            await session.flush()

            asset_id = uuid.uuid4()
            asset = Asset(
                id=asset_id,
                company_id=company.id,
                home_office_id=source.id,
                current_office_id=source.id,
                category_id=category.id,
                asset_code=f"AST-{label}-1",
                qr_payload=f"assettrack://assets/{asset_id}",
                asset_name="Laptop",
                is_depreciable=False,
            )
            session.add(asset)
            await session.flush()

            request = BorrowingRequest(
                company_id=company.id,
                request_code=f"BRW-{label}-1",
                source_office_id=source.id,
                target_office_id=target.id,
                requested_start_date=date(2026, 12, 20),
                expected_return_date=date(2026, 12, 27),
                reason="Proyek",
            )
            session.add(request)
            await session.flush()
            session.add(
                BorrowingItem(
                    company_id=company.id,
                    borrowing_request_id=request.id,
                    asset_id=asset.id,
                    status=BorrowingItemStatus.PENDING,
                )
            )
            session.add(
                BorrowingExtension(
                    company_id=company.id,
                    borrowing_request_id=request.id,
                    previous_expected_return_date=date(2026, 12, 27),
                    requested_expected_return_date=date(2026, 12, 30),
                    reason="Perlu waktu",
                )
            )
            await session.flush()
            return company, source, target, asset, request


# --------------------------------------------------------------------------- #
# Integrity constraints
# --------------------------------------------------------------------------- #


async def test_database_rejects_invalid_borrowing_rows(app_harness: AppHarness) -> None:
    company, source, target, asset, request = await _seed_tenant(app_harness, "Integritas")

    def _request(**overrides) -> BorrowingRequest:
        values = {
            "company_id": company.id,
            "request_code": f"BRW-{uuid.uuid4().hex[:8]}",
            "source_office_id": source.id,
            "target_office_id": target.id,
            "requested_start_date": date(2026, 12, 20),
            "expected_return_date": date(2026, 12, 27),
            "reason": "Uji",
        }
        values.update(overrides)
        return BorrowingRequest(**values)

    invalid_requests = {
        "same source and target office": _request(target_office_id=source.id),
        "return date before start date": _request(expected_return_date=date(2026, 12, 19)),
        "duplicate request code": _request(request_code=request.request_code),
    }
    for bad in invalid_requests.values():
        with pytest.raises(IntegrityError):
            async with app_harness.maker() as session:
                async with session.begin():
                    session.add(bad)
                    await session.flush()

    # An asset appears at most once per request.
    with pytest.raises(IntegrityError):
        async with app_harness.maker() as session:
            async with session.begin():
                session.add(
                    BorrowingItem(
                        company_id=company.id,
                        borrowing_request_id=request.id,
                        asset_id=asset.id,
                    )
                )
                await session.flush()

    # An extension must move the return date later.
    with pytest.raises(IntegrityError):
        async with app_harness.maker() as session:
            async with session.begin():
                session.add(
                    BorrowingExtension(
                        company_id=company.id,
                        borrowing_request_id=request.id,
                        previous_expected_return_date=date(2026, 12, 27),
                        requested_expected_return_date=date(2026, 12, 27),
                        reason="Tidak maju",
                    )
                )
                await session.flush()

    # Foreign keys: a request cannot point at a non-existent office.
    with pytest.raises(IntegrityError):
        async with app_harness.maker() as session:
            async with session.begin():
                session.add(_request(target_office_id=uuid.uuid4()))
                await session.flush()


async def test_borrowing_indexes_support_incoming_and_outgoing_queries(
    app_harness: AppHarness,
) -> None:
    async with app_harness.maker() as session:
        rows = await session.execute(
            text(
                "SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'borrowing_requests'"
            )
        )
        definitions = {name: definition for name, definition in rows.all()}
    source = definitions["ix_borrowing_requests_company_source_status"]
    target = definitions["ix_borrowing_requests_company_target_status"]
    assert "(company_id, source_office_id, status)" in source
    assert "(company_id, target_office_id, status)" in target
    assert "UNIQUE" in definitions["uq_borrowing_requests_company_code"]


# --------------------------------------------------------------------------- #
# Runtime role (app_user) tenant isolation
# --------------------------------------------------------------------------- #


def _runtime_url(database: str | None) -> str:
    parsed = make_url(os.environ["TEST_DATABASE_URL"])
    if parsed.drivername.startswith("postgresql"):
        parsed = parsed.set(drivername="postgresql+asyncpg")
    return parsed.set(database=database).render_as_string(hide_password=False)


async def _grant_runtime_role(engine: AsyncEngine, role: str) -> None:
    assert re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", role)
    async with engine.begin() as conn:
        await conn.execute(text(f'GRANT USAGE ON SCHEMA public TO "{role}"'))
        for table in BORROWING_TABLES:
            await conn.execute(text(f'GRANT SELECT, INSERT, UPDATE, DELETE ON {table} TO "{role}"'))


async def _set_company(session: AsyncSession, company_id: uuid.UUID) -> None:
    await session.execute(
        text("SELECT set_config('app.current_company_id', :company_id, true)"),
        {"company_id": str(company_id)},
    )


@pytest.mark.skipif(
    not os.getenv("TEST_DATABASE_URL"),
    reason="TEST_DATABASE_URL not set; cannot connect as the RLS runtime role",
)
async def test_borrowing_tables_are_isolated_for_the_runtime_role(
    app_harness: AppHarness,
) -> None:
    company_a, _source_a, _target_a, _asset_a, request_a = await _seed_tenant(
        app_harness, "TenantA"
    )
    company_b, source_b, target_b, asset_b, request_b = await _seed_tenant(app_harness, "TenantB")

    owner_engine: AsyncEngine = app_harness.maker.kw["bind"]
    runtime_url = _runtime_url(owner_engine.url.database)
    role = make_url(runtime_url).username
    assert role
    await _grant_runtime_role(owner_engine, role)

    runtime_engine = create_async_engine(runtime_url)
    sessions = async_sessionmaker(
        bind=runtime_engine, class_=AsyncSession, expire_on_commit=False, autoflush=False
    )
    models = (BorrowingRequest, BorrowingItem, BorrowingExtension)
    try:
        # Tenant A sees only its own rows in every table.
        async with sessions() as session:
            async with session.begin():
                await _set_company(session, company_a.id)
                for model in models:
                    rows = (await session.scalars(select(model))).all()
                    assert rows, model
                    assert {row.company_id for row in rows} == {company_a.id}
                assert await session.get(BorrowingRequest, request_b.id) is None

        # Updates and deletes against the other tenant touch zero rows.
        async with sessions() as session:
            async with session.begin():
                await _set_company(session, company_a.id)
                blocked = await session.execute(
                    update(BorrowingRequest)
                    .where(BorrowingRequest.id == request_b.id)
                    .values(reason="hijacked")
                )
                assert blocked.rowcount == 0
                for table in BORROWING_TABLES:
                    deleted = await session.execute(
                        text(f"DELETE FROM {table} WHERE company_id = :other"),
                        {"other": company_b.id},
                    )
                    assert deleted.rowcount == 0

        # Tenant B's data is untouched.
        async with sessions() as session:
            async with session.begin():
                await _set_company(session, company_b.id)
                survivor = await session.get(BorrowingRequest, request_b.id)
                assert survivor is not None
                assert survivor.reason == "Proyek"

        # No tenant context means no rows at all.
        async with sessions() as session:
            async with session.begin():
                for model in models:
                    assert (await session.scalars(select(model))).all() == []

        # WITH CHECK blocks writing a row for another tenant in each table.
        with pytest.raises(DBAPIError, match="row-level security"):
            async with sessions() as session:
                async with session.begin():
                    await _set_company(session, company_a.id)
                    session.add(
                        BorrowingRequest(
                            company_id=company_b.id,
                            request_code="BRW-FORGED",
                            source_office_id=source_b.id,
                            target_office_id=target_b.id,
                            requested_start_date=date(2026, 12, 20),
                            expected_return_date=date(2026, 12, 27),
                            reason="Lintas tenant",
                        )
                    )
                    await session.flush()
        with pytest.raises(DBAPIError, match="row-level security"):
            async with sessions() as session:
                async with session.begin():
                    await _set_company(session, company_a.id)
                    session.add(
                        BorrowingItem(
                            company_id=company_b.id,
                            borrowing_request_id=request_b.id,
                            asset_id=asset_b.id,
                        )
                    )
                    await session.flush()
        with pytest.raises(DBAPIError, match="row-level security"):
            async with sessions() as session:
                async with session.begin():
                    await _set_company(session, company_a.id)
                    session.add(
                        BorrowingExtension(
                            company_id=company_b.id,
                            borrowing_request_id=request_b.id,
                            previous_expected_return_date=date(2026, 12, 27),
                            requested_expected_return_date=date(2026, 12, 31),
                            reason="Lintas tenant",
                        )
                    )
                    await session.flush()

        # The audited bypass context is the only cross-tenant view.
        async with sessions() as session:
            async with session.begin():
                await session.execute(text("SELECT set_config('app.bypass_rls', 'on', true)"))
                bypass = (await session.scalars(select(BorrowingRequest))).all()
                assert {row.id for row in bypass} >= {request_a.id, request_b.id}
    finally:
        await runtime_engine.dispose()
