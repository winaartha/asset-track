/**
 * Asset registry API calls (module 06, tasks 3.1–3.2 and 3.4).
 *
 * Screens deal with `ApiError`; this module keeps the generated DTOs and the
 * paginated envelope out of the UI code.
 */

import { api } from "./api";
import type {
  AssetCreateRequest,
  AssetDetailResponse,
  AssetListQuery,
  AssetPhotoResponse,
  AssetUpdateRequest,
  MessageResponse,
  PaginatedAssetActivityLog,
  PaginatedAssetSummary,
} from "./api";
import { buildAssetPhotoFormData, type AssetPhotoUpload } from "./asset-form";

export function listAssets(query: AssetListQuery): Promise<PaginatedAssetSummary> {
  return api.assets.list(query);
}

export function getAsset(assetId: string): Promise<AssetDetailResponse> {
  return api.assets.get(assetId);
}

/**
 * `GET /api/v1/assets/by-qr/{payload}` for a scanned label (module 06, task 3.4).
 * The client URL-encodes the payload; the API answers `404` outside the tenant.
 */
export function getAssetByQr(payload: string): Promise<AssetDetailResponse> {
  return api.assets.byQr(payload);
}

export function createAsset(
  body: AssetCreateRequest,
): Promise<AssetDetailResponse> {
  return api.assets.create(body);
}

export function updateAsset(
  assetId: string,
  body: AssetUpdateRequest,
): Promise<AssetDetailResponse> {
  return api.assets.update(assetId, body);
}

/** Soft-archive an asset (idempotent; borrowed assets are rejected by the API). */
export function archiveAsset(assetId: string): Promise<AssetDetailResponse> {
  return api.assets.archive(assetId);
}

/** Newest-first append-only activity history for one asset. */
export function listAssetActivityLogs(
  assetId: string,
  query: { limit: number; offset: number },
): Promise<PaginatedAssetActivityLog> {
  return api.assets.listActivityLogs(assetId, query);
}

/** Upload one validated JPEG/PNG/WebP file under the API's `file` field. */
export function uploadAssetPhoto(
  assetId: string,
  photo: AssetPhotoUpload,
): Promise<AssetPhotoResponse> {
  return api.assets.uploadPhoto(assetId, buildAssetPhotoFormData(photo));
}

export function deleteAssetPhoto(
  assetId: string,
  photoId: string,
): Promise<MessageResponse> {
  return api.assets.deletePhoto(assetId, photoId);
}
