"""Unified report query service for JSON preview, CSV, and PDF exports (module 09).

Phase 1 (task 1.2-P1) implements the 7 non-borrowing reports:
- ``all_assets`` (Basic — Free OK)
- ``assets_by_office`` (Basic — Free OK)
- ``asset_conditions`` (Basic — Free OK)
- ``activity_logs`` (Basic — Free OK)
- ``lost_or_damaged`` (Paid Tier — ``full_reports``)
- ``depreciation`` (Paid Tier — ``full_reports``)
- ``book_value`` (Paid Tier — ``full_reports``)
"""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import OFFICE_SCOPED_ROLES, assert_office_access
from app.core.entitlements import EntitlementService
from app.core.errors import ForbiddenError
from app.db.models import (
    Asset,
    AssetActivityLog,
    AssetCategory,
    AssetCondition,
    AssetOperationalStatus,
    BorrowingItem,
    BorrowingRequest,
    BorrowingRequestStatus,
    BorrowingReturnCondition,
    Company,
    Office,
    User,
)
from app.modules.depreciation.calculator import (
    DISCLAIMER,
    ZERO,
    DepreciationCalculatorService,
    to_money,
    today_utc,
)
from app.modules.reports.schemas import (
    ReportColumn,
    ReportPreviewResponse,
    ReportSummaryMetric,
    ReportType,
)

#: Basic in-app reports accessible on Free Tier (PRD §22C).
BASIC_REPORT_TYPES: frozenset[ReportType] = frozenset(
    {
        ReportType.ALL_ASSETS,
        ReportType.ASSETS_BY_OFFICE,
        ReportType.ASSET_CONDITIONS,
        ReportType.ACTIVITY_LOGS,
    }
)

REPORT_TITLES: dict[ReportType, str] = {
    ReportType.ALL_ASSETS: "Laporan Seluruh Aset",
    ReportType.ASSETS_BY_OFFICE: "Laporan Aset per Kantor",
    ReportType.ASSET_CONDITIONS: "Laporan Kondisi Aset",
    ReportType.BORROWING_HISTORY: "Laporan Riwayat Peminjaman",
    ReportType.RETURN_HISTORY: "Laporan Pengembalian Aset",
    ReportType.PHYSICAL_MOVEMENTS: "Laporan Perpindahan Lokasi Fisik",
    ReportType.LOST_OR_DAMAGED: "Laporan Aset Hilang atau Rusak",
    ReportType.ACTIVITY_LOGS: "Laporan Riwayat Aktivitas Aset",
    ReportType.DEPRECIATION: "Laporan Penyusutan Aset",
    ReportType.BOOK_VALUE: "Laporan Nilai Buku Aset",
}


@dataclass(frozen=True, slots=True)
class ReportFilterParams:
    office_id: UUID | None = None
    category_id: UUID | None = None
    condition: AssetCondition | None = None
    operational_status: AssetOperationalStatus | None = None
    borrowing_status: BorrowingRequestStatus | None = None
    return_condition: BorrowingReturnCondition | None = None
    date_from: date | None = None
    date_to: date | None = None
    as_of_date: date | None = None


@dataclass(frozen=True, slots=True)
class ReportData:
    """Structured report payload consumed by JSON preview, CSV, and PDF presenters."""

    report_type: ReportType
    title: str
    company_name: str
    generated_at: datetime
    columns: list[ReportColumn]
    rows: list[dict[str, Any]]
    summary: list[ReportSummaryMetric]
    filter_summary: str
    disclaimer: str | None = None

    def to_preview(self, *, limit: int, offset: int) -> ReportPreviewResponse:
        total = len(self.rows)
        return ReportPreviewResponse(
            report_type=self.report_type,
            title=self.title,
            generated_at=self.generated_at,
            columns=self.columns,
            rows=self.rows[offset : offset + limit],
            summary=self.summary,
            disclaimer=self.disclaimer,
            total=total,
            limit=limit,
            offset=offset,
        )


def _company_id(actor: User) -> UUID:
    if actor.company_id is None:
        raise ForbiddenError(
            "Endpoint ini memerlukan konteks perusahaan.",
            code="TENANT_CONTEXT_REQUIRED",
        )
    return actor.company_id


def _fmt_money(value: Decimal) -> str:
    return f"Rp {to_money(value):,.2f}"


def _resolve_scoped_office(actor: User, requested_office_id: UUID | None) -> UUID | None:
    if actor.role in OFFICE_SCOPED_ROLES:
        if requested_office_id is not None:
            assert_office_access(requested_office_id, actor)
        if actor.office_id is None:
            raise ForbiddenError(
                "Akun Anda belum terhubung ke kantor.",
                code="OFFICE_ACCESS_DENIED",
            )
        return actor.office_id
    return requested_office_id


