"""Contract-first router skeleton for ``/api/v1/assets/*`` (module 06)."""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, File, Path, Query, UploadFile

from app.core.dependencies import TenantSession, require_roles
from app.core.errors import AppError
from app.core.pagination import (
    PaginatedResponse,
    PaginationParams,
    pagination_params,
)
from app.db.models import (
    AssetCondition,
    AssetOperationalStatus,
    User,
    UserRole,
)
from app.modules.assets.schemas import (
    AssetActivityLogResponse,
    AssetCreateRequest,
    AssetDetailResponse,
    AssetPhotoResponse,
    AssetSummaryResponse,
    AssetUpdateRequest,
)
from app.modules.auth.schemas import MessageResponse

router = APIRouter(prefix="/assets", tags=["assets"])

TenantAssetActor = Annotated[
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


def _not_implemented() -> AppError:
    return AppError(
        "Endpoint manajemen aset belum diimplementasikan.",
        status_code=501,
        code="NOT_IMPLEMENTED",
    )


@router.get(
    "",
    response_model=PaginatedResponse[AssetSummaryResponse],
    summary="Daftar aset tetap perusahaan dengan filter dan pagination",
)
async def list_assets(
    _actor: TenantAssetActor,
    _session: TenantSession,
    pagination: Annotated[PaginationParams, Depends(pagination_params)],
    search: str | None = Query(default=None),
    home_office_id: UUID | None = Query(default=None),
    current_office_id: UUID | None = Query(default=None),
    category_id: UUID | None = Query(default=None),
    condition: AssetCondition | None = Query(default=None),
    operational_status: AssetOperationalStatus | None = Query(default=None),
    include_archived: bool = Query(default=False),
) -> PaginatedResponse[AssetSummaryResponse]:
    raise _not_implemented()


# Registered before `/{asset_id}` so `/by-qr/...` matches `assettrack://assets/<uuid>`.
@router.get(
    "/by-qr/{payload:path}",
    response_model=AssetDetailResponse,
    summary="Lookup detail aset berdasarkan QR payload terisolasi tenant",
)
async def get_asset_by_qr(
    payload: Annotated[str, Path(description="QR payload aset")],
    _actor: TenantAssetActor,
    _session: TenantSession,
) -> AssetDetailResponse:
    raise _not_implemented()


@router.post(
    "",
    response_model=AssetDetailResponse,
    status_code=201,
    summary="Daftarkan aset tetap baru dengan validasi kuota max_assets",
)
async def create_asset(
    payload: AssetCreateRequest,
    _actor: TenantAssetActor,
    _session: TenantSession,
) -> AssetDetailResponse:
    raise _not_implemented()


@router.get(
    "/{asset_id}",
    response_model=AssetDetailResponse,
    summary="Detail aset lengkap beserta foto dan penyusutan",
)
async def get_asset(
    asset_id: Annotated[UUID, Path(description="Asset id")],
    _actor: TenantAssetActor,
    _session: TenantSession,
) -> AssetDetailResponse:
    raise _not_implemented()


@router.patch(
    "/{asset_id}",
    response_model=AssetDetailResponse,
    summary="Perbarui atribut, kondisi, status, atau parameter finansial aset",
)
async def update_asset(
    asset_id: Annotated[UUID, Path(description="Asset id")],
    payload: AssetUpdateRequest,
    _actor: TenantAssetActor,
    _session: TenantSession,
) -> AssetDetailResponse:
    raise _not_implemented()


@router.delete(
    "/{asset_id}",
    response_model=AssetDetailResponse,
    summary="Arsipkan aset tetap (soft delete)",
)
async def archive_asset(
    asset_id: Annotated[UUID, Path(description="Asset id")],
    _actor: TenantAssetActor,
    _session: TenantSession,
) -> AssetDetailResponse:
    raise _not_implemented()


@router.get(
    "/{asset_id}/activity-logs",
    response_model=PaginatedResponse[AssetActivityLogResponse],
    summary="Riwayat aktivitas append-only satu aset",
)
async def list_asset_activity_logs(
    asset_id: Annotated[UUID, Path(description="Asset id")],
    _actor: TenantAssetActor,
    _session: TenantSession,
    pagination: Annotated[PaginationParams, Depends(pagination_params)],
) -> PaginatedResponse[AssetActivityLogResponse]:
    raise _not_implemented()


@router.post(
    "/{asset_id}/photos",
    response_model=AssetPhotoResponse,
    status_code=201,
    summary="Unggah foto aset ke penyimpanan objek (maks 5 MB, maks 5 foto)",
)
async def upload_asset_photo(
    asset_id: Annotated[UUID, Path(description="Asset id")],
    file: Annotated[UploadFile, File(...)],
    _actor: TenantAssetActor,
    _session: TenantSession,
) -> AssetPhotoResponse:
    raise _not_implemented()


@router.delete(
    "/{asset_id}/photos/{photo_id}",
    response_model=MessageResponse,
    summary="Hapus foto aset",
)
async def delete_asset_photo(
    asset_id: Annotated[UUID, Path(description="Asset id")],
    photo_id: Annotated[UUID, Path(description="Photo id")],
    _actor: TenantAssetActor,
    _session: TenantSession,
) -> MessageResponse:
    raise _not_implemented()


__all__ = ["router"]
