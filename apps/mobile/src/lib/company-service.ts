/** Company profile and asset-category API calls. */

import { api } from "./api";
import type {
  AssetCategoryCreateRequest,
  AssetCategoryResponse,
  AssetCategoryUpdateRequest,
  CompanyResponse,
  CompanyUpdateRequest,
} from "./api";

export function getCompanyProfile(): Promise<CompanyResponse> {
  return api.company.getProfile();
}

export function updateCompanyProfile(
  body: CompanyUpdateRequest,
): Promise<CompanyResponse> {
  return api.company.updateProfile(body);
}

export function listAssetCategories(): Promise<AssetCategoryResponse[]> {
  return api.company.categories.list();
}

export function createAssetCategory(
  body: AssetCategoryCreateRequest,
): Promise<AssetCategoryResponse> {
  return api.company.categories.create(body);
}

export function updateAssetCategory(
  categoryId: string,
  body: AssetCategoryUpdateRequest,
): Promise<AssetCategoryResponse> {
  return api.company.categories.update(categoryId, body);
}

export function deleteAssetCategory(categoryId: string): Promise<AssetCategoryResponse> {
  return api.company.categories.delete(categoryId);
}
