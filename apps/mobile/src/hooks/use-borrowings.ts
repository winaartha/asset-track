import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import type {
  BorrowingApproveRequest,
  BorrowingDetailResponse,
  BorrowingExtensionCreateRequest,
  BorrowingExtensionDecisionRequest,
  BorrowingHandoverRequest,
  BorrowingReasonRequest,
  BorrowingReceiveRequest,
  BorrowingReturnConfirmRequest,
  BorrowingReturnRequest,
} from "@/lib/api";
import { listAssets } from "@/lib/asset-service";
import {
  borrowingListQuery,
  type BorrowingTabKey,
} from "@/lib/borrowing-format";
import {
  approveBorrowing,
  approveBorrowingExtension,
  cancelBorrowing,
  confirmBorrowingReceive,
  confirmBorrowingReturn,
  createBorrowing,
  getBorrowing,
  listBorrowings,
  markBorrowingReady,
  rejectBorrowing,
  requestBorrowingExtension,
  requestBorrowingReturn,
} from "@/lib/borrowing-service";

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

/** Full borrowing detail including line items and extension history. */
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

/** Submit a multi-asset borrowing request and invalidate list/asset caches. */
export function useCreateBorrowing() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createBorrowing,
    meta: {
      toast: {
        success: "Permintaan peminjaman berhasil diajukan.",
        error: "Permintaan peminjaman gagal diajukan.",
      },
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: borrowingsRootKey });
      void queryClient.invalidateQueries({ queryKey: assetsRootKey });
    },
  });
}

function useBorrowingWorkflowMutation<TArgs>(
  companyId: string | null,
  borrowingId: string | null,
  mutationFn: (id: string, args: TArgs) => Promise<BorrowingDetailResponse>,
  messages: { success: string; error: string },
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (args: TArgs) => mutationFn(borrowingId as string, args),
    meta: { toast: messages },
    onSuccess: (detail) => {
      queryClient.setQueryData(borrowingDetailKey(companyId, detail.id), detail);
      void queryClient.invalidateQueries({ queryKey: borrowingsRootKey });
      void queryClient.invalidateQueries({ queryKey: assetsRootKey });
    },
  });
}

export function useApproveBorrowing(
  companyId: string | null,
  borrowingId: string | null,
) {
  return useBorrowingWorkflowMutation<BorrowingApproveRequest | undefined>(
    companyId,
    borrowingId,
    approveBorrowing,
    {
      success: "Permintaan peminjaman berhasil disetujui.",
      error: "Permintaan peminjaman gagal disetujui.",
    },
  );
}

export function useRejectBorrowing(
  companyId: string | null,
  borrowingId: string | null,
) {
  return useBorrowingWorkflowMutation<BorrowingReasonRequest>(
    companyId,
    borrowingId,
    rejectBorrowing,
    {
      success: "Permintaan peminjaman berhasil ditolak.",
      error: "Permintaan peminjaman gagal ditolak.",
    },
  );
}

export function useCancelBorrowing(
  companyId: string | null,
  borrowingId: string | null,
) {
  return useBorrowingWorkflowMutation<BorrowingReasonRequest>(
    companyId,
    borrowingId,
    cancelBorrowing,
    {
      success: "Permintaan peminjaman berhasil dibatalkan.",
      error: "Permintaan peminjaman gagal dibatalkan.",
    },
  );
}

export function useMarkBorrowingReady(
  companyId: string | null,
  borrowingId: string | null,
) {
  return useBorrowingWorkflowMutation<BorrowingHandoverRequest | undefined>(
    companyId,
    borrowingId,
    markBorrowingReady,
    {
      success: "Peminjaman ditandai siap diserahkan.",
      error: "Status siap diserahkan gagal diperbarui.",
    },
  );
}

export function useConfirmBorrowingReceive(
  companyId: string | null,
  borrowingId: string | null,
) {
  return useBorrowingWorkflowMutation<BorrowingReceiveRequest | undefined>(
    companyId,
    borrowingId,
    confirmBorrowingReceive,
    {
      success: "Penerimaan aset berhasil dikonfirmasi.",
      error: "Penerimaan aset gagal dikonfirmasi.",
    },
  );
}

export function useRequestBorrowingExtension(
  companyId: string | null,
  borrowingId: string | null,
) {
  return useBorrowingWorkflowMutation<BorrowingExtensionCreateRequest>(
    companyId,
    borrowingId,
    requestBorrowingExtension,
    {
      success: "Permintaan perpanjangan berhasil diajukan.",
      error: "Permintaan perpanjangan gagal diajukan.",
    },
  );
}

export function useApproveBorrowingExtension(
  companyId: string | null,
  borrowingId: string | null,
) {
  return useBorrowingWorkflowMutation<BorrowingExtensionDecisionRequest>(
    companyId,
    borrowingId,
    approveBorrowingExtension,
    {
      success: "Perpanjangan peminjaman berhasil diperbarui.",
      error: "Keputusan perpanjangan gagal disimpan.",
    },
  );
}

export function useRequestBorrowingReturn(
  companyId: string | null,
  borrowingId: string | null,
) {
  return useBorrowingWorkflowMutation<BorrowingReturnRequest>(
    companyId,
    borrowingId,
    requestBorrowingReturn,
    {
      success: "Permintaan pengembalian berhasil diajukan.",
      error: "Permintaan pengembalian gagal diajukan.",
    },
  );
}

export function useConfirmBorrowingReturn(
  companyId: string | null,
  borrowingId: string | null,
) {
  return useBorrowingWorkflowMutation<BorrowingReturnConfirmRequest>(
    companyId,
    borrowingId,
    confirmBorrowingReturn,
    {
      success: "Pengembalian aset berhasil dikonfirmasi.",
      error: "Pengembalian aset gagal dikonfirmasi.",
    },
  );
}
