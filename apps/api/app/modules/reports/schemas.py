"""Request and response schemas for ``/api/v1/reports/*`` (module 09)."""

from __future__ import annotations

import enum
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel


class ReportType(enum.StrEnum):
    """The 10 supported operational & financial report types."""

    ALL_ASSETS = "all_assets"
    ASSETS_BY_OFFICE = "assets_by_office"
    ASSET_CONDITIONS = "asset_conditions"
    BORROWING_HISTORY = "borrowing_history"
    RETURN_HISTORY = "return_history"
    PHYSICAL_MOVEMENTS = "physical_movements"
    LOST_OR_DAMAGED = "lost_or_damaged"
    ACTIVITY_LOGS = "activity_logs"
    DEPRECIATION = "depreciation"
    BOOK_VALUE = "book_value"


class ReportFormat(enum.StrEnum):
    """Output formats supported by ``GET /api/v1/reports/{report_type}``."""

    JSON = "json"
    CSV = "csv"
    PDF = "pdf"


class ReportColumn(BaseModel):
    """Column metadata for both mobile preview tables and exports."""

    key: str
    label: str
    align: Literal["left", "right"] = "left"


class ReportSummaryMetric(BaseModel):
    """Key-value summary statistic shown above a report preview."""

    label: str
    value: str


class ReportPreviewResponse(BaseModel):
    """Paginated JSON preview response for any of the 10 report types."""

    report_type: ReportType
    title: str
    generated_at: datetime
    columns: list[ReportColumn]
    rows: list[dict[str, Any]]
    summary: list[ReportSummaryMetric]
    disclaimer: str | None = None
    total: int
    limit: int
    offset: int
