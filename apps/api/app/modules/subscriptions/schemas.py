"""Request/response models for ``/api/v1/subscriptions`` (task 2.3)."""

from __future__ import annotations

import json
from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.entitlements import EntitlementSnapshot
from app.core.pagination import PaginatedResponse
from app.db.models import Invoice, SubscriptionPlan
from app.modules.subscriptions.payments import CheckoutSession

PlanCode = Literal["free", "pro", "enterprise"]


class PlanResponse(BaseModel):
    """One subscription tier with quotas and paid feature flags."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    code: str
    name: str
    description: str | None
    price_monthly: Decimal
    currency: str

    max_offices: int
    max_offices_unlimited: bool
    max_assets: int
    max_assets_unlimited: bool
    max_users: int
    max_users_unlimited: bool

    inter_office_borrowing: bool
    company_dashboard: bool
    full_reports: bool
    export_reports: bool
    email_alerts: bool
    entitlements_json: dict
    sort_order: int

    @field_validator("entitlements_json", mode="before")
    @classmethod
    def _decode_entitlements(cls, value: object) -> object:
        """Some drivers return JSONB as raw text; normalize before validation."""
        if isinstance(value, str):
            return json.loads(value)
        return value


class PlanSummary(BaseModel):
    """Compact plan reference used for the scheduled downgrade."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    code: str
    name: str
    price_monthly: Decimal


class QuotaUsageResponse(BaseModel):
    """Usage meter row rendered by the mobile quota cards."""

    resource: Literal["offices", "assets", "users"]
    used: int = Field(ge=0)
    limit: int | None = Field(default=None, ge=0)
    remaining: int | None = Field(default=None, ge=0)
    unlimited: bool
    exceeded: bool


class SubscriptionStateResponse(BaseModel):
    """Active plan + usage + billing-cycle state of the caller's company."""

    plan: PlanResponse
    status: str
    current_period_start: datetime | None
    current_period_end: datetime | None
    grace_period_ends_at: datetime | None
    pending_downgrade_plan: PlanSummary | None
    cancel_at_period_end: bool
    soft_locked: bool
    usage: list[QuotaUsageResponse]
    evaluated_at: datetime

    @classmethod
    def from_snapshot(
        cls,
        snapshot: EntitlementSnapshot,
        *,
        pending_downgrade_plan: SubscriptionPlan | None,
    ) -> SubscriptionStateResponse:
        subscription = snapshot.subscription
        usage = [
            QuotaUsageResponse(
                resource=resource,
                used=snapshot.used(resource),
                limit=snapshot.limit(resource),
                remaining=snapshot.remaining(resource),
                unlimited=snapshot.limit(resource) is None,
                exceeded=snapshot.is_over_quota(resource),
            )
            for resource in ("offices", "assets", "users")
        ]
        return cls(
            plan=PlanResponse.model_validate(snapshot.plan),
            status=subscription.status,
            current_period_start=subscription.current_period_start,
            current_period_end=subscription.current_period_end,
            grace_period_ends_at=subscription.grace_period_ends_at,
            pending_downgrade_plan=(
                PlanSummary.model_validate(pending_downgrade_plan)
                if pending_downgrade_plan is not None
                else None
            ),
            cancel_at_period_end=(
                pending_downgrade_plan is not None
                and pending_downgrade_plan.code == "free"
            ),
            soft_locked=snapshot.soft_locked,
            usage=usage,
            evaluated_at=snapshot.evaluated_at,
        )


class InvoiceResponse(BaseModel):
    """Invoice history row (billing simulator)."""

    id: UUID
    plan_id: UUID
    plan_code: str
    amount: Decimal
    currency: str
    status: str
    provider: str
    external_reference: str | None
    paid_at: datetime | None
    created_at: datetime

    @classmethod
    def from_invoice(cls, invoice: Invoice, *, plan_code: str) -> InvoiceResponse:
        return cls(
            id=invoice.id,
            plan_id=invoice.plan_id,
            plan_code=plan_code,
            amount=invoice.amount,
            currency=invoice.currency,
            status=invoice.status,
            provider=invoice.provider,
            external_reference=invoice.external_reference,
            paid_at=invoice.paid_at,
            created_at=invoice.created_at,
        )


class CheckoutSessionResponse(BaseModel):
    """Provider checkout handle returned by the payment adapter."""

    provider: str
    external_reference: str
    checkout_url: str
    amount: Decimal
    currency: str
    status: str
    snap_token: str | None = None

    @classmethod
    def from_session(cls, session: CheckoutSession) -> CheckoutSessionResponse:
        return cls(
            provider=session.provider,
            external_reference=session.external_reference,
            checkout_url=session.checkout_url,
            amount=session.amount,
            currency=session.currency,
            status=session.status,
            snap_token=session.snap_token,
        )


class CheckoutRequest(BaseModel):
    plan_code: PlanCode


class CheckoutResponse(BaseModel):
    invoice: InvoiceResponse
    checkout: CheckoutSessionResponse


class SimulateCallbackRequest(BaseModel):
    invoice_id: UUID
    outcome: Literal["success", "failed"]


class SimulateCallbackResponse(BaseModel):
    applied: bool
    invoice: InvoiceResponse
    subscription: SubscriptionStateResponse


class SyncPaymentResponse(BaseModel):
    """Result of syncing a pending Midtrans invoice against Core API."""

    applied: bool
    invoice: InvoiceResponse
    subscription: SubscriptionStateResponse


class MidtransWebhookResponse(BaseModel):
    """Acknowledgement returned to Midtrans Sandbox webhook deliveries."""

    received: bool = True
    applied: bool
    invoice_id: UUID
    status: str


class DowngradeRequest(BaseModel):
    plan_code: PlanCode


class InvoiceListResponse(PaginatedResponse[InvoiceResponse]):
    """``PaginatedResponse`` specialized for invoices."""


__all__ = [
    "CheckoutRequest",
    "CheckoutResponse",
    "CheckoutSessionResponse",
    "DowngradeRequest",
    "InvoiceListResponse",
    "InvoiceResponse",
    "MidtransWebhookResponse",
    "PlanCode",
    "PlanResponse",
    "PlanSummary",
    "QuotaUsageResponse",
    "SimulateCallbackRequest",
    "SimulateCallbackResponse",
    "SubscriptionStateResponse",
    "SyncPaymentResponse",
]
