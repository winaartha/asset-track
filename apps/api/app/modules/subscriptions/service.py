"""Subscription, checkout, and billing-simulator service (task 2.3).

All mutations are owner-only and company-scoped. The service owns the billing
state machine so the internal simulator and a future real webhook share one
path:

``pending`` invoice --success--> ``paid`` + plan activated + 30-day period
``pending`` invoice --failure--> ``failed`` + plan unchanged

Downgrades are scheduled on ``pending_downgrade_plan_id`` and only applied at
``current_period_end`` by the task 2.4 evaluator, so no data is deleted and
Soft Lock can be evaluated against the smaller quota at that moment. Cancel uses
the same schedule (target = Free) because the paid subscription must stay active
until the end of the period (PRD Bagian 17).
"""

from __future__ import annotations

import uuid
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.entitlements import EntitlementService, EntitlementSnapshot
from app.core.errors import ConflictError, NotFoundError, ValidationFailedError
from app.db.models import Invoice, Subscription, SubscriptionPlan, User
from app.modules.subscriptions.notifications import (
    CoreNotificationDispatcher,
    NotificationDispatcher,
)
from app.modules.subscriptions.payments import (
    MIDTRANS_PROVIDER,
    CheckoutSession,
    InternalSimulatorAdapter,
    MidtransSandboxAdapter,
    PaymentCallback,
    PaymentOutcome,
    PaymentProviderAdapter,
    get_midtrans_adapter,
    get_payment_adapter,
)

#: Billing cycle for V1 is monthly with 30 days (PRD Bagian 17).
BILLING_PERIOD_DAYS = 30
FREE_PLAN_CODE = "free"

PLAN_NOT_FOUND = "PLAN_NOT_FOUND"
PLAN_INACTIVE = "PLAN_INACTIVE"
PLAN_UNCHANGED = "PLAN_UNCHANGED"
NOT_AN_UPGRADE = "NOT_AN_UPGRADE"
NOT_A_DOWNGRADE = "NOT_A_DOWNGRADE"
BILLING_PERIOD_MISSING = "BILLING_PERIOD_MISSING"
INVOICE_NOT_FOUND = "INVOICE_NOT_FOUND"
INVOICE_NOT_PENDING = "INVOICE_NOT_PENDING"
PAYMENT_REFERENCE_MISMATCH = "PAYMENT_REFERENCE_MISMATCH"


@dataclass(frozen=True, slots=True)
class CurrentSubscription:
    """Snapshot plus the optional scheduled downgrade plan."""

    snapshot: EntitlementSnapshot
    pending_downgrade_plan: SubscriptionPlan | None


@dataclass(frozen=True, slots=True)
class CheckoutResult:
    invoice: Invoice
    checkout: CheckoutSession


@dataclass(frozen=True, slots=True)
class CallbackResult:
    applied: bool
    invoice: Invoice


async def list_plans(session: AsyncSession) -> list[SubscriptionPlan]:
    """Return the active tiers in display order (Free, Pro, Enterprise)."""
    plans = await session.scalars(
        select(SubscriptionPlan)
        .where(SubscriptionPlan.is_active.is_(True))
        .order_by(SubscriptionPlan.sort_order, SubscriptionPlan.code)
    )
    return list(plans)


async def _plan_by_code(
    session: AsyncSession, code: str, *, require_active: bool = True
) -> SubscriptionPlan:
    plan = await session.scalar(
        select(SubscriptionPlan).where(SubscriptionPlan.code == code)
    )
    if plan is None:
        raise NotFoundError(
            "Paket langganan tidak ditemukan.",
            code=PLAN_NOT_FOUND,
            details={"plan_code": code},
        )
    if require_active and not plan.is_active:
        raise ConflictError(
            "Paket langganan sedang tidak tersedia.",
            code=PLAN_INACTIVE,
            details={"plan_code": code},
        )
    return plan


async def _locked_subscription(
    session: AsyncSession, *, company_id: uuid.UUID
) -> Subscription:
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
        )
    return subscription


async def current_subscription(
    session: AsyncSession,
    *,
    company_id: uuid.UUID,
    now: datetime | None = None,
) -> CurrentSubscription:
    """Active plan, usage meter, Soft Lock, and scheduled downgrade."""
    snapshot = await EntitlementService(session).snapshot(
        company_id, now=now
    )
    pending = (
        await session.get(SubscriptionPlan, snapshot.subscription.pending_downgrade_plan_id)
        if snapshot.subscription.pending_downgrade_plan_id is not None
        else None
    )
    return CurrentSubscription(snapshot=snapshot, pending_downgrade_plan=pending)


