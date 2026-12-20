import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";

import type {
  BorrowingDetailResponse,
  BorrowingExtensionCreateRequest,
  BorrowingExtensionDecisionRequest,
  BorrowingReceiveRequest,
  BorrowingReturnConfirmRequest,
  BorrowingReturnRequest,
} from "@/lib/api";
import {
  borrowingListQuery,
  type BorrowingListFilters,
} from "@/lib/borrowing-format";
import {
  approveBorrowing,
  cancelBorrowing,
  confirmBorrowingReceive,
  confirmBorrowingReturn,
  createBorrowing,
  decideBorrowingExtension,
  getBorrowing,
  listBorrowings,
  markBorrowingReady,
  rejectBorrowing,
  requestBorrowingExtension,
  requestBorrowingReturn,
} from "@/lib/borrowing-service";

import { assetsRootKey } from "./use-assets";

/**
 * Default page size; the API caps `limit` at 100.
 */
export const BORROWINGS_PAGE_SIZE = 20;

/**
 * Prefix shared by every borrowing query; workflow mutations invalidate it.
 */
export const borrowingsRootKey = ["borrowings"] as const;

export function borrowingsListKey(
  companyId: string | null,
  filters: BorrowingListFilters,
) {
  return [
    ...borrowingsRootKey,
    companyId ?? "none",
    "list",
    filters.tab,
    filters.status,
    filters.search.trim(),
  ] as const;
}

/**
 * Detail cache key; scoped by tenant so another company never reuses it.
 */
export function borrowingDetailKey(
  companyId: string | null,
  borrowingId: string | null,
) {
  return [
    ...borrowingsRootKey,
    companyId ?? "none",
    "detail",
    borrowingId ?? "none",
  ] as const;
}

/**
 * Infinite borrowing list for one tab/status/search combination.
 *
 * Identity belongs in the key so switching companies (or a different user on
 * the same device) never reuses another tenant's cached pages.
 */
export function useBorrowingList(
  companyId: string | null,
  filters: BorrowingListFilters,
  enabled = true,
) {
  return useInfiniteQuery({
    queryKey: borrowingsListKey(companyId, filters),
    queryFn: ({ pageParam }) =>
      listBorrowings(
        borrowingListQuery(filters, pageParam, BORROWINGS_PAGE_SIZE),
      ),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => {
      const nextOffset = lastPage.offset + lastPage.items.length;
      return nextOffset < lastPage.total ? nextOffset : undefined;
    },
    enabled: enabled && Boolean(companyId),
  });
}

export function useBorrowingDetail(
  companyId: string | null,
  borrowingId: string | null,
) {
  return useQuery({
    queryKey: borrowingDetailKey(companyId, borrowingId),
    queryFn: () => getBorrowing(borrowingId as string),
    enabled: Boolean(companyId && borrowingId),
  });
}

/**
 * Every workflow step returns the full detail: seed it, then refresh lists
 * (status/tab membership changed) and assets (locks, location, condition).
 */
function applyBorrowingUpdate(
  queryClient: QueryClient,
  companyId: string | null,
  borrowing: BorrowingDetailResponse,
): void {
  queryClient.setQueryData(
    borrowingDetailKey(companyId, borrowing.id),
    borrowing,
  );
  void queryClient.invalidateQueries({ queryKey: borrowingsRootKey });
  void queryClient.invalidateQueries({ queryKey: assetsRootKey });
}

/**
 * Submit a new multi-asset request (task 3.2).
 */
export function useCreateBorrowing(companyId: string | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createBorrowing,
    onSuccess: (borrowing) =>
      applyBorrowingUpdate(queryClient, companyId, borrowing),
  });
}

/**
 * Workflow mutations for one request (task 3.3). One hook keeps the detail
 * screen's cache handling identical for every action.
 */
export function useBorrowingWorkflow(
  companyId: string | null,
  borrowingId: string,
) {
  const queryClient = useQueryClient();
  const onSuccess = (borrowing: BorrowingDetailResponse) =>
    applyBorrowingUpdate(queryClient, companyId, borrowing);

  return {
    approve: useMutation({
      mutationFn: () => approveBorrowing(borrowingId),
      onSuccess,
    }),
    reject: useMutation({
      mutationFn: (reason: string) => rejectBorrowing(borrowingId, reason),
      onSuccess,
    }),
    cancel: useMutation({
      mutationFn: (reason: string) => cancelBorrowing(borrowingId, reason),
      onSuccess,
    }),
    markReady: useMutation({
      mutationFn: () => markBorrowingReady(borrowingId),
      onSuccess,
    }),
    confirmReceive: useMutation({
      mutationFn: (body: BorrowingReceiveRequest) =>
        confirmBorrowingReceive(borrowingId, body),
      onSuccess,
    }),
    requestExtension: useMutation({
      mutationFn: (body: BorrowingExtensionCreateRequest) =>
        requestBorrowingExtension(borrowingId, body),
      onSuccess,
    }),
    decideExtension: useMutation({
      mutationFn: (body: BorrowingExtensionDecisionRequest) =>
        decideBorrowingExtension(borrowingId, body),
      onSuccess,
    }),
    requestReturn: useMutation({
      mutationFn: (body: BorrowingReturnRequest) =>
        requestBorrowingReturn(borrowingId, body),
      onSuccess,
    }),
    confirmReturn: useMutation({
      mutationFn: (body: BorrowingReturnConfirmRequest) =>
        confirmBorrowingReturn(borrowingId, body),
      onSuccess,
    }),
  };
}

export type BorrowingWorkflow = ReturnType<typeof useBorrowingWorkflow>;
