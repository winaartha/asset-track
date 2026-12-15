"""Contract-first router skeleton for ``/api/v1/super-admin/*`` (module 04, task 3.1)."""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Path, Query

from app.core.dependencies import require_roles
from app.core.errors import AppError
from app.core.pagination import (
    PaginatedResponse,
    PaginationParams,
    pagination_params,
)
from app.db.models import User, UserRole
from app.modules.subscriptions.schemas import PlanResponse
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


def _not_implemented() -> AppError:
    return AppError(
        "Endpoint super-admin belum diimplementasikan.",
        status_code=501,
        code="NOT_IMPLEMENTED",
    )


@router.get(
    "/companies",
    response_model=PaginatedResponse[SuperAdminCompanySummary],
    summary="Daftar perusahaan tenant dan status langganannya",
)
async def list_companies(
    _actor: SuperAdminActor,
    pagination: Annotated[PaginationParams, Depends(pagination_params)],
    search: str | None = Query(default=None),
    status: CompanyStatus | None = Query(default=None),
    plan_code: str | None = Query(default=None),
) -> PaginatedResponse[SuperAdminCompanySummary]:
    raise _not_implemented()


@router.get(
    "/companies/{company_id}",
    response_model=SuperAdminCompanyDetailResponse,
    summary="Detail metadata langganan perusahaan tenant",
)
async def get_company_detail(
    company_id: Annotated[UUID, Path(description="Company id")],
    _actor: SuperAdminActor,
) -> SuperAdminCompanyDetailResponse:
    raise _not_implemented()


@router.patch(
    "/companies/{company_id}/status",
    response_model=SuperAdminCompanySummary,
    summary="Aktifkan atau suspend perusahaan tenant",
)
async def update_company_status(
    company_id: Annotated[UUID, Path(description="Company id")],
    payload: SuperAdminCompanyStatusRequest,
    _actor: SuperAdminActor,
) -> SuperAdminCompanySummary:
    raise _not_implemented()


@router.patch(
    "/companies/{company_id}/subscription",
    response_model=SuperAdminCompanyDetailResponse,
    summary="Override paket atau status langganan perusahaan",
)
async def override_company_subscription(
    company_id: Annotated[UUID, Path(description="Company id")],
    payload: SuperAdminSubscriptionOverrideRequest,
    _actor: SuperAdminActor,
) -> SuperAdminCompanyDetailResponse:
    raise _not_implemented()


@router.post(
    "/companies/{company_id}/simulate-billing",
    response_model=SuperAdminCompanyDetailResponse,
    summary="Simulasi jatuh tempo dan grace period langganan untuk testing",
)
async def simulate_company_billing(
    company_id: Annotated[UUID, Path(description="Company id")],
    payload: SuperAdminBillingSimulationRequest,
    _actor: SuperAdminActor,
) -> SuperAdminCompanyDetailResponse:
    raise _not_implemented()


@router.get(
    "/plans",
    response_model=list[PlanResponse],
    summary="Daftar seluruh konfigurasi paket langganan",
)
async def list_plans(_actor: SuperAdminActor) -> list[PlanResponse]:
    raise _not_implemented()


@router.patch(
    "/plans/{plan_id}",
    response_model=PlanResponse,
    summary="Perbarui konfigurasi limit dan fitur paket langganan",
)
async def update_plan(
    plan_id: Annotated[UUID, Path(description="Subscription plan id")],
    payload: SuperAdminPlanUpdateRequest,
    _actor: SuperAdminActor,
) -> PlanResponse:
    raise _not_implemented()


__all__ = ["router"]