async def checkout(
    session: AsyncSession,
    *,
    actor: User,
    plan_code: str,
    adapter: PaymentProviderAdapter | None = None,
    now: datetime | None = None,
) -> CheckoutResult:
    """Create a ``pending`` invoice + simulator checkout for an upgrade.

    Only a strictly more expensive active plan is an upgrade; equal/lower tiers
    must use the downgrade (or no-op) path. The current plan is untouched until
    the callback succeeds.
    """
    assert actor.company_id is not None
    timestamp = now or datetime.now(UTC)
    payment_adapter = adapter or get_payment_adapter()

    subscription = await _locked_subscription(session, company_id=actor.company_id)
    current_plan = await session.get(SubscriptionPlan, subscription.plan_id)
    if current_plan is None:
        raise ConflictError(
            "Paket langganan aktif tidak ditemukan.",
            code="SUBSCRIPTION_PLAN_NOT_CONFIGURED",
        )
    target = await _plan_by_code(session, plan_code)

    if target.id == current_plan.id:
        raise ConflictError(
            f"Perusahaan sudah menggunakan paket {target.name}.",
            code=PLAN_UNCHANGED,
            details={"plan_code": target.code},
        )
    if target.price_monthly <= current_plan.price_monthly:
        raise ValidationFailedError(
            "Gunakan endpoint downgrade untuk paket yang lebih murah.",
            code=NOT_AN_UPGRADE,
            details={
                "current_plan": current_plan.code,
                "target_plan": target.code,
            },
        )

    invoice = Invoice(
        id=uuid.uuid4(),
        company_id=actor.company_id,
        subscription_id=subscription.id,
        plan_id=target.id,
        amount=target.price_monthly,
        currency=target.currency,
        status="pending",
        provider=payment_adapter.name,
        external_reference=None,
        paid_at=None,
        created_at=timestamp,
        updated_at=timestamp,
    )
    session.add(invoice)
    await session.flush()

    checkout_session = await payment_adapter.create_checkout(invoice)
    invoice.external_reference = checkout_session.external_reference
    invoice.updated_at = timestamp
    await session.flush()

    return CheckoutResult(invoice=invoice, checkout=checkout_session)


async def _apply_payment_callback(
    session: AsyncSession,
    *,
    invoice: Invoice,
    callback: PaymentCallback,
    dispatcher: NotificationDispatcher,
    timestamp: datetime,
) -> CallbackResult:
    """Apply a normalized payment callback to a locked invoice."""
    if (
        invoice.external_reference is not None
        and callback.external_reference != invoice.external_reference
    ):
        raise ConflictError(
            "Referensi pembayaran tidak cocok dengan invoice.",
            code=PAYMENT_REFERENCE_MISMATCH,
            details={"invoice_id": str(invoice.id)},
        )

    if callback.outcome is PaymentOutcome.PENDING:
        return CallbackResult(applied=False, invoice=invoice)

    desired_status = "paid" if callback.succeeded else "failed"
    if invoice.status != "pending":
        if invoice.status == desired_status:
            return CallbackResult(applied=False, invoice=invoice)
        raise ConflictError(
            "Invoice sudah diproses dengan hasil lain.",
            code=INVOICE_NOT_PENDING,
            details={"invoice_id": str(invoice.id), "status": invoice.status},
        )

    invoice.status = desired_status
    invoice.updated_at = timestamp
    plan = await session.get(SubscriptionPlan, invoice.plan_id)
    if plan is None:
        raise ConflictError(
            "Paket pada invoice tidak ditemukan.",
            code="SUBSCRIPTION_PLAN_NOT_CONFIGURED",
        )

    if not callback.succeeded:
        invoice.paid_at = None
        await session.flush()
        await dispatcher.payment_failed(
            company_id=invoice.company_id,
            invoice_id=invoice.id,
            plan_code=plan.code,
        )
        return CallbackResult(applied=True, invoice=invoice)

    invoice.paid_at = timestamp
    subscription = await _locked_subscription(session, company_id=invoice.company_id)
    subscription.plan_id = plan.id
    subscription.status = "active"
    subscription.current_period_start = timestamp
    subscription.current_period_end = timestamp + timedelta(days=BILLING_PERIOD_DAYS)
    subscription.grace_period_ends_at = None
    subscription.pending_downgrade_plan_id = None
    subscription.updated_at = timestamp
    await session.flush()

    # An upgrade can lift Soft Lock; a still-over-quota company keeps it.
    await EntitlementService(session).evaluate_soft_lock(
        invoice.company_id, now=timestamp
    )
    await dispatcher.payment_succeeded(
        company_id=invoice.company_id,
        invoice_id=invoice.id,
        plan_code=plan.code,
    )
    return CallbackResult(applied=True, invoice=invoice)


