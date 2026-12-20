import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type {
  SuperAdminBillingSimulationRequest,
  SuperAdminCompanyListQuery,
  SuperAdminCompanyStatusRequest,
  SuperAdminPlanUpdateRequest,
  SuperAdminSubscriptionOverrideRequest,
} from "@/lib/api";
import {
  getCompany,
  listCompanies,
  listPlans,
  overrideSubscription,
  simulateBilling,
  updateCompanyStatus,
  updatePlan,
} from "@/lib/super-admin-service";

/** Companies page size; the API caps `limit` at 100. */
export const SUPER_ADMIN_PAGE_SIZE = 20;

export const superAdminRootKey = ["super-admin"] as const;

export type CompanyListFilters = {
  search: string;
  status: "all" | "active" | "suspended";
  plan_code: string;
};

/** Stable query key: only the active filters, never the raw text input. */
export function superAdminCompaniesKey(filters: CompanyListFilters) {
  return [
    ...superAdminRootKey,
    "companies",
    filters.search,
    filters.status,
    filters.plan_code,
  ] as const;
}

export function superAdminCompanyKey(companyId: string) {
  return [...superAdminRootKey, "companies", companyId] as const;
}

export function superAdminPlansKey() {
  return [...superAdminRootKey, "plans"] as const;
}

function toListQuery(filters: CompanyListFilters): SuperAdminCompanyListQuery {
  return {
    ...(filters.search ? { search: filters.search } : {}),
    ...(filters.status === "all" ? {} : { status: filters.status }),
    ...(filters.plan_code === "all" ? {} : { plan_code: filters.plan_code }),
  };
}

/** Paginated tenant list with search + status/plan filters. */
export function useCompanyList(filters: CompanyListFilters) {
  return useInfiniteQuery({
    queryKey: superAdminCompaniesKey(filters),
    queryFn: ({ pageParam }) =>
      listCompanies({
        ...toListQuery(filters),
        limit: SUPER_ADMIN_PAGE_SIZE,
        offset: pageParam,
      }),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => {
      const nextOffset = lastPage.offset + lastPage.items.length;
      return nextOffset < lastPage.total ? nextOffset : undefined;
    },
  });
}

/** Tenant detail: company metadata, subscription state, and recent invoices. */
export function useCompanyDetail(companyId: string | undefined) {
  return useQuery({
    queryKey: superAdminCompanyKey(companyId ?? ""),
    queryFn: () => getCompany(companyId ?? ""),
    enabled: Boolean(companyId),
  });
}

/** Activate/suspend a tenant; the guard blocks their next request. */
export function useUpdateCompanyStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      companyId,
      body,
    }: {
      companyId: string;
      body: SuperAdminCompanyStatusRequest;
    }) => updateCompanyStatus(companyId, body),
    meta: {
      toast: {
        success: "Status perusahaan berhasil diperbarui.",
        error: "Status perusahaan gagal diperbarui.",
      },
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: superAdminRootKey });
    },
  });
}

/** Override plan/status/Soft Lock and refresh the detail + list caches. */
export function useOverrideSubscription(companyId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: SuperAdminSubscriptionOverrideRequest) =>
      overrideSubscription(companyId ?? "", body),
    meta: {
      toast: {
        success: "Langganan perusahaan berhasil diperbarui.",
        error: "Perubahan langganan gagal disimpan.",
      },
    },
    onSuccess: (detail) => {
      if (companyId) queryClient.setQueryData(superAdminCompanyKey(companyId), detail);
      void queryClient.invalidateQueries({ queryKey: superAdminRootKey });
    },
  });
}

/** Testing accelerator (AC-07): drive billing state machine transitions. */
export function useSimulateBilling(companyId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: SuperAdminBillingSimulationRequest) =>
      simulateBilling(companyId ?? "", body),
    meta: {
      toast: {
        success: "Simulasi billing berhasil dijalankan.",
        error: "Simulasi billing gagal dijalankan.",
      },
    },
    onSuccess: (detail) => {
      if (companyId) queryClient.setQueryData(superAdminCompanyKey(companyId), detail);
      void queryClient.invalidateQueries({ queryKey: superAdminRootKey });
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
}

/** Every tier, including inactive ones an operator may restore. */
export function useSuperAdminPlans() {
  return useQuery({
    queryKey: superAdminPlansKey(),
    queryFn: listPlans,
  });
}

/** Patch one tier's limits, price, and feature flags. */
export function useUpdatePlan() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ planId, body }: { planId: string; body: SuperAdminPlanUpdateRequest }) =>
      updatePlan(planId, body),
    meta: {
      toast: {
        success: "Konfigurasi paket berhasil diperbarui.",
        error: "Konfigurasi paket gagal disimpan.",
      },
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: superAdminPlansKey() });
    },
  });
}
