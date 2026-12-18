import { useInfiniteQuery, useQuery } from "@tanstack/react-query";

import {
  assetListQuery,
  type AssetFilters,
} from "@/lib/asset-format";
import { listAssets } from "@/lib/asset-service";
import { listAssetCategories } from "@/lib/company-service";
import { listOffices } from "@/lib/user-service";

/** Default page size; the API caps `limit` at 100. */
export const ASSETS_PAGE_SIZE = 20;

/** Prefix shared by every asset query; add/edit mutations can invalidate it. */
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

/** Offices available to the actor (already role-scoped by the backend). */
export function useAssetOffices(companyId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ["offices", companyId ?? "none"],
    queryFn: listOffices,
    enabled: enabled && Boolean(companyId),
    staleTime: 5 * 60_000,
  });
}

/** Categories for the company; shares the module 05 cache key. */
export function useAssetCategories(companyId: string | null) {
  return useQuery({
    queryKey: ["company", companyId ?? "none", "categories"],
    queryFn: listAssetCategories,
    enabled: Boolean(companyId),
    staleTime: 5 * 60_000,
  });
}
