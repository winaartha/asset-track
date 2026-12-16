"""``/api/v1/super-admin/*`` platform console (module 04, task 3.1).

Only platform ``super_admin`` accounts may call these routes; every tenant role
receives ``403 ROLE_FORBIDDEN`` from :func:`require_roles`. The handlers use the
audited cross-tenant session because an operator works above the tenant RLS
boundary, and they never expose operational tenant data (assets, borrowings,
employees) — just company metadata, subscription state, and invoices.
"""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, Path, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_bypass_rls_db
from app.core.dependencies import require_roles
from app.core.email import EmailAdapter, get_email_adapter
from app.core.pagination import (
    PaginatedResponse,
    PaginationParams,
    pagination_params,
)
from app.db.models import User, UserRole
from app.modules.subscriptions.schemas import PlanResponse
from app.modules.super_admin import service
from app.modules.super_admin.schemas import (
    CompanyStatus,
    SuperAdminBillingSimulationRequest,
    SuperAdminCompanyDetailResponse,
    SuperAdminCompanyStatusRequest,
    SuperAdminCompanySummary,
    SuperAdminPlanUpdateRequest,
    SuperAdminSubscriptionOverrideRequest,
)

router = APIRouter(prefix="/super-admin", tags=["super-admin"])

SuperAdminActor = Annotated[User, Depends(require_roles(UserRole.SUPER_ADMIN))]

# Audited cross-tenant session: the console deliberately sits above tenant RLS.
PlatformSession = Annotated[AsyncSession, Depends(get_bypass_rls_db)]
EmailDep = Annotated[EmailAdapter, Depends(get_email_adapter)]


@router.get(
    "/companies",
    response_model=PaginatedResponse[SuperAdminCompanySummary],
    summary="Daftar perusahaan tenant dan status langganannya",
)
async def list_companies(
    _actor: SuperAdminActor,
    session: PlatformSession,
    pagination: Annotated[PaginationParams, Depends(pagination_params)],
    search: str | None = Query(default=None),
    status: CompanyStatus | None = Query(default=None),
    plan_code: str | None = Query(default=None),
) -> PaginatedResponse[SuperAdminCompanySummary]:
    rows, total = await service.list_companies(
        session,
        limit=pagination.limit,
        offset=pagination.offset,
        search=search,
        status=status,
        plan_code=plan_code,
    )
    return PaginatedResponse[SuperAdminCompanySummary](
        items=[service.summarize(row) for row in rows],
        total=total,
        limit=pagination.limit,
        offset=pagination.offset,
    )


@router.get(
    "/companies/{company_id}",
    response_model=SuperAdminCompanyDetailResponse,
    summary="Detail metadata langganan perusahaan tenant",
)
async def get_company_detail(
    company_id: Annotated[UUID, Path(description="Company id")],
    _actor: SuperAdminActor,
    session: PlatformSession,
) -> SuperAdminCompanyDetailResponse:
    return await service.get_company_detail(session, company_id=company_id)


@router.patch(
    "/companies/{company_id}/status",
    response_model=SuperAdminCompanySummary,
    summary="Aktifkan atau suspend perusahaan tenant",
)
async def update_company_status(
    company_id: Annotated[UUID, Path(description="Company id")],
    payload: SuperAdminCompanyStatusRequest,
    _actor: SuperAdminActor,
    session: PlatformSession,
) -> SuperAdminCompanySummary:
    return await service.update_company_status(
        session, company_id=company_id, status=payload.status
    )


@router.patch(
    "/companies/{company_id}/subscription",
    response_model=SuperAdminCompanyDetailResponse,
    summary="Override paket atau status langganan perusahaan",
)
async def override_company_subscription(
    company_id: Annotated[UUID, Path(description="Company id")],
    payload: SuperAdminSubscriptionOverrideRequest,
    _actor: SuperAdminActor,
    session: PlatformSession,
    background_tasks: BackgroundTasks,
    email: EmailDep,
) -> SuperAdminCompanyDetailResponse:
    return await service.override_subscription(
        session,
        company_id=company_id,
        payload=payload,
        email=email,
        background_tasks=background_tasks,
    )


@router.post(
    "/companies/{company_id}/simulate-billing",
    response_model=SuperAdminCompanyDetailResponse,
    summary="Simulasi jatuh tempo dan grace period langganan untuk testing",
)
async def simulate_company_billing(
    company_id: Annotated[UUID, Path(description="Company id")],
    payload: SuperAdminBillingSimulationRequest,
    _actor: SuperAdminActor,
    session: PlatformSession,
    background_tasks: BackgroundTasks,
    email: EmailDep,
) -> SuperAdminCompanyDetailResponse:
    return await service.simulate_billing(
        session,
        company_id=company_id,
        payload=payload,
        email=email,
        background_tasks=background_tasks,
    )


@router.get(
    "/plans",
    response_model=list[PlanResponse],
    summary="Daftar seluruh konfigurasi paket langganan",
)
async def list_plans(
    _actor: SuperAdminActor,
    session: PlatformSession,
) -> list[PlanResponse]:
    plans = await service.list_plans(session)
    return [PlanResponse.model_validate(plan) for plan in plans]


@router.patch(
    "/plans/{plan_id}",
    response_model=PlanResponse,
    summary="Perbarui konfigurasi limit dan fitur paket langganan",
)
async def update_plan(
    plan_id: Annotated[UUID, Path(description="Subscription plan id")],
    payload: SuperAdminPlanUpdateRequest,
    _actor: SuperAdminActor,
    session: PlatformSession,
) -> PlanResponse:
    plan = await service.update_plan(session, plan_id=plan_id, payload=payload)
    return PlanResponse.model_validate(plan)


__all__ = ["router"]
