import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { listAssets } from "@/lib/asset-service";
import {
  borrowingListQuery,
  type BorrowingTabKey,
} from "@/lib/borrowing-format";
import { createBorrowing, listBorrowings } from "@/lib/borrowing-service";

import { assetsRootKey } from "./use-assets";

/** Default page size for Borrowing List pagination. */
export const BORROWINGS_PAGE_SIZE = 20;

/** Root prefix shared by all borrowing queries so mutations can invalidate cleanly. */
export const borrowingsRootKey = ["borrowings"] as const;

export function borrowingsListKey(
  companyId: string | null,
  tab: BorrowingTabKey,
  search: string,
) {
  return [
    ...borrowingsRootKey,
    companyId ?? "none",
    "list",
    tab,
    search.trim(),
  ] as const;
}

export function borrowableAssetsKey(
  companyId: string | null,
  sourceOfficeId: string | null,
) {
  return [
    ...assetsRootKey,
    companyId ?? "none",
    "borrowable",
    sourceOfficeId ?? "none",
  ] as const;
}

/**
 * Infinite borrowing list query scoped by tenant `companyId`, active tab, and
 * search text so switching companies never reuses another tenant's cache.
 */
export function useBorrowingList(
  companyId: string | null,
  tab: BorrowingTabKey,
  search: string,
  enabled = true,
) {
  return useInfiniteQuery({
    queryKey: borrowingsListKey(companyId, tab, search),
    queryFn: ({ pageParam }) =>
      listBorrowings(borrowingListQuery(tab, search, pageParam, BORROWINGS_PAGE_SIZE)),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => {
      const nextOffset = lastPage.offset + lastPage.items.length;
      return nextOffset < lastPage.total ? nextOffset : undefined;
    },
    enabled: enabled && Boolean(companyId),
  });
}

/**
 * Available + Good assets owned by the selected `source_office_id` for the
 * multi-select picker in Create Borrowing Request.
 */
export function useBorrowableAssets(
  companyId: string | null,
  sourceOfficeId: string | null,
  enabled = true,
) {
  return useQuery({
    queryKey: borrowableAssetsKey(companyId, sourceOfficeId),
    queryFn: () =>
      listAssets({
        home_office_id: sourceOfficeId as string,
        condition: "good",
        operational_status: "available",
        limit: 100,
        offset: 0,
      }),
    enabled: enabled && Boolean(companyId && sourceOfficeId),
  });
}

/** Submit a multi-asset borrowing request and invalidate list caches. */
export function useCreateBorrowing() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createBorrowing,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: borrowingsRootKey });
      void queryClient.invalidateQueries({ queryKey: assetsRootKey });
    },
  });
}
