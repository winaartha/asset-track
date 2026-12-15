"""Request and response schemas for ``/api/v1/super-admin/*``."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.modules.companies.schemas import CompanyResponse
from app.modules.subscriptions.schemas import (
    InvoiceResponse,
    PlanCode,
    SubscriptionStateResponse,
)

CompanyStatus = Literal["active", "suspended"]
SubscriptionStatus = Literal["active", "past_due", "cancelled", "expired"]
BillingSimulationAction = Literal[
    "advance_to_past_due",
    "expire_grace_period",
    "renew_period",
    "apply_pending_downgrade",
]


class SuperAdminCompanySummary(BaseModel):
    """Tenant summary row for the Super Admin companies list."""

    id: UUID
    name: str
    email: str
    phone: str | None
    address: str | None
    status: str
    plan_code: str
    plan_name: str
    subscription_status: str
    soft_locked: bool
    current_period_end: datetime | None
    grace_period_ends_at: datetime | None
    created_at: datetime


class SuperAdminCompanyDetailResponse(BaseModel):
    """Company metadata, subscription state, and billing history."""

    company: CompanyResponse
    subscription: SubscriptionStateResponse
    recent_invoices: list[InvoiceResponse]


class SuperAdminCompanyStatusRequest(BaseModel):
    status: CompanyStatus


class SuperAdminSubscriptionOverrideRequest(BaseModel):
    plan_code: PlanCode | None = None
    status: SubscriptionStatus | None = None
    soft_locked: bool | None = None
    extend_days: int | None = Field(default=None, ge=1, le=365)


class SuperAdminBillingSimulationRequest(BaseModel):
    action: BillingSimulationAction
    grace_days_offset: int = Field(default=0, ge=-30, le=30)


class SuperAdminPlanUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    description: str | None = None
    price_monthly: Decimal | None = Field(default=None, ge=0)
    max_offices: int | None = Field(default=None, ge=0)
    max_offices_unlimited: bool | None = None
    max_assets: int | None = Field(default=None, ge=0)
    max_assets_unlimited: bool | None = None
    max_users: int | None = Field(default=None, ge=0)
    max_users_unlimited: bool | None = None
    inter_office_borrowing: bool | None = None
    company_dashboard: bool | None = None
    full_reports: bool | None = None
    export_reports: bool | None = None
    email_alerts: bool | None = None
    is_active: bool | None = None


__all__ = [
    "BillingSimulationAction",
    "CompanyStatus",
    "SubscriptionStatus",
    "SuperAdminBillingSimulationRequest",
    "SuperAdminCompanyDetailResponse",
    "SuperAdminCompanyStatusRequest",
    "SuperAdminCompanySummary",
    "SuperAdminPlanUpdateRequest",
    "SuperAdminSubscriptionOverrideRequest",
]
