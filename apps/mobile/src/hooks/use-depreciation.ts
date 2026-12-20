import { useInfiniteQuery } from "@tanstack/react-query";

import {
  DEPRECIATION_PAGE_SIZE,
  nextSummaryOffset,
} from "@/lib/depreciation-format";
import { getDepreciationSummary } from "@/lib/depreciation-service";

/**
 * Prefix shared by every depreciation query.
 */
export const depreciationRootKey = ["depreciation"] as const;

/**
 * Tenant-scoped key so another company never reuses a cached summary.
 */
export function depreciationSummaryKey(
  companyId: string | null,
  officeId: string | null,
) {
  return [
    ...depreciationRootKey,
    companyId ?? "none",
    "summary",
    officeId ?? "all",
  ] as const;
}

/**
 * Depreciation Overview: page one carries the totals and per-office
 * breakdown; further pages append asset rows as the list scrolls.
 */
export function useDepreciationSummary(
  companyId: string | null,
  officeId: string | null = null,
  enabled = true,
) {
  return useInfiniteQuery({
    queryKey: depreciationSummaryKey(companyId, officeId),
    queryFn: ({ pageParam }) =>
      getDepreciationSummary({
        limit: DEPRECIATION_PAGE_SIZE,
        offset: pageParam,
        officeId,
      }),

    initialPageParam: 0,
    getNextPageParam: (_lastPage, allPages) => nextSummaryOffset(allPages),
    enabled: enabled && Boolean(companyId),
  });
}
