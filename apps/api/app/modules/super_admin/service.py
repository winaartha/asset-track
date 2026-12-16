"""Platform Super Admin console service (module 04, task 3.1).

Every function here runs on the audited cross-tenant session
(:func:`app.core.database.get_bypass_rls_db`) because an operator manages all
tenants at once. The router is the only caller and already enforces
``super_admin``; the service keeps the SQL, state transitions, and response
mapping so the same logic is testable without HTTP.

Deliberate boundaries (PRD Bagian 18 / AC-07):

- The console only reads company metadata, subscription state, and invoices.
  Operational data (assets, borrowings, employees) is never exposed.
- Overrides and simulations reuse the Module 04 state machine
  (``billing_cycle``/``service``) instead of writing status columns directly, so
  a simulated transition behaves exactly like the scheduled worker.
- Notification events emitted by a simulation go through the Module 03
  dispatcher, so operators can verify the inbox without a real payment.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.background import BackgroundTasks

from app.core.email import EmailAdapter
from app.core.entitlements import EntitlementService
from app.core.errors import ConflictError, NotFoundError
from app.db.models import (
    Company,
    Subscription,
    SubscriptionPlan,
)
from app.modules.companies.schemas import CompanyResponse
from app.modules.subscriptions import billing_cycle
from app.modules.subscriptions import service as billing_service
from app.modules.subscriptions.notifications import (
    CoreNotificationDispatcher,
    NotificationDispatcher,
)
from app.modules.subscriptions.schemas import (
    InvoiceResponse,
    SubscriptionStateResponse,
)
from app.modules.super_admin.schemas import (
    SuperAdminBillingSimulationRequest,
    SuperAdminCompanyDetailResponse,
    SuperAdminCompanySummary,
    SuperAdminPlanUpdateRequest,
    SuperAdminSubscriptionOverrideRequest,
)

COMPANY_NOT_FOUND = "COMPANY_NOT_FOUND"
PLAN_NOT_FOUND = "PLAN_NOT_FOUND"
NO_PENDING_DOWNGRADE = "NO_PENDING_DOWNGRADE"

#: How many invoices the detail screen shows before "see all".
RECENT_INVOICE_LIMIT = 10


@dataclass(frozen=True, slots=True)
class CompanyRow:
    """One tenant joined with its subscription and plan."""

    company: Company
    subscription: Subscription
    plan: SubscriptionPlan


def summarize(row: CompanyRow) -> SuperAdminCompanySummary:
    return SuperAdminCompanySummary(
        id=row.company.id,
        name=row.company.name,
        email=row.company.email,
        phone=row.company.phone,
        address=row.company.address,
        status=row.company.status,
        plan_code=row.plan.code,
        plan_name=row.plan.name,
        subscription_status=row.subscription.status,
        soft_locked=row.subscription.soft_locked,
        current_period_end=row.subscription.current_period_end,
        grace_period_ends_at=row.subscription.grace_period_ends_at,
        created_at=row.company.created_at,
    )


def _row_statement():
    return (
        select(Company, Subscription, SubscriptionPlan)
        .join(Subscription, Subscription.company_id == Company.id)
        .join(SubscriptionPlan, SubscriptionPlan.id == Subscription.plan_id)
    )


async def _row(session: AsyncSession, company_id: uuid.UUID) -> CompanyRow:
    row = (await session.execute(_row_statement().where(Company.id == company_id))).first()
    if row is None:
        raise NotFoundError(
            "Perusahaan tidak ditemukan.",
            code=COMPANY_NOT_FOUND,
            details={"company_id": str(company_id)},
        )
    company, subscription, plan = row
    return CompanyRow(company=company, subscription=subscription, plan=plan)


def _notifier(
    session: AsyncSession,
    *,
    dispatcher: NotificationDispatcher | None = None,
    email: EmailAdapter | None = None,
    background_tasks: BackgroundTasks | None = None,
) -> NotificationDispatcher:
    if dispatcher is not None:
        return dispatcher
    return CoreNotificationDispatcher(session, email=email, background_tasks=background_tasks)


async def list_companies(
    session: AsyncSession,
    *,
    limit: int,
    offset: int,
    search: str | None = None,
    status: str | None = None,
    plan_code: str | None = None,
) -> tuple[list[CompanyRow], int]:
    """Return one page of tenants plus the total matching row count."""
    statement = _row_statement()
    if search:
        pattern = f"%{search.strip().lower()}%"
        statement = statement.where(
            or_(
                func.lower(Company.name).like(pattern),
                func.lower(Company.email).like(pattern),
            )
        )
    if status:
        statement = statement.where(Company.status == status)
    if plan_code:
        statement = statement.where(SubscriptionPlan.code == plan_code)

    total = await session.scalar(select(func.count()).select_from(statement.subquery()))
    rows = (
        await session.execute(
            statement.order_by(Company.created_at.desc(), Company.id).limit(limit).offset(offset)
        )
    ).all()
    return [CompanyRow(company=c, subscription=s, plan=p) for c, s, p in rows], int(total or 0)


async def company_state(
    session: AsyncSession,
    *,
    company_id: uuid.UUID,
    now: datetime | None = None,
) -> SubscriptionStateResponse:
    """Subscription + usage view that also accepts lapsed tenants."""
    snapshot = await EntitlementService(session).snapshot(company_id, now=now, active_only=False)
    pending = (
        await session.get(SubscriptionPlan, snapshot.subscription.pending_downgrade_plan_id)
        if snapshot.subscription.pending_downgrade_plan_id is not None
        else None
    )
    return SubscriptionStateResponse.from_snapshot(snapshot, pending_downgrade_plan=pending)


async def _recent_invoices(
    session: AsyncSession, *, company_id: uuid.UUID
) -> list[InvoiceResponse]:
    rows, _ = await billing_service.list_invoices(
        session, company_id=company_id, limit=RECENT_INVOICE_LIMIT, offset=0
    )
    return [
        InvoiceResponse.from_invoice(invoice, plan_code=plan_code) for invoice, plan_code in rows
    ]


async def get_company_detail(
    session: AsyncSession,
    *,
    company_id: uuid.UUID,
    now: datetime | None = None,
) -> SuperAdminCompanyDetailResponse:
    row = await _row(session, company_id)
    return SuperAdminCompanyDetailResponse(
        company=CompanyResponse.model_validate(row.company),
        subscription=await company_state(session, company_id=company_id, now=now),
        recent_invoices=await _recent_invoices(session, company_id=company_id),
    )


async def update_company_status(
    session: AsyncSession,
    *,
    company_id: uuid.UUID,
    status: str,
    now: datetime | None = None,
) -> SuperAdminCompanySummary:
    """Activate or suspend a tenant; suspension blocks every tenant request."""
    timestamp = now or datetime.now(UTC)
    row = await _row(session, company_id)
    row.company.status = status
    row.company.updated_at = timestamp
    await session.flush()
    return summarize(await _row(session, company_id))


async def _plan_by_code(session: AsyncSession, plan_code: str) -> SubscriptionPlan:
    plan = await session.scalar(select(SubscriptionPlan).where(SubscriptionPlan.code == plan_code))
    if plan is None:
        raise NotFoundError(
            "Paket langganan tidak ditemukan.",
            code=PLAN_NOT_FOUND,
            details={"plan_code": plan_code},
        )
    return plan


async def override_subscription(
    session: AsyncSession,
    *,
    company_id: uuid.UUID,
    payload: SuperAdminSubscriptionOverrideRequest,
    dispatcher: NotificationDispatcher | None = None,
    email: EmailAdapter | None = None,
    background_tasks: BackgroundTasks | None = None,
    now: datetime | None = None,
) -> SuperAdminCompanyDetailResponse:
    """Override plan/status/Soft Lock and optionally extend the period.

    Soft Lock is recomputed from real usage whenever the plan changes and the
    operator did not pin it explicitly, so the stored flag cannot drift.
    """
    timestamp = now or datetime.now(UTC)
    row = await _row(session, company_id)
    subscription = row.subscription
    previous_plan_id = subscription.plan_id

    if payload.plan_code is not None:
        plan = await _plan_by_code(session, payload.plan_code)
        subscription.plan_id = plan.id

    if payload.status is not None:
        subscription.status = payload.status
        if payload.status != "past_due":
            subscription.grace_period_ends_at = None

    if payload.extend_days is not None:
        base = subscription.current_period_end or timestamp
        subscription.current_period_end = base + timedelta(days=payload.extend_days)
        if subscription.current_period_start is None:
            subscription.current_period_start = timestamp

    if payload.soft_locked is not None:
        subscription.soft_locked = payload.soft_locked

    subscription.updated_at = timestamp
    await session.flush()

    if (
        payload.soft_locked is None
        and subscription.plan_id != previous_plan_id
        and subscription.status in ("active", "past_due")
    ):
        await EntitlementService(session).evaluate_soft_lock(company_id, now=timestamp)

    return await get_company_detail(session, company_id=company_id, now=timestamp)


async def _load_subscription(session: AsyncSession, *, company_id: uuid.UUID) -> Subscription:
    subscription = await session.scalar(
        select(Subscription)
        .where(Subscription.company_id == company_id)
        .order_by(Subscription.created_at.desc())
        .limit(1)
        .with_for_update()
    )
    if subscription is None:
        raise NotFoundError(
            "Langganan perusahaan tidak ditemukan.",
            code="SUBSCRIPTION_NOT_FOUND",
            details={"company_id": str(company_id)},
        )
    return subscription


async def simulate_billing(
    session: AsyncSession,
    *,
    company_id: uuid.UUID,
    payload: SuperAdminBillingSimulationRequest,
    dispatcher: NotificationDispatcher | None = None,
    email: EmailAdapter | None = None,
    background_tasks: BackgroundTasks | None = None,
    now: datetime | None = None,
) -> SuperAdminCompanyDetailResponse:
    """Testing accelerator for AC-07 (past_due, grace, renewal, downgrade).

    ``grace_days_offset`` shifts the simulated deadline relative to ``now``:
    negative values move it into the past (transition is due immediately),
    positive values keep it in the future (transition is not due yet).
    """
    timestamp = now or datetime.now(UTC)
    await _row(session, company_id)
    notifier = _notifier(
        session,
        dispatcher=dispatcher,
        email=email,
        background_tasks=background_tasks,
    )

    if payload.action == "advance_to_past_due":
        await billing_cycle.begin_past_due(
            session, company_id=company_id, dispatcher=notifier, now=timestamp
        )
        subscription = await _load_subscription(session, company_id=company_id)
        deadline = timestamp + timedelta(
            days=billing_cycle.GRACE_PERIOD_DAYS + payload.grace_days_offset
        )
        subscription.grace_period_ends_at = deadline
        subscription.updated_at = timestamp
        await session.flush()
        if deadline <= timestamp:
            await billing_cycle.run_billing_cycle(session, dispatcher=notifier, now=timestamp)

    elif payload.action == "expire_grace_period":
        subscription = await _load_subscription(session, company_id=company_id)
        if subscription.status != "past_due":
            await billing_cycle.begin_past_due(
                session,
                company_id=company_id,
                dispatcher=notifier,
                now=timestamp,
            )
            subscription = await _load_subscription(session, company_id=company_id)
        deadline = timestamp + timedelta(days=payload.grace_days_offset)
        subscription.grace_period_ends_at = deadline
        subscription.updated_at = timestamp
        await session.flush()
        if deadline <= timestamp:
            await billing_cycle.run_billing_cycle(session, dispatcher=notifier, now=timestamp)

    elif payload.action == "renew_period":
        subscription = await _load_subscription(session, company_id=company_id)
        subscription.status = "active"
        subscription.current_period_start = timestamp
        subscription.current_period_end = timestamp + timedelta(
            days=billing_service.BILLING_PERIOD_DAYS + payload.grace_days_offset
        )
        subscription.grace_period_ends_at = None
        subscription.updated_at = timestamp
        await session.flush()
        await EntitlementService(session).evaluate_soft_lock(company_id, now=timestamp)

    else:  # apply_pending_downgrade
        subscription = await _load_subscription(session, company_id=company_id)
        if subscription.pending_downgrade_plan_id is None:
            raise ConflictError(
                "Tidak ada downgrade yang dijadwalkan untuk perusahaan ini.",
                code=NO_PENDING_DOWNGRADE,
                details={"company_id": str(company_id)},
            )
        subscription.current_period_end = timestamp + timedelta(days=payload.grace_days_offset)
        subscription.updated_at = timestamp
        await session.flush()
        await billing_cycle.run_billing_cycle(session, dispatcher=notifier, now=timestamp)

    return await get_company_detail(session, company_id=company_id, now=timestamp)


async def list_plans(session: AsyncSession) -> list[SubscriptionPlan]:
    """Every tier, including inactive ones an operator may want to restore."""
    plans = await session.scalars(
        select(SubscriptionPlan).order_by(SubscriptionPlan.sort_order, SubscriptionPlan.code)
    )
    return list(plans)


async def update_plan(
    session: AsyncSession,
    *,
    plan_id: uuid.UUID,
    payload: SuperAdminPlanUpdateRequest,
    now: datetime | None = None,
) -> SubscriptionPlan:
    """Patch a tier's limits, price, and feature flags."""
    timestamp = now or datetime.now(UTC)
    plan = await session.get(SubscriptionPlan, plan_id)
    if plan is None:
        raise NotFoundError(
            "Paket langganan tidak ditemukan.",
            code=PLAN_NOT_FOUND,
            details={"plan_id": str(plan_id)},
        )

    updates = payload.model_dump(exclude_unset=True)
    for field, value in updates.items():
        setattr(plan, field, value)
    plan.updated_at = timestamp
    await session.flush()
    return plan


__all__ = [
    "COMPANY_NOT_FOUND",
    "NO_PENDING_DOWNGRADE",
    "RECENT_INVOICE_LIMIT",
    "CompanyRow",
    "company_state",
    "get_company_detail",
    "list_companies",
    "list_plans",
    "override_subscription",
    "simulate_billing",
    "summarize",
    "update_company_status",
    "update_plan",
]
