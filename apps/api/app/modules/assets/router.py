"""Asset registry and QR routes for ``/api/v1/assets/*`` (module 06)."""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, File, Path, Query, UploadFile

from app.core.dependencies import TenantSession, require_roles
from app.core.pagination import (
    PaginatedResponse,
    PaginationParams,
    pagination_params,
)
from app.core.storage import S3Storage, get_storage
from app.db.models import (
    AssetCondition,
    AssetOperationalStatus,
    User,
    UserRole,
)
from app.modules.assets import service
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

StorageDep = Annotated[S3Storage, Depends(get_storage)]


@router.get(
    "",
    response_model=PaginatedResponse[AssetSummaryResponse],
    summary="Daftar aset tetap perusahaan dengan filter dan pagination",
)
async def list_assets(
    actor: TenantAssetActor,
    session: TenantSession,
    storage: StorageDep,
    pagination: Annotated[PaginationParams, Depends(pagination_params)],
    search: str | None = Query(default=None),
    home_office_id: UUID | None = Query(default=None),
    current_office_id: UUID | None = Query(default=None),
    category_id: UUID | None = Query(default=None),
    condition: AssetCondition | None = Query(default=None),
    operational_status: AssetOperationalStatus | None = Query(default=None),
    include_archived: bool = Query(default=False),
) -> PaginatedResponse[AssetSummaryResponse]:
    items, total = await service.list_assets(
        session,
        actor=actor,
        storage=storage,
        limit=pagination.limit,
        offset=pagination.offset,
        search=search,
        home_office_id=home_office_id,
        current_office_id=current_office_id,
        category_id=category_id,
        condition=condition,
        operational_status=operational_status,
        include_archived=include_archived,
    )
    return PaginatedResponse[AssetSummaryResponse](
        items=items,
        total=total,
        limit=pagination.limit,
        offset=pagination.offset,
    )


# Registered before `/{asset_id}` so `/by-qr/...` matches `assettrack://assets/<uuid>`.
@router.get(
    "/by-qr/{payload:path}",
    response_model=AssetDetailResponse,
    summary="Lookup detail aset berdasarkan QR payload terisolasi tenant",
)
async def get_asset_by_qr(
    payload: Annotated[
        str,
        Path(
            description=(
                "QR payload aset `assettrack://assets/<uuid>` (mentah atau URL-encoded). "
                "Payload tidak dikenal, aset terarsip, atau milik perusahaan lain → 404."
            ),
        ),
    ],
    actor: TenantAssetActor,
    session: TenantSession,
    storage: StorageDep,
) -> AssetDetailResponse:
    return await service.get_asset_by_qr(
        session,
        actor=actor,
        payload=payload,
        storage=storage,
    )


@router.post(
    "",
    response_model=AssetDetailResponse,
    status_code=201,
    summary="Daftarkan aset tetap baru dengan validasi kuota max_assets",
)
async def create_asset(
    payload: AssetCreateRequest,
    actor: TenantAssetActor,
    session: TenantSession,
) -> AssetDetailResponse:
    return await service.create_asset(session, actor=actor, payload=payload)


@router.get(
    "/{asset_id}",
    response_model=AssetDetailResponse,
    summary="Detail aset lengkap beserta foto dan penyusutan",
)
async def get_asset(
    asset_id: Annotated[UUID, Path(description="Asset id")],
    actor: TenantAssetActor,
    session: TenantSession,
    storage: StorageDep,
) -> AssetDetailResponse:
    return await service.get_asset(
        session,
        actor=actor,
        asset_id=asset_id,
        storage=storage,
    )


@router.patch(
    "/{asset_id}",
    response_model=AssetDetailResponse,
    summary="Perbarui atribut, kondisi, status, atau parameter finansial aset",
)
async def update_asset(
    asset_id: Annotated[UUID, Path(description="Asset id")],
    payload: AssetUpdateRequest,
    actor: TenantAssetActor,
    session: TenantSession,
    storage: StorageDep,
) -> AssetDetailResponse:
    return await service.update_asset(
        session,
        actor=actor,
        asset_id=asset_id,
        storage=storage,
        payload=payload,
    )


@router.delete(
    "/{asset_id}",
    response_model=AssetDetailResponse,
    summary="Arsipkan aset tetap (soft delete)",
)
async def archive_asset(
    asset_id: Annotated[UUID, Path(description="Asset id")],
    actor: TenantAssetActor,
    session: TenantSession,
    storage: StorageDep,
) -> AssetDetailResponse:
    return await service.archive_asset(
        session,
        actor=actor,
        asset_id=asset_id,
        storage=storage,
    )


@router.get(
    "/{asset_id}/activity-logs",
    response_model=PaginatedResponse[AssetActivityLogResponse],
    summary="Riwayat aktivitas append-only satu aset",
)
async def list_asset_activity_logs(
    asset_id: Annotated[UUID, Path(description="Asset id")],
    actor: TenantAssetActor,
    session: TenantSession,
    pagination: Annotated[PaginationParams, Depends(pagination_params)],
) -> PaginatedResponse[AssetActivityLogResponse]:
    items, total = await service.list_asset_activity_logs(
        session,
        actor=actor,
        asset_id=asset_id,
        limit=pagination.limit,
        offset=pagination.offset,
    )
    return PaginatedResponse[AssetActivityLogResponse](
        items=items,
        total=total,
        limit=pagination.limit,
        offset=pagination.offset,
    )


@router.post(
    "/{asset_id}/photos",
    response_model=AssetPhotoResponse,
    status_code=201,
    summary="Unggah foto aset ke penyimpanan objek (maks 5 MB, maks 5 foto)",
)
async def upload_asset_photo(
    asset_id: Annotated[UUID, Path(description="Asset id")],
    file: Annotated[UploadFile, File(...)],
    actor: TenantAssetActor,
    session: TenantSession,
    storage: StorageDep,
) -> AssetPhotoResponse:
    # Read one byte past the limit so oversized uploads are rejected without
    # buffering an arbitrarily large body.
    data = await file.read(service.PHOTO_MAX_BYTES + 1)
    return await service.add_asset_photo(
        session,
        actor=actor,
        asset_id=asset_id,
        storage=storage,
        data=data,
    )


@router.delete(
    "/{asset_id}/photos/{photo_id}",
    response_model=MessageResponse,
    summary="Hapus foto aset",
)
async def delete_asset_photo(
    asset_id: Annotated[UUID, Path(description="Asset id")],
    photo_id: Annotated[UUID, Path(description="Photo id")],
    actor: TenantAssetActor,
    session: TenantSession,
    storage: StorageDep,
) -> MessageResponse:
    await service.delete_asset_photo(
        session,
        actor=actor,
        asset_id=asset_id,
        photo_id=photo_id,
        storage=storage,
    )
    return MessageResponse(message="Foto aset berhasil dihapus.")


__all__ = ["router"]
