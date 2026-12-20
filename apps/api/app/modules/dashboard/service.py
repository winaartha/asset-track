"""Office and Company Dashboard aggregation service (module 09, task 1.1)."""

from __future__ import annotations

from collections import Counter
from decimal import Decimal
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import OFFICE_SCOPED_ROLES, assert_office_access
from app.core.entitlements import EntitlementService
from app.core.errors import ForbiddenError, NotFoundError
from app.core.scoping import get_company_office
from app.db.models import (
    Asset,
    AssetActivityLog,
    AssetCondition,
    AssetOperationalStatus,
    BorrowingItem,
    BorrowingItemStatus,
    BorrowingRequest,
    BorrowingRequestStatus,
    Company,
    Office,
    User,
)
from app.modules.assets.schemas import AssetActivityLogResponse
from app.modules.dashboard.schemas import (
    CompanyDashboardResponse,
    CompanyOfficeAssetBreakdown,
    DashboardCountBucket,
    DashboardQuotaSummary,
    OfficeDashboardResponse,
)
from app.modules.depreciation.calculator import (
    DISCLAIMER,
    ZERO,
    DepreciationCalculatorService,
    to_money,
    today_utc,
)

STATUS_LABELS: tuple[tuple[AssetOperationalStatus, str], ...] = (
    (AssetOperationalStatus.AVAILABLE, "Tersedia"),
    (AssetOperationalStatus.BORROWED, "Dipinjam"),
    (AssetOperationalStatus.UNDER_MAINTENANCE, "Dalam Perawatan"),
    (AssetOperationalStatus.RETIRED, "Nonaktif / Retired"),
    (AssetOperationalStatus.LOST, "Hilang"),
)

CONDITION_LABELS: tuple[tuple[AssetCondition, str], ...] = (
    (AssetCondition.GOOD, "Baik"),
    (AssetCondition.DAMAGED, "Rusak"),
    (AssetCondition.UNDER_REPAIR, "Dalam Perbaikan"),
)

ACTIVE_BORROWING_STATUSES: tuple[BorrowingRequestStatus, ...] = (
    BorrowingRequestStatus.APPROVED,
    BorrowingRequestStatus.READY_FOR_HANDOVER,
    BorrowingRequestStatus.BORROWED,
    BorrowingRequestStatus.PARTIALLY_RETURNED,
    BorrowingRequestStatus.OVERDUE,
    BorrowingRequestStatus.RETURN_REQUESTED,
)


def _company_id(actor: User) -> UUID:
    if actor.company_id is None:
        raise ForbiddenError(
            "Endpoint ini memerlukan konteks perusahaan.",
            code="TENANT_CONTEXT_REQUIRED",
        )
    return actor.company_id


def _status_buckets(assets: list[Asset]) -> list[DashboardCountBucket]:
    counts = Counter(asset.operational_status for asset in assets)
    return [
        DashboardCountBucket(key=status.value, label=label, count=counts.get(status, 0))
        for status, label in STATUS_LABELS
    ]


def _condition_buckets(assets: list[Asset]) -> list[DashboardCountBucket]:
    counts = Counter(asset.condition for asset in assets)
    return [
        DashboardCountBucket(key=cond.value, label=label, count=counts.get(cond, 0))
        for cond, label in CONDITION_LABELS
    ]


async def _resolve_office(
    session: AsyncSession,
    *,
    actor: User,
    company_id: UUID,
    office_id: UUID | None,
) -> Office:
    if actor.role in OFFICE_SCOPED_ROLES:
        if office_id is not None:
            assert_office_access(office_id, actor)
        if actor.office_id is None:
            raise ForbiddenError(
                "Akun Anda belum terhubung ke kantor.",
                code="OFFICE_ACCESS_DENIED",
            )
        return await get_company_office(session, company_id=company_id, office_id=actor.office_id)

    if office_id is not None:
        return await get_company_office(session, company_id=company_id, office_id=office_id)

    office = await session.scalar(
        select(Office)
        .where(Office.company_id == company_id, Office.is_active.is_(True))
        .order_by(Office.is_primary.desc(), Office.created_at.asc())
        .limit(1)
    )
    if office is None:
        raise NotFoundError("Kantor tidak ditemukan.", code="OFFICE_NOT_FOUND")
    return office


