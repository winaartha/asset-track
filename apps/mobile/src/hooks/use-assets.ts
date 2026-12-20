import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import type { AssetUpdateRequest } from "@/lib/api";
import { assetListQuery, type AssetFilters } from "@/lib/asset-format";
import {
  createAsset,
  getAsset,
  getAssetByQr,
  listAssets,
  updateAsset,
} from "@/lib/asset-service";
import { listAssetCategories } from "@/lib/company-service";
import { listOffices } from "@/lib/user-service";

import { subscriptionRootKey } from "./use-subscription";

/**
 * Default page size; the API caps `limit` at 100.
 */
export const ASSETS_PAGE_SIZE = 20;

/**
 * Prefix shared by every asset query; add/edit mutations can invalidate it.
 */
export const assetsRootKey = ["assets"] as const;

export function assetsListKey(companyId: string | null, filters: AssetFilters) {
  return [
    ...assetsRootKey,
    companyId ?? "none",
    "list",
    filters.search.trim(),
    filters.homeOfficeId ?? "",
    filters.categoryId ?? "",
    filters.condition ?? "",
    filters.status ?? "",
  ] as const;
}

/**
 * Detail cache key; scoped by tenant and asset so another company never reuses it.
 */
export function assetDetailKey(
  companyId: string | null,
  assetId: string | null,
) {
  return [
    ...assetsRootKey,
    companyId ?? "none",
    "detail",
    assetId ?? "none",
  ] as const;
}

/**
 * Infinite asset registry query for the active tenant and filters.
 *
 * Identity belongs in the key so switching companies (or a different user on
 * the same device) never reuses another tenant's cached pages.
 */
export function useAssetList(
  companyId: string | null,
  filters: AssetFilters,
  enabled = true,
) {
  return useInfiniteQuery({
    queryKey: assetsListKey(companyId, filters),
    queryFn: ({ pageParam }) =>
      listAssets(assetListQuery(filters, pageParam, ASSETS_PAGE_SIZE)),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => {
      const nextOffset = lastPage.offset + lastPage.items.length;
      return nextOffset < lastPage.total ? nextOffset : undefined;
    },
    enabled: enabled && Boolean(companyId),
  });
}

/**
 * Full detail (photos + depreciation) for the Add/Edit form.
 */
export function useAssetDetail(
  companyId: string | null,
  assetId: string | null,
) {
  return useQuery({
    queryKey: assetDetailKey(companyId, assetId),
    queryFn: () => getAsset(assetId as string),
    enabled: Boolean(companyId && assetId),
  });
}

/**
 * Create an asset. A successful create changes quota usage and the list, so
 * both caches are invalidated even before photo uploads finish.
 */
export function useCreateAsset() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createAsset,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: assetsRootKey });
      void queryClient.invalidateQueries({ queryKey: subscriptionRootKey });
    },
  });
}

/**
 * Update an asset and seed the detail cache with the returned record.
 */
export function useUpdateAsset(
  companyId: string | null,
  assetId: string | null,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: AssetUpdateRequest) =>
      updateAsset(assetId as string, body),
    onSuccess: (asset) => {
      queryClient.setQueryData(assetDetailKey(companyId, asset.id), asset);
      void queryClient.invalidateQueries({ queryKey: assetsRootKey });
      void queryClient.invalidateQueries({ queryKey: subscriptionRootKey });
    },
  });
}

/**
 * Resolve a scanned QR label to the asset detail (module 06, task 3.4).
 *
 * A mutation, not a query: every scan is a one-off action that must not be
 * cached or retried by key. A hit seeds the detail cache so Asset Detail opens
 * without a second request.
 */
export function useAssetQrLookup(companyId: string | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: getAssetByQr,
    onSuccess: (asset) => {
      queryClient.setQueryData(assetDetailKey(companyId, asset.id), asset);
    },
  });
}

/**
 * Offices available to the actor (already role-scoped by the backend).
 */
export function useAssetOffices(companyId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ["offices", companyId ?? "none"],
    queryFn: listOffices,
    enabled: enabled && Boolean(companyId),
    staleTime: 5 * 60_000,
  });
}

/**
 * Categories for the company; shares the module 05 cache key.
 */
export function useAssetCategories(companyId: string | null) {
  return useQuery({
    queryKey: ["company", companyId ?? "none", "categories"],
    queryFn: listAssetCategories,
    enabled: Boolean(companyId),
    staleTime: 5 * 60_000,
  });
}
