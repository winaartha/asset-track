"""Company/office depreciation summary (module 07, task 1.2).

Scope rules (same as the asset registry):

- ``company_owner``/``company_admin`` see every office of their company and
  may narrow the result with ``office_id``;
- ``office_admin``/``inventory_manager`` only see their own office; asking for
  another office is rejected with ``403 OFFICE_ACCESS_DENIED``.

Valuation follows ownership: an asset is counted under its ``home_office_id``
(the office that owns it), not ``current_office_id``, so an asset lent to
another office stays on the books of its owner. Archived assets are excluded.

Performance: all in-scope assets are read in **one** query that selects only
the columns the calculator needs (no ORM entities, no N+1). Totals and the
per-office breakdown cover every in-scope asset, while the per-asset rows are
paginated (``limit``/``offset``, max 100) as required for list payloads.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import OFFICE_SCOPED_ROLES, assert_office_access
from app.core.errors import ForbiddenError
from app.core.scoping import get_company_office
from app.db.models import Asset, Office, User
from app.modules.depreciation.calculator import (
    DISCLAIMER,
    ZERO,
    DepreciationCalculatorService,
    DepreciationInput,
    DepreciationResult,
)
from app.modules.depreciation.schemas import (
    AssetDepreciationItem,
    DepreciationSummaryResponse,
    OfficeDepreciationSummary,
)


@dataclass(slots=True)
class _Totals:
    """Running sums for the company total or one office."""

    asset_count: int = 0
    depreciable_count: int = 0
    acquisition_cost: Decimal = field(default_factory=lambda: ZERO)
    accumulated_depreciation: Decimal = field(default_factory=lambda: ZERO)
    book_value: Decimal = field(default_factory=lambda: ZERO)

    def add(self, result: DepreciationResult) -> None:
        self.asset_count += 1
        self.depreciable_count += int(result.is_depreciable)
        self.acquisition_cost += result.acquisition_cost
        self.accumulated_depreciation += result.accumulated_depreciation
        self.book_value += result.current_book_value


@dataclass(slots=True)
class _OfficeBucket:
    """Totals of one owning (home) office."""

    name: str
    code: str
    totals: _Totals = field(default_factory=_Totals)


async def _resolve_office_scope(
    session: AsyncSession,
    *,
    actor: User,
    company_id: UUID,
    office_id: UUID | None,
) -> UUID | None:
    """Return the office to filter on, or ``None`` for the whole company."""
    if office_id is not None:
        await get_company_office(session, company_id=company_id, office_id=office_id)
        assert_office_access(office_id, actor)
        return office_id

    if actor.role in OFFICE_SCOPED_ROLES:
        if actor.office_id is None:
            raise ForbiddenError(
                "Akun Anda tidak terikat pada kantor mana pun.",
                code="OFFICE_ACCESS_DENIED",
            )
        return actor.office_id
    return None


async def get_depreciation_summary(
    session: AsyncSession,
    *,
    actor: User,
    as_of_date: date,
    office_id: UUID | None,
    limit: int,
    offset: int,
) -> DepreciationSummaryResponse:
    """Aggregate acquisition cost, accumulated depreciation, and book value."""
    company_id = actor.company_id
    if company_id is None:
        raise ForbiddenError(
            "Endpoint ini memerlukan konteks perusahaan.",
            code="TENANT_CONTEXT_REQUIRED",
        )

    scope_office_id = await _resolve_office_scope(
        session, actor=actor, company_id=company_id, office_id=office_id
    )

    query = (
        select(
            Asset.id,
            Asset.asset_code,
            Asset.asset_name,
            Asset.home_office_id,
            Asset.operational_status,
            Asset.is_depreciable,
            Asset.purchase_date,
            Asset.purchase_price,
            Asset.residual_value,
            Asset.useful_life_months,
            Asset.depreciation_start_date,
            Asset.depreciation_stopped_at,
            Office.name.label("office_name"),
            Office.code.label("office_code"),
        )
        .join(Office, Office.id == Asset.home_office_id)
        .where(Asset.company_id == company_id, Asset.archived_at.is_(None))
        .order_by(Office.name, Office.code, Asset.asset_code, Asset.id)
    )
    if scope_office_id is not None:
        query = query.where(Asset.home_office_id == scope_office_id)

    rows = (await session.execute(query)).all()

    calculator = DepreciationCalculatorService()
    company = _Totals()
    # Insertion order follows the query order (office name, code).
    offices: dict[UUID, _OfficeBucket] = {}
    page_end = offset + limit
    page: list[AssetDepreciationItem] = []

    for index, row in enumerate(rows):
        result = calculator.calculate(
            DepreciationInput(
                is_depreciable=row.is_depreciable,
                purchase_price=row.purchase_price,
                residual_value=row.residual_value,
                useful_life_months=row.useful_life_months,
                depreciation_start_date=row.depreciation_start_date or row.purchase_date,
                depreciation_stopped_at=row.depreciation_stopped_at,
            ),
            as_of_date=as_of_date,
        )
        company.add(result)
        bucket = offices.get(row.home_office_id)
        if bucket is None:
            bucket = offices[row.home_office_id] = _OfficeBucket(
                name=row.office_name, code=row.office_code
            )
        bucket.totals.add(result)

        # Only the requested page is materialised as response objects.
        if offset <= index < page_end:
            page.append(
                AssetDepreciationItem(
                    asset_id=row.id,
                    asset_code=row.asset_code,
                    asset_name=row.asset_name,
                    home_office_id=row.home_office_id,
                    home_office_name=row.office_name,
                    operational_status=row.operational_status,
                    is_depreciable=result.is_depreciable,
                    purchase_price=row.purchase_price,
                    residual_value=result.residual_value,
                    useful_life_months=row.useful_life_months,
                    accumulated_depreciation=result.accumulated_depreciation,
                    current_book_value=result.current_book_value,
                )
            )

    return DepreciationSummaryResponse(
        as_of_date=as_of_date,
        total_assets=company.asset_count,
        depreciable_assets=company.depreciable_count,
        total_acquisition_cost=company.acquisition_cost,
        total_accumulated_depreciation=company.accumulated_depreciation,
        total_book_value=company.book_value,
        disclaimer=DISCLAIMER,
        by_office=[
            OfficeDepreciationSummary(
                office_id=home_office_id,
                office_name=bucket.name,
                office_code=bucket.code,
                asset_count=bucket.totals.asset_count,
                total_acquisition_cost=bucket.totals.acquisition_cost,
                total_accumulated_depreciation=bucket.totals.accumulated_depreciation,
                total_book_value=bucket.totals.book_value,
            )
            for home_office_id, bucket in offices.items()
        ],
        assets=page,
    )


__all__ = ["get_depreciation_summary"]
