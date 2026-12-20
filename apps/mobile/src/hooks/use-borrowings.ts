import { useInfiniteQuery } from "@tanstack/react-query";

import {
  borrowingListQuery,
  type BorrowingTabKey,
} from "@/lib/borrowing-format";
import { listBorrowings } from "@/lib/borrowing-service";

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