async def simulate_callback(
    session: AsyncSession,
    *,
    actor: User,
    invoice_id: uuid.UUID,
    success: bool,
    adapter: InternalSimulatorAdapter | None = None,
    dispatcher: NotificationDispatcher | None = None,
    now: datetime | None = None,
) -> CallbackResult:
    """Apply a success/failure callback to a pending invoice.

    Replaying the same outcome is idempotent (``applied=False``); a conflicting
    outcome is rejected so a paid invoice cannot be flipped to failed.
    """
    assert actor.company_id is not None
    timestamp = now or datetime.now(UTC)
    payment_adapter = adapter or InternalSimulatorAdapter()
    notifier = dispatcher or CoreNotificationDispatcher(session)

    invoice = await session.scalar(
        select(Invoice)
        .where(Invoice.id == invoice_id, Invoice.company_id == actor.company_id)
        .with_for_update()
    )
    if invoice is None:
        raise NotFoundError(
            "Invoice tidak ditemukan.",
            code=INVOICE_NOT_FOUND,
            details={"invoice_id": str(invoice_id)},
        )

    desired_status = "paid" if success else "failed"
    if invoice.status != "pending":
        if invoice.status == desired_status:
            return CallbackResult(applied=False, invoice=invoice)
        raise ConflictError(
            "Invoice sudah diproses dengan hasil lain.",
            code=INVOICE_NOT_PENDING,
            details={"invoice_id": str(invoice.id), "status": invoice.status},
        )

    callback = await payment_adapter.simulate(invoice, success=success)
    return await _apply_payment_callback(
        session,
        invoice=invoice,
        callback=callback,
        dispatcher=notifier,
        timestamp=timestamp,
    )


async def handle_midtrans_webhook(
    session: AsyncSession,
    *,
    payload: Mapping[str, Any],
    adapter: MidtransSandboxAdapter | None = None,
    dispatcher: NotificationDispatcher | None = None,
    now: datetime | None = None,
) -> CallbackResult:
    """Verify and apply an incoming Midtrans Sandbox webhook idempotently."""
    timestamp = now or datetime.now(UTC)
    midtrans = adapter or get_midtrans_adapter()
    notifier = dispatcher or CoreNotificationDispatcher(session)

    callback = await midtrans.handle_callback(payload, verify_signature=True)

    invoice = await session.scalar(
        select(Invoice)
        .where(Invoice.external_reference == callback.external_reference)
        .with_for_update()
    )
    if invoice is None and callback.invoice_id is not None:
        invoice = await session.scalar(
            select(Invoice)
            .where(Invoice.id == callback.invoice_id)
            .with_for_update()
        )
    if invoice is None:
        raise NotFoundError(
            "Invoice untuk order Midtrans tidak ditemukan.",
            code=INVOICE_NOT_FOUND,
            details={"order_id": callback.external_reference},
        )

    return await _apply_payment_callback(
        session,
        invoice=invoice,
        callback=callback,
        dispatcher=notifier,
        timestamp=timestamp,
    )


async def sync_invoice_payment(
    session: AsyncSession,
    *,
    actor: User,
    invoice_id: uuid.UUID,
    adapter: MidtransSandboxAdapter | None = None,
    dispatcher: NotificationDispatcher | None = None,
    now: datetime | None = None,
) -> CallbackResult:
    """Poll Midtrans Core API status for a pending invoice (local dev without webhook tunnel)."""
    assert actor.company_id is not None
    timestamp = now or datetime.now(UTC)
    notifier = dispatcher or CoreNotificationDispatcher(session)

    invoice = await session.scalar(
        select(Invoice)
        .where(Invoice.id == invoice_id, Invoice.company_id == actor.company_id)
        .with_for_update()
    )
    if invoice is None:
        raise NotFoundError(
            "Invoice tidak ditemukan.",
            code=INVOICE_NOT_FOUND,
            details={"invoice_id": str(invoice_id)},
        )

    if invoice.status != "pending" or invoice.provider != MIDTRANS_PROVIDER:
        return CallbackResult(applied=False, invoice=invoice)
    if not invoice.external_reference:
        return CallbackResult(applied=False, invoice=invoice)

    midtrans = adapter or get_midtrans_adapter()
    raw_status = await midtrans.fetch_transaction_status(invoice.external_reference)
    if str(raw_status.get("status_code") or "") == "404":
        return CallbackResult(applied=False, invoice=invoice)

    callback = await midtrans.handle_callback(
        raw_status,
        verify_signature=False,
        invoice_id=invoice.id,
    )
    return await _apply_payment_callback(
        session,
        invoice=invoice,
        callback=callback,
        dispatcher=notifier,
        timestamp=timestamp,
    )


