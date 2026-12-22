"""``/api/v1/subscriptions`` endpoints (module 04, task 2.3)."""

from __future__ import annotations

from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_bypass_rls_db
from app.core.dependencies import CurrentUser, TenantSession, require_roles
from app.core.pagination import PaginationParams, pagination_params
from app.db.models import SubscriptionPlan, User, UserRole
from app.modules.subscriptions import service
from app.modules.subscriptions.schemas import (
    CheckoutRequest,
    CheckoutResponse,
    CheckoutSessionResponse,
    DowngradeRequest,
    InvoiceListResponse,
    InvoiceResponse,
    MidtransWebhookResponse,
    PlanResponse,
    SimulateCallbackRequest,
    SimulateCallbackResponse,
    SubscriptionStateResponse,
    SyncPaymentResponse,
)

router = APIRouter(prefix="/subscriptions", tags=["subscriptions"])

# Upgrades, downgrades, cancellation, and payment simulation are owner-only;
# company_admin (and other tenant roles) keep read access (spec requirement).
ManageSubscription = Annotated[
    User, Depends(require_roles(UserRole.COMPANY_OWNER))
]
ReadSubscription = Annotated[
    User,
    Depends(
        require_roles(
            UserRole.COMPANY_OWNER,
            UserRole.COMPANY_ADMIN,
            UserRole.OFFICE_ADMIN,
            UserRole.INVENTORY_MANAGER,
        )
    ),
]
ReadBilling = Annotated[
    User,
    Depends(require_roles(UserRole.COMPANY_OWNER, UserRole.COMPANY_ADMIN)),
]


def _state(
    current: service.CurrentSubscription,
) -> SubscriptionStateResponse:
    return SubscriptionStateResponse.from_snapshot(
        current.snapshot,
        pending_downgrade_plan=current.pending_downgrade_plan,
    )


@router.get(
    "/plans",
    response_model=list[PlanResponse],
    summary="Daftar 3 tier paket beserta fitur dan limit",
)
async def list_plans(
    _actor: CurrentUser,
    session: TenantSession,
) -> list[PlanResponse]:
    plans = await service.list_plans(session)
    return [PlanResponse.model_validate(plan) for plan in plans]


@router.get(
    "/current",
    response_model=SubscriptionStateResponse,
    summary="Paket aktif, pemakaian kuota, dan status Soft Lock",
)
async def current_subscription(
    actor: ReadSubscription,
    session: TenantSession,
) -> SubscriptionStateResponse:
    assert actor.company_id is not None
    current = await service.current_subscription(
        session, company_id=actor.company_id
    )
    return _state(current)


@router.post(
    "/checkout",
    response_model=CheckoutResponse,
    status_code=201,
    summary="Terbitkan invoice pending untuk upgrade paket",
)
async def checkout(
    payload: CheckoutRequest,
    actor: ManageSubscription,
    session: TenantSession,
) -> CheckoutResponse:
    result = await service.checkout(session, actor=actor, plan_code=payload.plan_code)
    return CheckoutResponse(
        invoice=InvoiceResponse.from_invoice(result.invoice, plan_code=payload.plan_code),
        checkout=CheckoutSessionResponse.from_session(result.checkout),
    )


@router.post(
    "/simulate-callback",
    response_model=SimulateCallbackResponse,
    summary="Eksekusi callback sukses/gagal simulator",
)
async def simulate_callback(
    payload: SimulateCallbackRequest,
    actor: ManageSubscription,
    session: TenantSession,
) -> SimulateCallbackResponse:
    result = await service.simulate_callback(
        session,
        actor=actor,
        invoice_id=payload.invoice_id,
        success=payload.outcome == "success",
    )
    plan = await session.get(SubscriptionPlan, result.invoice.plan_id)
    current = await service.current_subscription(
        session, company_id=actor.company_id
    )
    return SimulateCallbackResponse(
        applied=result.applied,
        invoice=InvoiceResponse.from_invoice(
            result.invoice, plan_code=plan.code if plan is not None else ""
        ),
        subscription=_state(current),
    )


@router.post(
    "/webhooks/midtrans",
    response_model=MidtransWebhookResponse,
    summary="Webhook publik Midtrans Sandbox terverifikasi signature SHA-512",
)
async def midtrans_webhook(
    payload: dict[str, Any],
    session: Annotated[AsyncSession, Depends(get_bypass_rls_db)],
) -> MidtransWebhookResponse:
    result = await service.handle_midtrans_webhook(session, payload=payload)
    return MidtransWebhookResponse(
        received=True,
        applied=result.applied,
        invoice_id=result.invoice.id,
        status=result.invoice.status,
    )


@router.post(
    "/invoices/{invoice_id}/sync-payment",
    response_model=SyncPaymentResponse,
    summary="Sinkronisasi status pembayaran Midtrans untuk invoice pending",
)
async def sync_payment(
    invoice_id: UUID,
    actor: ManageSubscription,
    session: TenantSession,
) -> SyncPaymentResponse:
    result = await service.sync_invoice_payment(
        session, actor=actor, invoice_id=invoice_id
    )
    plan = await session.get(SubscriptionPlan, result.invoice.plan_id)
    assert actor.company_id is not None
    current = await service.current_subscription(
        session, company_id=actor.company_id
    )
    return SyncPaymentResponse(
        applied=result.applied,
        invoice=InvoiceResponse.from_invoice(
            result.invoice, plan_code=plan.code if plan is not None else ""
        ),
        subscription=_state(current),
    )


@router.post(
    "/downgrade",
    response_model=SubscriptionStateResponse,
    summary="Jadwalkan downgrade pada akhir periode berjalan",
)
async def downgrade(
    payload: DowngradeRequest,
    actor: ManageSubscription,
    session: TenantSession,
) -> SubscriptionStateResponse:
    current = await service.schedule_downgrade(
        session, actor=actor, plan_code=payload.plan_code
    )
    return _state(current)


@router.post(
    "/cancel",
    response_model=SubscriptionStateResponse,
    summary="Batalkan perpanjangan; paket tetap aktif sampai akhir periode",
)
async def cancel(
    actor: ManageSubscription,
    session: TenantSession,
) -> SubscriptionStateResponse:
    current = await service.cancel(session, actor=actor)
    return _state(current)


@router.get(
    "/invoices",
    response_model=InvoiceListResponse,
    summary="Riwayat invoice perusahaan dengan pagination",
)
async def list_invoices(
    actor: ReadBilling,
    session: TenantSession,
    pagination: Annotated[PaginationParams, Depends(pagination_params)],
) -> InvoiceListResponse:
    assert actor.company_id is not None
    rows, total = await service.list_invoices(
        session,
        company_id=actor.company_id,
        limit=pagination.limit,
        offset=pagination.offset,
    )
    return InvoiceListResponse(
        items=[
            InvoiceResponse.from_invoice(invoice, plan_code=plan_code)
            for invoice, plan_code in rows
        ],
        total=total,
        limit=pagination.limit,
        offset=pagination.offset,
    )


__all__ = ["router"]