def _describe_filters(
    filters: ReportFilterParams,
    *,
    effective_office_id: UUID | None,
    office_names: dict[UUID, str],
    category_names: dict[UUID, str],
) -> str:
    parts: list[str] = []
    if effective_office_id is not None:
        parts.append(f"Kantor: {office_names.get(effective_office_id, str(effective_office_id))}")
    if filters.category_id is not None:
        parts.append(
            f"Kategori: {category_names.get(filters.category_id, str(filters.category_id))}"
        )
    if filters.condition is not None:
        parts.append(f"Kondisi: {filters.condition.value}")
    if filters.operational_status is not None:
        parts.append(f"Status: {filters.operational_status.value}")
    if filters.borrowing_status is not None:
        parts.append(f"Status Pinjam: {filters.borrowing_status.value}")
    if filters.return_condition is not None:
        parts.append(f"Kondisi Kembali: {filters.return_condition.value}")
    if filters.date_from is not None:
        parts.append(f"Dari: {filters.date_from.isoformat()}")
    if filters.date_to is not None:
        parts.append(f"Sampai: {filters.date_to.isoformat()}")
    if filters.as_of_date is not None:
        parts.append(f"Per Tanggal: {filters.as_of_date.isoformat()}")
    return " · ".join(parts) if parts else "Semua data dalam cakupan"


