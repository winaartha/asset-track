import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import type {
  CheckoutRequest,
  DowngradeRequest,
  InvoiceListResponse,
  SimulateCallbackRequest,
} from "@/lib/api";
import {
  cancelSubscription,
  getSubscriptionState,
  listInvoices,
  listSubscriptionPlans,
  scheduleDowngrade,
  simulateCallback,
  startCheckout,
  syncInvoicePayment,
} from "@/lib/subscription-service";

/** Invoice history page size (the API caps `limit` at 100). */
export const INVOICES_PAGE_SIZE = 10;

/** Prefix shared by every subscription query; mutations invalidate it. */
export const subscriptionRootKey = ["subscription"] as const;

export function subscriptionStateKey(companyId: string | null) {
  return [...subscriptionRootKey, companyId ?? "none", "state"] as const;
}

export function subscriptionPlansKey() {
  return [...subscriptionRootKey, "plans"] as const;
}

export function subscriptionInvoicesKey(companyId: string | null) {
  return [...subscriptionRootKey, companyId ?? "none", "invoices"] as const;
}

/** Active plan, quota usage, and billing-cycle state of the tenant. */
export function useSubscriptionState(companyId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: subscriptionStateKey(companyId),
    queryFn: getSubscriptionState,
    enabled,
  });
}

/** The three tiers, used by the comparison cards. */
export function useSubscriptionPlans(enabled: boolean) {
  return useQuery({
    queryKey: subscriptionPlansKey(),
    queryFn: listSubscriptionPlans,
    enabled,
    staleTime: 5 * 60_000,
  });
}

/** Paginated invoice history; pages append as the user reaches the end. */
export function useInvoiceList(companyId: string | null, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: subscriptionInvoicesKey(companyId),
    queryFn: ({ pageParam }) =>
      listInvoices({ limit: INVOICES_PAGE_SIZE, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (lastPage: InvoiceListResponse) => {
      const nextOffset = lastPage.offset + lastPage.items.length;
      return nextOffset < lastPage.total ? nextOffset : undefined;
    },
    enabled,
  });
}

/** Create a pending invoice for an upgrade; the caller opens the simulator. */
export function useCheckout() {
  return useMutation({
    mutationFn: (body: CheckoutRequest) => startCheckout(body),
    // A successful checkout immediately opens the simulator; the simulated
    // payment result is what gets a global toast.
    meta: { toast: { success: false, error: "Checkout gagal dibuat." } },
  });
}

/** Simulate the provider callback (success/failed) and refresh every view. */
export function useSimulateCallback() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: SimulateCallbackRequest) => simulateCallback(body),
    // `applied` can be false (already processed); the screen chooses the tone
    // after closing the simulator modal.
    meta: {
      toast: { success: false, error: "Simulasi pembayaran gagal diproses." },
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: subscriptionRootKey });
      // Billing events also land in the inbox (module 03 dispatcher).
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
}

/** Sync a pending Midtrans invoice against Midtrans Core API and refresh state. */
export function useSyncInvoicePayment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (invoiceId: string) => syncInvoicePayment(invoiceId),
    meta: {
      toast: { success: false, error: "Status pembayaran Midtrans gagal diperiksa." },
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: subscriptionRootKey });
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
}

/** Schedule an end-of-period downgrade. */
export function useScheduleDowngrade() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: DowngradeRequest) => scheduleDowngrade(body),
    meta: {
      toast: {
        success:
          "Downgrade paket berhasil dijadwalkan pada akhir periode berjalan.",
        error: "Downgrade paket gagal dijadwalkan.",
      },
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: subscriptionRootKey });
    },
  });
}

/** Cancel auto-renewal; the paid plan stays active until period end. */
export function useCancelSubscription() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => cancelSubscription(),
    meta: {
      toast: {
        success:
          "Perpanjangan langganan dibatalkan. Paket tetap aktif sampai akhir periode berjalan.",
        error: "Pembatalan langganan gagal diproses.",
      },
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: subscriptionRootKey });
    },
  });
}