async def get_office_dashboard(
    session: AsyncSession,
    *,
    actor: User,
    office_id: UUID | None = None,
) -> OfficeDashboardResponse:
    """Return real-time operational & book-value metrics for a single office."""
    company_id = _company_id(actor)
    office = await _resolve_office(session, actor=actor, company_id=company_id, office_id=office_id)

    owned_assets = list(
        (
            await session.scalars(
                select(Asset).where(
                    Asset.company_id == company_id,
                    Asset.home_office_id == office.id,
                    Asset.archived_at.is_(None),
                )
            )
        ).all()
    )

    active_borrowed_out = sum(
        1
        for asset in owned_assets
        if asset.operational_status == AssetOperationalStatus.BORROWED
        and asset.current_office_id != office.id
    )
    active_borrowed_in = int(
        await session.scalar(
            select(func.count())
            .select_from(Asset)
            .where(
                Asset.company_id == company_id,
                Asset.current_office_id == office.id,
                Asset.home_office_id != office.id,
                Asset.operational_status == AssetOperationalStatus.BORROWED,
                Asset.archived_at.is_(None),
            )
        )
        or 0
    )

    pending_incoming = int(
        await session.scalar(
            select(func.count())
            .select_from(BorrowingRequest)
            .where(
                BorrowingRequest.company_id == company_id,
                BorrowingRequest.source_office_id == office.id,
                BorrowingRequest.status == BorrowingRequestStatus.PENDING_APPROVAL,
            )
        )
        or 0
    )
    pending_outgoing = int(
        await session.scalar(
            select(func.count())
            .select_from(BorrowingRequest)
            .where(
                BorrowingRequest.company_id == company_id,
                BorrowingRequest.target_office_id == office.id,
                BorrowingRequest.status == BorrowingRequestStatus.PENDING_APPROVAL,
            )
        )
        or 0
    )
    pending_return_requests = int(
        await session.scalar(
            select(func.count(func.distinct(BorrowingRequest.id)))
            .select_from(BorrowingRequest)
            .join(BorrowingItem, BorrowingItem.borrowing_request_id == BorrowingRequest.id)
            .where(
                BorrowingRequest.company_id == company_id,
                BorrowingRequest.source_office_id == office.id,
                BorrowingItem.status == BorrowingItemStatus.RETURN_REQUESTED,
            )
        )
        or 0
    )
    overdue_borrowings = int(
        await session.scalar(
            select(func.count())
            .select_from(BorrowingRequest)
            .where(
                BorrowingRequest.company_id == company_id,
                or_(
                    BorrowingRequest.source_office_id == office.id,
                    BorrowingRequest.target_office_id == office.id,
                ),
                BorrowingRequest.status == BorrowingRequestStatus.OVERDUE,
            )
        )
        or 0
    )

    calc = DepreciationCalculatorService()
    as_of = today_utc()
    total_book_value = to_money(
        sum(
            (
                calc.calculate_for_asset(asset, as_of_date=as_of).current_book_value
                for asset in owned_assets
            ),
            ZERO,
        )
    )

    activity_rows = (
        await session.execute(
            select(AssetActivityLog, User.name)
            .join(Asset, Asset.id == AssetActivityLog.asset_id)
            .outerjoin(User, User.id == AssetActivityLog.actor_user_id)
            .where(
                AssetActivityLog.company_id == company_id,
                or_(
                    Asset.home_office_id == office.id,
                    Asset.current_office_id == office.id,
                ),
            )
            .order_by(AssetActivityLog.created_at.desc(), AssetActivityLog.id.desc())
            .limit(10)
        )
    ).all()

    recent_activities = [
        AssetActivityLogResponse(
            id=log.id,
            asset_id=log.asset_id,
            actor_user_id=log.actor_user_id,
            actor_name=actor_name,
            action=log.action,
            description=log.description,
            old_values=log.old_values,
            new_values=log.new_values,
            created_at=log.created_at,
        )
        for log, actor_name in activity_rows
    ]

    return OfficeDashboardResponse(
        office_id=office.id,
        office_name=office.name,
        office_code=office.code,
        total_assets=len(owned_assets),
        status_counts=_status_buckets(owned_assets),
        condition_counts=_condition_buckets(owned_assets),
        pending_incoming_borrowings=pending_incoming,
        pending_outgoing_borrowings=pending_outgoing,
        pending_return_requests=pending_return_requests,
        overdue_borrowings=overdue_borrowings,
        active_borrowed_in=active_borrowed_in,
        active_borrowed_out=active_borrowed_out,
        total_book_value=total_book_value,
        recent_activities=recent_activities,
    )