class ReportQueryService:
    """Executes RBAC- and entitlement-scoped report queries."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def _office_map(self, company_id: UUID) -> dict[UUID, str]:
        rows = (
            await self._session.execute(
                select(Office.id, Office.name).where(Office.company_id == company_id)
            )
        ).all()
        return {oid: name for oid, name in rows}

    async def _category_map(self, company_id: UUID) -> dict[UUID, str]:
        rows = (
            await self._session.execute(
                select(AssetCategory.id, AssetCategory.name).where(
                    AssetCategory.company_id == company_id
                )
            )
        ).all()
        return {cid: name for cid, name in rows}

    async def _load_assets(
        self,
        *,
        company_id: UUID,
        effective_office_id: UUID | None,
        filters: ReportFilterParams,
    ) -> list[Asset]:
        conditions = [
            Asset.company_id == company_id,
            Asset.archived_at.is_(None),
        ]
        if effective_office_id is not None:
            conditions.append(
                or_(
                    Asset.home_office_id == effective_office_id,
                    Asset.current_office_id == effective_office_id,
                )
            )
        if filters.category_id is not None:
            conditions.append(Asset.category_id == filters.category_id)
        if filters.condition is not None:
            conditions.append(Asset.condition == filters.condition)
        if filters.operational_status is not None:
            conditions.append(Asset.operational_status == filters.operational_status)
        if filters.date_from is not None:
            conditions.append(Asset.purchase_date >= filters.date_from)
        if filters.date_to is not None:
            conditions.append(Asset.purchase_date <= filters.date_to)

        return list(
            (
                await self._session.scalars(
                    select(Asset).where(*conditions).order_by(Asset.asset_code.asc())
                )
            ).all()
        )

    async def generate(
        self,
        *,
        actor: User,
        report_type: ReportType,
        filters: ReportFilterParams,
    ) -> ReportData:
        """Build the structured :class:`ReportData` for ``report_type``."""
        company_id = _company_id(actor)
        effective_office_id = _resolve_scoped_office(actor, filters.office_id)

        if report_type not in BASIC_REPORT_TYPES:
            await EntitlementService(self._session).ensure_feature(company_id, "full_reports")

        company = await self._session.get(Company, company_id)
        company_name = company.name if company is not None else ""
        office_names = await self._office_map(company_id)
        category_names = await self._category_map(company_id)
        filter_summary = _describe_filters(
            filters,
            effective_office_id=effective_office_id,
            office_names=office_names,
            category_names=category_names,
        )
        now = datetime.now(UTC)

        if report_type == ReportType.ALL_ASSETS:
            return await self._all_assets(
                company_id=company_id,
                company_name=company_name,
                effective_office_id=effective_office_id,
                filters=filters,
                office_names=office_names,
                category_names=category_names,
                filter_summary=filter_summary,
                now=now,
            )
        if report_type == ReportType.ASSETS_BY_OFFICE:
            return await self._assets_by_office(
                company_id=company_id,
                company_name=company_name,
                effective_office_id=effective_office_id,
                filters=filters,
                office_names=office_names,
                category_names=category_names,
                filter_summary=filter_summary,
                now=now,
            )
        if report_type == ReportType.ASSET_CONDITIONS:
            return await self._asset_conditions(
                company_id=company_id,
                company_name=company_name,
                effective_office_id=effective_office_id,
                filters=filters,
                office_names=office_names,
                filter_summary=filter_summary,
                now=now,
            )
        if report_type == ReportType.LOST_OR_DAMAGED:
            return await self._lost_or_damaged(
                company_id=company_id,
                company_name=company_name,
                effective_office_id=effective_office_id,
                filters=filters,
                office_names=office_names,
                category_names=category_names,
                filter_summary=filter_summary,
                now=now,
            )
        if report_type == ReportType.ACTIVITY_LOGS:
            return await self._activity_logs(
                company_id=company_id,
                company_name=company_name,
                effective_office_id=effective_office_id,
                filters=filters,
                filter_summary=filter_summary,
                now=now,
            )
        if report_type == ReportType.DEPRECIATION:
            return await self._depreciation(
                company_id=company_id,
                company_name=company_name,
                effective_office_id=effective_office_id,
                filters=filters,
                office_names=office_names,
                category_names=category_names,
                filter_summary=filter_summary,
                now=now,
            )
        if report_type == ReportType.BOOK_VALUE:
            return await self._book_value(
                company_id=company_id,
                company_name=company_name,
                effective_office_id=effective_office_id,
                filters=filters,
                office_names=office_names,
                category_names=category_names,
                filter_summary=filter_summary,
                now=now,
            )

        if report_type == ReportType.BORROWING_HISTORY:
            return await self._borrowing_history(
                company_id=company_id,
                company_name=company_name,
                effective_office_id=effective_office_id,
                filters=filters,
                office_names=office_names,
                filter_summary=filter_summary,
                now=now,
            )
        if report_type == ReportType.RETURN_HISTORY:
            return await self._return_history(
                company_id=company_id,
                company_name=company_name,
                effective_office_id=effective_office_id,
                filters=filters,
                office_names=office_names,
                filter_summary=filter_summary,
                now=now,
            )
        return await self._physical_movements(
            company_id=company_id,
            company_name=company_name,
            effective_office_id=effective_office_id,
            filters=filters,
            office_names=office_names,
            filter_summary=filter_summary,
            now=now,
        )

    async def _all_assets(
        self,
        *,
        company_id: UUID,
        company_name: str,
        effective_office_id: UUID | None,
        filters: ReportFilterParams,
        office_names: dict[UUID, str],
        category_names: dict[UUID, str],
        filter_summary: str,
        now: datetime,
    ) -> ReportData:
        assets = await self._load_assets(
            company_id=company_id, effective_office_id=effective_office_id, filters=filters
        )
        columns = [
            ReportColumn(key="asset_code", label="Kode Aset"),
            ReportColumn(key="asset_name", label="Nama Aset"),
            ReportColumn(key="category", label="Kategori"),
            ReportColumn(key="home_office", label="Kantor Pemilik"),
            ReportColumn(key="current_office", label="Lokasi Fisik"),
            ReportColumn(key="condition", label="Kondisi"),
            ReportColumn(key="operational_status", label="Status"),
        ]
        rows = [
            {
                "asset_code": a.asset_code,
                "asset_name": a.asset_name,
                "category": category_names.get(a.category_id, ""),
                "home_office": office_names.get(a.home_office_id, ""),
                "current_office": office_names.get(a.current_office_id, ""),
                "condition": a.condition.value,
                "operational_status": a.operational_status.value,
            }
            for a in assets
        ]
        available = sum(
            1 for a in assets if a.operational_status == AssetOperationalStatus.AVAILABLE
        )
        summary = [
            ReportSummaryMetric(label="Total Aset", value=str(len(assets))),
            ReportSummaryMetric(label="Tersedia", value=str(available)),
        ]
        return ReportData(
            report_type=ReportType.ALL_ASSETS,
            title=REPORT_TITLES[ReportType.ALL_ASSETS],
            company_name=company_name,
            generated_at=now,
            columns=columns,
            rows=rows,
            summary=summary,
            filter_summary=filter_summary,
        )

    async def _assets_by_office(
        self,
        *,
        company_id: UUID,
        company_name: str,
        effective_office_id: UUID | None,
        filters: ReportFilterParams,
        office_names: dict[UUID, str],
        category_names: dict[UUID, str],
        filter_summary: str,
        now: datetime,
    ) -> ReportData:
        assets = await self._load_assets(
            company_id=company_id, effective_office_id=effective_office_id, filters=filters
        )
        grouped: dict[UUID, list[Asset]] = {}
        for asset in assets:
            grouped.setdefault(asset.home_office_id, []).append(asset)

        columns = [
            ReportColumn(key="office_name", label="Kantor"),
            ReportColumn(key="total_assets", label="Total Aset", align="right"),
            ReportColumn(key="available", label="Tersedia", align="right"),
            ReportColumn(key="borrowed", label="Dipinjam", align="right"),
            ReportColumn(key="under_maintenance", label="Perawatan", align="right"),
            ReportColumn(key="lost_or_retired", label="Hilang/Nonaktif", align="right"),
        ]
        rows = []
        for oid, bucket in sorted(grouped.items(), key=lambda kv: office_names.get(kv[0], "")):
            counts = Counter(a.operational_status for a in bucket)
            rows.append(
                {
                    "office_name": office_names.get(oid, str(oid)),
                    "total_assets": len(bucket),
                    "available": counts.get(AssetOperationalStatus.AVAILABLE, 0),
                    "borrowed": counts.get(AssetOperationalStatus.BORROWED, 0),
                    "under_maintenance": counts.get(AssetOperationalStatus.UNDER_MAINTENANCE, 0),
                    "lost_or_retired": (
                        counts.get(AssetOperationalStatus.LOST, 0)
                        + counts.get(AssetOperationalStatus.RETIRED, 0)
                    ),
                }
            )
        summary = [
            ReportSummaryMetric(label="Jumlah Kantor", value=str(len(rows))),
            ReportSummaryMetric(label="Total Aset", value=str(len(assets))),
        ]
        return ReportData(
            report_type=ReportType.ASSETS_BY_OFFICE,
            title=REPORT_TITLES[ReportType.ASSETS_BY_OFFICE],
            company_name=company_name,
            generated_at=now,
            columns=columns,
            rows=rows,
            summary=summary,
            filter_summary=filter_summary,
        )

    async def _asset_conditions(
        self,
        *,
        company_id: UUID,
        company_name: str,
        effective_office_id: UUID | None,
        filters: ReportFilterParams,
        office_names: dict[UUID, str],
        filter_summary: str,
        now: datetime,
    ) -> ReportData:
        assets = await self._load_assets(
            company_id=company_id, effective_office_id=effective_office_id, filters=filters
        )
        columns = [
            ReportColumn(key="asset_code", label="Kode Aset"),
            ReportColumn(key="asset_name", label="Nama Aset"),
            ReportColumn(key="home_office", label="Kantor Pemilik"),
            ReportColumn(key="condition", label="Kondisi"),
            ReportColumn(key="operational_status", label="Status Operasional"),
        ]
        rows = [
            {
                "asset_code": a.asset_code,
                "asset_name": a.asset_name,
                "home_office": office_names.get(a.home_office_id, ""),
                "condition": a.condition.value,
                "operational_status": a.operational_status.value,
            }
            for a in assets
        ]
        counts = Counter(a.condition for a in assets)
        summary = [
            ReportSummaryMetric(label="Baik", value=str(counts.get(AssetCondition.GOOD, 0))),
            ReportSummaryMetric(label="Rusak", value=str(counts.get(AssetCondition.DAMAGED, 0))),
            ReportSummaryMetric(
                label="Perbaikan", value=str(counts.get(AssetCondition.UNDER_REPAIR, 0))
            ),
        ]
        return ReportData(
            report_type=ReportType.ASSET_CONDITIONS,
            title=REPORT_TITLES[ReportType.ASSET_CONDITIONS],
            company_name=company_name,
            generated_at=now,
            columns=columns,
            rows=rows,
            summary=summary,
            filter_summary=filter_summary,
        )

    async def _lost_or_damaged(
        self,
        *,
        company_id: UUID,
        company_name: str,
        effective_office_id: UUID | None,
        filters: ReportFilterParams,
        office_names: dict[UUID, str],
        category_names: dict[UUID, str],
        filter_summary: str,
        now: datetime,
    ) -> ReportData:
        assets = await self._load_assets(
            company_id=company_id, effective_office_id=effective_office_id, filters=filters
        )
        affected = [
            a
            for a in assets
            if a.condition in {AssetCondition.DAMAGED, AssetCondition.UNDER_REPAIR}
            or a.operational_status == AssetOperationalStatus.LOST
        ]
        affected_ids = [a.id for a in affected]
        incident_by_asset: dict[UUID, str] = {}
        if affected_ids:
            inc_rows = (
                await self._session.execute(
                    select(BorrowingItem.asset_id, BorrowingRequest.request_code)
                    .join(
                        BorrowingRequest,
                        BorrowingRequest.id == BorrowingItem.borrowing_request_id,
                    )
                    .where(
                        BorrowingItem.company_id == company_id,
                        BorrowingItem.asset_id.in_(affected_ids),
                        BorrowingItem.return_condition.in_(
                            (BorrowingReturnCondition.DAMAGED, BorrowingReturnCondition.LOST)
                        ),
                    )
                    .order_by(BorrowingItem.returned_at.desc())
                )
            ).all()
            for asset_id, req_code in inc_rows:
                incident_by_asset.setdefault(asset_id, f"Insiden Peminjaman ({req_code})")

        columns = [
            ReportColumn(key="asset_code", label="Kode Aset"),
            ReportColumn(key="asset_name", label="Nama Aset"),
            ReportColumn(key="category", label="Kategori"),
            ReportColumn(key="home_office", label="Kantor Pemilik"),
            ReportColumn(key="condition", label="Kondisi"),
            ReportColumn(key="operational_status", label="Status"),
            ReportColumn(key="source", label="Sumber Insiden"),
        ]
        rows = [
            {
                "asset_code": a.asset_code,
                "asset_name": a.asset_name,
                "category": category_names.get(a.category_id, ""),
                "home_office": office_names.get(a.home_office_id, ""),
                "condition": a.condition.value,
                "operational_status": a.operational_status.value,
                "source": incident_by_asset.get(a.id, "Inventaris Aset"),
            }
            for a in affected
        ]
        lost_count = sum(1 for a in affected if a.operational_status == AssetOperationalStatus.LOST)
        damaged_count = sum(1 for a in affected if a.condition == AssetCondition.DAMAGED)
        summary = [
            ReportSummaryMetric(label="Total Bermasalah", value=str(len(rows))),
            ReportSummaryMetric(label="Hilang", value=str(lost_count)),
            ReportSummaryMetric(label="Rusak", value=str(damaged_count)),
        ]
        return ReportData(
            report_type=ReportType.LOST_OR_DAMAGED,
            title=REPORT_TITLES[ReportType.LOST_OR_DAMAGED],
            company_name=company_name,
            generated_at=now,
            columns=columns,
            rows=rows,
            summary=summary,
            filter_summary=filter_summary,
        )

    async def _activity_logs(
        self,
        *,
        company_id: UUID,
        company_name: str,
        effective_office_id: UUID | None,
        filters: ReportFilterParams,
        filter_summary: str,
        now: datetime,
    ) -> ReportData:
        conditions = [AssetActivityLog.company_id == company_id]
        if effective_office_id is not None:
            conditions.append(
                or_(
                    Asset.home_office_id == effective_office_id,
                    Asset.current_office_id == effective_office_id,
                )
            )
        if filters.category_id is not None:
            conditions.append(Asset.category_id == filters.category_id)
        if filters.date_from is not None:
            conditions.append(
                AssetActivityLog.created_at
                >= datetime(
                    filters.date_from.year,
                    filters.date_from.month,
                    filters.date_from.day,
                    tzinfo=UTC,
                )
            )
        if filters.date_to is not None:
            conditions.append(
                AssetActivityLog.created_at
                <= datetime(
                    filters.date_to.year,
                    filters.date_to.month,
                    filters.date_to.day,
                    23,
                    59,
                    59,
                    tzinfo=UTC,
                )
            )

        log_rows = (
            await self._session.execute(
                select(AssetActivityLog, Asset.asset_code, Asset.asset_name, User.name)
                .join(Asset, Asset.id == AssetActivityLog.asset_id)
                .outerjoin(User, User.id == AssetActivityLog.actor_user_id)
                .where(*conditions)
                .order_by(AssetActivityLog.created_at.desc(), AssetActivityLog.id.desc())
                .limit(2000)
            )
        ).all()

        columns = [
            ReportColumn(key="timestamp", label="Waktu"),
            ReportColumn(key="asset_code", label="Kode Aset"),
            ReportColumn(key="asset_name", label="Nama Aset"),
            ReportColumn(key="action", label="Aksi"),
            ReportColumn(key="actor", label="Aktor"),
            ReportColumn(key="description", label="Keterangan"),
        ]
        rows = [
            {
                "timestamp": log.created_at.isoformat(),
                "asset_code": asset_code,
                "asset_name": asset_name,
                "action": log.action,
                "actor": actor_name or "-",
                "description": log.description or "",
            }
            for log, asset_code, asset_name, actor_name in log_rows
        ]
        summary = [ReportSummaryMetric(label="Total Aktivitas", value=str(len(rows)))]
        return ReportData(
            report_type=ReportType.ACTIVITY_LOGS,
            title=REPORT_TITLES[ReportType.ACTIVITY_LOGS],
            company_name=company_name,
            generated_at=now,
            columns=columns,
            rows=rows,
            summary=summary,
            filter_summary=filter_summary,
        )

    async def _depreciation(
        self,
        *,
        company_id: UUID,
        company_name: str,
        effective_office_id: UUID | None,
        filters: ReportFilterParams,
        office_names: dict[UUID, str],
        category_names: dict[UUID, str],
        filter_summary: str,
        now: datetime,
    ) -> ReportData:
        assets = await self._load_assets(
            company_id=company_id, effective_office_id=effective_office_id, filters=filters
        )
        as_of = filters.as_of_date or today_utc()
        calc = DepreciationCalculatorService()

        columns = [
            ReportColumn(key="asset_code", label="Kode Aset"),
            ReportColumn(key="asset_name", label="Nama Aset"),
            ReportColumn(key="home_office", label="Kantor"),
            ReportColumn(key="category", label="Kategori"),
            ReportColumn(key="acquisition_cost", label="Harga Perolehan", align="right"),
            ReportColumn(key="annual_depreciation", label="Penyusutan/Tahun", align="right"),
            ReportColumn(key="accumulated_depreciation", label="Akumulasi", align="right"),
            ReportColumn(key="book_value", label="Nilai Buku", align="right"),
        ]
        rows = []
        tot_acq = ZERO
        tot_acc = ZERO
        tot_book = ZERO
        for a in assets:
            dep = calc.calculate_for_asset(a, as_of_date=as_of)
            tot_acq += dep.acquisition_cost
            tot_acc += dep.accumulated_depreciation
            tot_book += dep.current_book_value
            rows.append(
                {
                    "asset_code": a.asset_code,
                    "asset_name": a.asset_name,
                    "home_office": office_names.get(a.home_office_id, ""),
                    "category": category_names.get(a.category_id, ""),
                    "acquisition_cost": str(dep.acquisition_cost),
                    "annual_depreciation": str(dep.annual_depreciation),
                    "accumulated_depreciation": str(dep.accumulated_depreciation),
                    "book_value": str(dep.current_book_value),
                }
            )
        summary = [
            ReportSummaryMetric(label="Tanggal Evaluasi", value=as_of.isoformat()),
            ReportSummaryMetric(label="Total Perolehan", value=_fmt_money(tot_acq)),
            ReportSummaryMetric(label="Total Akumulasi", value=_fmt_money(tot_acc)),
            ReportSummaryMetric(label="Total Nilai Buku", value=_fmt_money(tot_book)),
        ]
        return ReportData(
            report_type=ReportType.DEPRECIATION,
            title=REPORT_TITLES[ReportType.DEPRECIATION],
            company_name=company_name,
            generated_at=now,
            columns=columns,
            rows=rows,
            summary=summary,
            filter_summary=filter_summary,
            disclaimer=DISCLAIMER,
        )

    async def _book_value(
        self,
        *,
        company_id: UUID,
        company_name: str,
        effective_office_id: UUID | None,
        filters: ReportFilterParams,
        office_names: dict[UUID, str],
        category_names: dict[UUID, str],
        filter_summary: str,
        now: datetime,
    ) -> ReportData:
        assets = await self._load_assets(
            company_id=company_id, effective_office_id=effective_office_id, filters=filters
        )
        as_of = filters.as_of_date or today_utc()
        calc = DepreciationCalculatorService()

        columns = [
            ReportColumn(key="asset_code", label="Kode Aset"),
            ReportColumn(key="asset_name", label="Nama Aset"),
            ReportColumn(key="home_office", label="Kantor"),
            ReportColumn(key="category", label="Kategori"),
            ReportColumn(key="purchase_date", label="Tgl Perolehan"),
            ReportColumn(key="acquisition_cost", label="Harga Perolehan", align="right"),
            ReportColumn(key="book_value", label="Nilai Buku", align="right"),
            ReportColumn(key="stopped_at", label="Penyusutan Berhenti"),
        ]
        rows = []
        tot_acq = ZERO
        tot_book = ZERO
        for a in assets:
            dep = calc.calculate_for_asset(a, as_of_date=as_of)
            tot_acq += dep.acquisition_cost
            tot_book += dep.current_book_value
            rows.append(
                {
                    "asset_code": a.asset_code,
                    "asset_name": a.asset_name,
                    "home_office": office_names.get(a.home_office_id, ""),
                    "category": category_names.get(a.category_id, ""),
                    "purchase_date": a.purchase_date.isoformat() if a.purchase_date else "-",
                    "acquisition_cost": str(dep.acquisition_cost),
                    "book_value": str(dep.current_book_value),
                    "stopped_at": (
                        a.depreciation_stopped_at.isoformat() if a.depreciation_stopped_at else "-"
                    ),
                }
            )
        summary = [
            ReportSummaryMetric(label="Tanggal Evaluasi", value=as_of.isoformat()),
            ReportSummaryMetric(label="Jumlah Aset", value=str(len(rows))),
            ReportSummaryMetric(label="Total Perolehan", value=_fmt_money(tot_acq)),
            ReportSummaryMetric(label="Total Nilai Buku", value=_fmt_money(tot_book)),
        ]
        return ReportData(
            report_type=ReportType.BOOK_VALUE,
            title=REPORT_TITLES[ReportType.BOOK_VALUE],
            company_name=company_name,
            generated_at=now,
            columns=columns,
            rows=rows,
            summary=summary,
            filter_summary=filter_summary,
            disclaimer=DISCLAIMER,
        )

    async def _borrowing_history(
        self,
        *,
        company_id: UUID,
        company_name: str,
        effective_office_id: UUID | None,
        filters: ReportFilterParams,
        office_names: dict[UUID, str],
        filter_summary: str,
        now: datetime,
    ) -> ReportData:
        conditions = [BorrowingRequest.company_id == company_id]
        if effective_office_id is not None:
            conditions.append(
                or_(
                    BorrowingRequest.source_office_id == effective_office_id,
                    BorrowingRequest.target_office_id == effective_office_id,
                )
            )
        if filters.borrowing_status is not None:
            conditions.append(BorrowingRequest.status == filters.borrowing_status)
        if filters.date_from is not None:
            conditions.append(BorrowingRequest.requested_start_date >= filters.date_from)
        if filters.date_to is not None:
            conditions.append(BorrowingRequest.requested_start_date <= filters.date_to)

        requests = list(
            (
                await self._session.scalars(
                    select(BorrowingRequest)
                    .where(*conditions)
                    .order_by(BorrowingRequest.created_at.desc())
                    .limit(2000)
                )
            ).all()
        )
        req_ids = [r.id for r in requests]
        item_counts: Counter[UUID] = Counter()
        if req_ids:
            item_req_ids = (
                await self._session.scalars(
                    select(BorrowingItem.borrowing_request_id).where(
                        BorrowingItem.company_id == company_id,
                        BorrowingItem.borrowing_request_id.in_(req_ids),
                    )
                )
            ).all()
            item_counts.update(item_req_ids)

        columns = [
            ReportColumn(key="request_code", label="Kode"),
            ReportColumn(key="source_office", label="Kantor Asal"),
            ReportColumn(key="target_office", label="Kantor Peminjam"),
            ReportColumn(key="requested_start_date", label="Tgl Mulai"),
            ReportColumn(key="expected_return_date", label="Tgl Kembali"),
            ReportColumn(key="item_count", label="Jumlah Aset", align="right"),
            ReportColumn(key="status", label="Status"),
        ]
        rows = [
            {
                "request_code": r.request_code,
                "source_office": office_names.get(r.source_office_id, ""),
                "target_office": office_names.get(r.target_office_id, ""),
                "requested_start_date": r.requested_start_date.isoformat(),
                "expected_return_date": r.expected_return_date.isoformat(),
                "item_count": item_counts.get(r.id, 0),
                "status": r.status.value,
            }
            for r in requests
        ]
        completed = sum(1 for r in requests if r.status == BorrowingRequestStatus.COMPLETED)
        overdue = sum(1 for r in requests if r.status == BorrowingRequestStatus.OVERDUE)
        summary = [
            ReportSummaryMetric(label="Total Transaksi", value=str(len(rows))),
            ReportSummaryMetric(label="Selesai", value=str(completed)),
            ReportSummaryMetric(label="Terlambat", value=str(overdue)),
        ]
        return ReportData(
            report_type=ReportType.BORROWING_HISTORY,
            title=REPORT_TITLES[ReportType.BORROWING_HISTORY],
            company_name=company_name,
            generated_at=now,
            columns=columns,
            rows=rows,
            summary=summary,
            filter_summary=filter_summary,
        )

    async def _return_history(
        self,
        *,
        company_id: UUID,
        company_name: str,
        effective_office_id: UUID | None,
        filters: ReportFilterParams,
        office_names: dict[UUID, str],
        filter_summary: str,
        now: datetime,
    ) -> ReportData:
        conditions = [
            BorrowingItem.company_id == company_id,
            BorrowingItem.returned_at.is_not(None),
        ]
        if effective_office_id is not None:
            conditions.append(
                or_(
                    BorrowingRequest.source_office_id == effective_office_id,
                    BorrowingRequest.target_office_id == effective_office_id,
                )
            )
        if filters.return_condition is not None:
            conditions.append(BorrowingItem.return_condition == filters.return_condition)
        if filters.date_from is not None:
            conditions.append(
                BorrowingItem.returned_at
                >= datetime(
                    filters.date_from.year,
                    filters.date_from.month,
                    filters.date_from.day,
                    tzinfo=UTC,
                )
            )
        if filters.date_to is not None:
            conditions.append(
                BorrowingItem.returned_at
                <= datetime(
                    filters.date_to.year,
                    filters.date_to.month,
                    filters.date_to.day,
                    23,
                    59,
                    59,
                    tzinfo=UTC,
                )
            )

        item_rows = (
            await self._session.execute(
                select(BorrowingItem, BorrowingRequest, Asset)
                .join(BorrowingRequest, BorrowingRequest.id == BorrowingItem.borrowing_request_id)
                .join(Asset, Asset.id == BorrowingItem.asset_id)
                .where(*conditions)
                .order_by(BorrowingItem.returned_at.desc())
                .limit(2000)
            )
        ).all()

        columns = [
            ReportColumn(key="request_code", label="Kode"),
            ReportColumn(key="asset_code", label="Kode Aset"),
            ReportColumn(key="asset_name", label="Nama Aset"),
            ReportColumn(key="source_office", label="Kantor Asal"),
            ReportColumn(key="target_office", label="Kantor Peminjam"),
            ReportColumn(key="returned_at", label="Waktu Kembali"),
            ReportColumn(key="return_condition", label="Kondisi Kembali"),
            ReportColumn(key="return_notes", label="Catatan"),
        ]
        rows = [
            {
                "request_code": req.request_code,
                "asset_code": asset.asset_code,
                "asset_name": asset.asset_name,
                "source_office": office_names.get(req.source_office_id, ""),
                "target_office": office_names.get(req.target_office_id, ""),
                "returned_at": item.returned_at.isoformat() if item.returned_at else "",
                "return_condition": item.return_condition.value if item.return_condition else "",
                "return_notes": item.return_notes or "",
            }
            for item, req, asset in item_rows
        ]
        cond_counts = Counter(item.return_condition for item, _req, _asset in item_rows)
        summary = [
            ReportSummaryMetric(label="Total Pengembalian", value=str(len(rows))),
            ReportSummaryMetric(
                label="Baik", value=str(cond_counts.get(BorrowingReturnCondition.GOOD, 0))
            ),
            ReportSummaryMetric(
                label="Rusak", value=str(cond_counts.get(BorrowingReturnCondition.DAMAGED, 0))
            ),
            ReportSummaryMetric(
                label="Hilang", value=str(cond_counts.get(BorrowingReturnCondition.LOST, 0))
            ),
        ]
        return ReportData(
            report_type=ReportType.RETURN_HISTORY,
            title=REPORT_TITLES[ReportType.RETURN_HISTORY],
            company_name=company_name,
            generated_at=now,
            columns=columns,
            rows=rows,
            summary=summary,
            filter_summary=filter_summary,
        )

    async def _physical_movements(
        self,
        *,
        company_id: UUID,
        company_name: str,
        effective_office_id: UUID | None,
        filters: ReportFilterParams,
        office_names: dict[UUID, str],
        filter_summary: str,
        now: datetime,
    ) -> ReportData:
        conditions = [
            BorrowingItem.company_id == company_id,
            BorrowingRequest.received_at.is_not(None),
        ]
        if effective_office_id is not None:
            conditions.append(
                or_(
                    BorrowingRequest.source_office_id == effective_office_id,
                    BorrowingRequest.target_office_id == effective_office_id,
                )
            )
        if filters.category_id is not None:
            conditions.append(Asset.category_id == filters.category_id)

        item_rows = (
            await self._session.execute(
                select(BorrowingItem, BorrowingRequest, Asset)
                .join(BorrowingRequest, BorrowingRequest.id == BorrowingItem.borrowing_request_id)
                .join(Asset, Asset.id == BorrowingItem.asset_id)
                .where(*conditions)
                .order_by(BorrowingRequest.received_at.desc())
                .limit(2000)
            )
        ).all()

        movements: list[tuple[datetime, dict[str, Any]]] = []
        for item, req, asset in item_rows:
            if req.received_at is not None:
                if (filters.date_from is None or req.received_at.date() >= filters.date_from) and (
                    filters.date_to is None or req.received_at.date() <= filters.date_to
                ):
                    movements.append(
                        (
                            req.received_at,
                            {
                                "moved_at": req.received_at.isoformat(),
                                "request_code": req.request_code,
                                "asset_code": asset.asset_code,
                                "asset_name": asset.asset_name,
                                "from_office": office_names.get(req.source_office_id, ""),
                                "to_office": office_names.get(req.target_office_id, ""),
                                "movement_type": "Peminjaman Keluar",
                            },
                        )
                    )
            if (
                item.returned_at is not None
                and item.return_condition != BorrowingReturnCondition.LOST
            ):
                if (filters.date_from is None or item.returned_at.date() >= filters.date_from) and (
                    filters.date_to is None or item.returned_at.date() <= filters.date_to
                ):
                    movements.append(
                        (
                            item.returned_at,
                            {
                                "moved_at": item.returned_at.isoformat(),
                                "request_code": req.request_code,
                                "asset_code": asset.asset_code,
                                "asset_name": asset.asset_name,
                                "from_office": office_names.get(req.target_office_id, ""),
                                "to_office": office_names.get(req.source_office_id, ""),
                                "movement_type": "Pengembalian Pinjaman",
                            },
                        )
                    )

        movements.sort(key=lambda pair: pair[0], reverse=True)
        rows = [row for _ts, row in movements]
        columns = [
            ReportColumn(key="moved_at", label="Waktu Perpindahan"),
            ReportColumn(key="request_code", label="Kode Peminjaman"),
            ReportColumn(key="asset_code", label="Kode Aset"),
            ReportColumn(key="asset_name", label="Nama Aset"),
            ReportColumn(key="from_office", label="Dari Kantor"),
            ReportColumn(key="to_office", label="Ke Kantor"),
            ReportColumn(key="movement_type", label="Jenis Perpindahan"),
        ]
        summary = [ReportSummaryMetric(label="Total Perpindahan", value=str(len(rows)))]
        return ReportData(
            report_type=ReportType.PHYSICAL_MOVEMENTS,
            title=REPORT_TITLES[ReportType.PHYSICAL_MOVEMENTS],
            company_name=company_name,
            generated_at=now,
            columns=columns,
            rows=rows,
            summary=summary,
            filter_summary=filter_summary,
            disclaimer=(
                "Catatan: Perpindahan lokasi fisik pada versi ini bersumber dari peminjaman "
                "antarkantor; transfer kepemilikan permanen dijadwalkan pada Fase 2."
            ),
        )


__all__ = [
    "BASIC_REPORT_TYPES",
    "REPORT_TITLES",
    "ReportData",
    "ReportFilterParams",
    "ReportQueryService",
]