async def schedule_downgrade(
    session: AsyncSession,
    *,
    actor: User,
    plan_code: str,
    now: datetime | None = None,
) -> CurrentSubscription:
    """Schedule a cheaper plan for ``current_period_end`` (BR-10)."""
    assert actor.company_id is not None
    timestamp = now or datetime.now(UTC)
    subscription = await _locked_subscription(session, company_id=actor.company_id)
    current_plan = await session.get(SubscriptionPlan, subscription.plan_id)
    if current_plan is None:
        raise ConflictError(
            "Paket langganan aktif tidak ditemukan.",
            code="SUBSCRIPTION_PLAN_NOT_CONFIGURED",
        )
    target = await _plan_by_code(session, plan_code)

    if target.id == current_plan.id:
        raise ConflictError(
            f"Perusahaan sudah menggunakan paket {target.name}.",
            code=PLAN_UNCHANGED,
            details={"plan_code": target.code},
        )
    if target.price_monthly >= current_plan.price_monthly:
        raise ValidationFailedError(
            "Paket tujuan bukan downgrade.",
            code=NOT_A_DOWNGRADE,
            details={"current_plan": current_plan.code, "target_plan": target.code},
        )
    if subscription.current_period_end is None:
        raise ConflictError(
            "Periode berjalan belum memiliki tanggal akhir.",
            code=BILLING_PERIOD_MISSING,
        )

    subscription.pending_downgrade_plan_id = target.id
    subscription.updated_at = timestamp
    await session.flush()
    return await current_subscription(
        session, company_id=actor.company_id, now=timestamp
    )


async def cancel(
    session: AsyncSession,
    *,
    actor: User,
    now: datetime | None = None,
) -> CurrentSubscription:
    """Stop renewal by scheduling Free at period end.

    The subscription keeps its paid entitlements until ``current_period_end``;
    the task 2.4 evaluator then applies the Free plan and evaluates Soft Lock.
    """
    assert actor.company_id is not None
    timestamp = now or datetime.now(UTC)
    subscription = await _locked_subscription(session, company_id=actor.company_id)
    current_plan = await session.get(SubscriptionPlan, subscription.plan_id)
    if current_plan is None:
        raise ConflictError(
            "Paket langganan aktif tidak ditemukan.",
            code="SUBSCRIPTION_PLAN_NOT_CONFIGURED",
        )
    free_plan = await _plan_by_code(session, FREE_PLAN_CODE)
    if current_plan.id == free_plan.id:
        raise ConflictError(
            "Paket Free tidak memiliki perpanjangan untuk dibatalkan.",
            code=PLAN_UNCHANGED,
            details={"plan_code": current_plan.code},
        )
    if subscription.current_period_end is None:
        raise ConflictError(
            "Periode berjalan belum memiliki tanggal akhir.",
            code=BILLING_PERIOD_MISSING,
        )

    subscription.pending_downgrade_plan_id = free_plan.id
    subscription.updated_at = timestamp
    await session.flush()
    return await current_subscription(
        session, company_id=actor.company_id, now=timestamp
    )


async def list_invoices(
    session: AsyncSession,
    *,
    company_id: uuid.UUID,
    limit: int,
    offset: int,
) -> tuple[list[tuple[Invoice, str]], int]:
    """Return one page of invoices plus the total row count."""
    total = await session.scalar(
        select(func.count())
        .select_from(Invoice)
        .where(Invoice.company_id == company_id)
    )
    rows = (
        await session.execute(
            select(Invoice, SubscriptionPlan.code)
            .join(SubscriptionPlan, SubscriptionPlan.id == Invoice.plan_id)
            .where(Invoice.company_id == company_id)
            .order_by(Invoice.created_at.desc(), Invoice.id.desc())
            .limit(limit)
            .offset(offset)
        )
    ).all()
    return [(invoice, plan_code) for invoice, plan_code in rows], int(total or 0)


__all__ = [
    "BILLING_PERIOD_DAYS",
    "CallbackResult",
    "CheckoutResult",
    "CurrentSubscription",
    "cancel",
    "checkout",
    "current_subscription",
    "handle_midtrans_webhook",
    "list_invoices",
    "list_plans",
    "schedule_downgrade",
    "simulate_callback",
    "sync_invoice_payment",
]