async def get_company_dashboard(
    session: AsyncSession,
    *,
    actor: User,
) -> CompanyDashboardResponse:
    """Return company-wide executive dashboard across all offices."""
    company_id = _company_id(actor)
    company = await session.get(Company, company_id)
    if company is None:
        raise NotFoundError("Perusahaan tidak ditemukan.", code="COMPANY_NOT_FOUND")

    offices = list(
        (
            await session.scalars(
                select(Office)
                .where(Office.company_id == company_id, Office.is_active.is_(True))
                .order_by(Office.is_primary.desc(), Office.name.asc())
            )
        ).all()
    )
    assets = list(
        (
            await session.scalars(
                select(Asset).where(
                    Asset.company_id == company_id,
                    Asset.archived_at.is_(None),
                )
            )
        ).all()
    )

    calc = DepreciationCalculatorService()
    as_of = today_utc()

    total_acquisition = ZERO
    total_accumulated = ZERO
    total_book = ZERO

    office_asset_counts: Counter[UUID] = Counter()
    office_borrowed_out: Counter[UUID] = Counter()
    office_borrowed_in: Counter[UUID] = Counter()
    office_book_values: dict[UUID, Decimal] = {}

    for asset in assets:
        dep = calc.calculate_for_asset(asset, as_of_date=as_of)
        total_acquisition += dep.acquisition_cost
        total_accumulated += dep.accumulated_depreciation
        total_book += dep.current_book_value

        office_asset_counts[asset.home_office_id] += 1
        office_book_values[asset.home_office_id] = (
            office_book_values.get(asset.home_office_id, ZERO) + dep.current_book_value
        )
        if asset.operational_status == AssetOperationalStatus.BORROWED:
            if asset.current_office_id != asset.home_office_id:
                office_borrowed_out[asset.home_office_id] += 1
                office_borrowed_in[asset.current_office_id] += 1

    pending_approvals = int(
        await session.scalar(
            select(func.count())
            .select_from(BorrowingRequest)
            .where(
                BorrowingRequest.company_id == company_id,
                BorrowingRequest.status == BorrowingRequestStatus.PENDING_APPROVAL,
            )
        )
        or 0
    )
    overdue_borrowings = int(
        await session.scalar(
            select(func.count())
            .select_from(BorrowingRequest)
            .where(
                BorrowingRequest.company_id == company_id,
                BorrowingRequest.status == BorrowingRequestStatus.OVERDUE,
            )
        )
        or 0
    )
    active_borrowings = int(
        await session.scalar(
            select(func.count())
            .select_from(BorrowingRequest)
            .where(
                BorrowingRequest.company_id == company_id,
                BorrowingRequest.status.in_(ACTIVE_BORROWING_STATUSES),
            )
        )
        or 0
    )

    snapshot = await EntitlementService(session).snapshot(company_id)
    quota = DashboardQuotaSummary(
        plan_code=snapshot.plan.code,
        plan_name=snapshot.plan.name,
        soft_locked=snapshot.soft_locked,
        offices_used=snapshot.used("offices"),
        offices_limit=snapshot.limit("offices"),
        offices_unlimited=snapshot.plan.max_offices_unlimited,
        assets_used=snapshot.used("assets"),
        assets_limit=snapshot.limit("assets"),
        assets_unlimited=snapshot.plan.max_assets_unlimited,
        users_used=snapshot.used("users"),
        users_limit=snapshot.limit("users"),
        users_unlimited=snapshot.plan.max_users_unlimited,
    )

    breakdowns = [
        CompanyOfficeAssetBreakdown(
            office_id=office.id,
            office_name=office.name,
            office_code=office.code,
            asset_count=office_asset_counts.get(office.id, 0),
            borrowed_out_count=office_borrowed_out.get(office.id, 0),
            borrowed_in_count=office_borrowed_in.get(office.id, 0),
            total_book_value=to_money(office_book_values.get(office.id, ZERO)),
        )
        for office in offices
    ]

    return CompanyDashboardResponse(
        company_id=company.id,
        company_name=company.name,
        total_offices=len(offices),
        total_assets=len(assets),
        status_counts=_status_buckets(assets),
        condition_counts=_condition_buckets(assets),
        pending_approvals=pending_approvals,
        overdue_borrowings=overdue_borrowings,
        active_borrowings=active_borrowings,
        total_acquisition_cost=to_money(total_acquisition),
        total_accumulated_depreciation=to_money(total_accumulated),
        total_book_value=to_money(total_book),
        disclaimer=DISCLAIMER,
        offices=breakdowns,
        quota=quota,
    )


__all__ = ["get_company_dashboard", "get_office_dashboard"]
