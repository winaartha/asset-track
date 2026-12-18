"""Company profile and category API routes."""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Path

from app.core.dependencies import TenantSession, require_roles
from app.db.models import User, UserRole
from app.modules.companies import service
from app.modules.companies.schemas import (
    AssetCategoryCreateRequest,
    AssetCategoryResponse,
    AssetCategoryUpdateRequest,
    CompanyResponse,
    CompanyUpdateRequest,
)

router = APIRouter(prefix="/company", tags=["company"])

ManageCompany = Annotated[
    User,
    Depends(
        require_roles(
            UserRole.COMPANY_OWNER,
            UserRole.COMPANY_ADMIN,
        )
    ),
]

# Category names are reference data for every tenant role's asset list/form;
# only mutations remain restricted to company-level managers.
ReadCompanyCategories = Annotated[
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


@router.get("", response_model=CompanyResponse)
async def get_company(
    actor: ManageCompany,
    session: TenantSession,
) -> CompanyResponse:
    assert actor.company_id is not None
    company = await service.get_company(session, company_id=actor.company_id)
    return CompanyResponse.model_validate(company)


@router.patch("", response_model=CompanyResponse)
async def update_company(
    payload: CompanyUpdateRequest,
    actor: ManageCompany,
    session: TenantSession,
) -> CompanyResponse:
    assert actor.company_id is not None
    company = await service.update_company(
        session,
        company_id=actor.company_id,
        name=payload.name,
        phone=payload.phone,
        address=payload.address,
    )
    return CompanyResponse.model_validate(company)


@router.get("/categories", response_model=list[AssetCategoryResponse])
async def list_categories(
    actor: ReadCompanyCategories,
    session: TenantSession,
) -> list[AssetCategoryResponse]:
    assert actor.company_id is not None
    categories = await service.list_categories(
        session,
        company_id=actor.company_id,
    )
    return [
        AssetCategoryResponse.model_validate(category)
        for category in categories
    ]


@router.post(
    "/categories",
    response_model=AssetCategoryResponse,
    status_code=201,
)
async def create_category(
    payload: AssetCategoryCreateRequest,
    actor: ManageCompany,
    session: TenantSession,
) -> AssetCategoryResponse:
    assert actor.company_id is not None
    category = await service.create_category(
        session,
        company_id=actor.company_id,
        name=payload.name,
        description=payload.description,
    )
    return AssetCategoryResponse.model_validate(category)


@router.patch(
    "/categories/{category_id}",
    response_model=AssetCategoryResponse,
)
async def update_category(
    category_id: Annotated[UUID, Path(description="Category id")],
    payload: AssetCategoryUpdateRequest,
    actor: ManageCompany,
    session: TenantSession,
) -> AssetCategoryResponse:
    assert actor.company_id is not None
    category = await service.update_category(
        session,
        company_id=actor.company_id,
        category_id=category_id,
        name=payload.name,
        description=payload.description,
        is_active=payload.is_active,
    )
    return AssetCategoryResponse.model_validate(category)


@router.delete(
    "/categories/{category_id}",
    response_model=AssetCategoryResponse,
)
async def delete_category(
    category_id: Annotated[UUID, Path(description="Category id")],
    actor: ManageCompany,
    session: TenantSession,
) -> AssetCategoryResponse:
    assert actor.company_id is not None
    category = await service.delete_category(
        session,
        company_id=actor.company_id,
        category_id=category_id,
    )
    return AssetCategoryResponse.model_validate(category)


__all__ = ["router"]
