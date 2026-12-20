import { useQuery } from "@tanstack/react-query";

import {
  getCompanyDashboard,
  getOfficeDashboard,
} from "@/lib/dashboard-service";

/** Prefix shared by every dashboard query. */
export const dashboardRootKey = ["dashboard"] as const;

/** Tenant- and office-scoped cache key for Office Dashboard. */
export function officeDashboardKey(
  companyId: string | null,
  officeId: string | null,
) {
  return [
    ...dashboardRootKey,
    companyId ?? "none",
    "office",
    officeId ?? "default",
  ] as const;
}

/** Tenant-scoped cache key for Company Dashboard. */
export function companyDashboardKey(companyId: string | null) {
  return [...dashboardRootKey, companyId ?? "none", "company"] as const;
}

/** Single-office KPI, borrowing counts, book value, and recent activities. */
export function useOfficeDashboard(
  companyId: string | null,
  officeId: string | null,
  enabled = true,
) {
  return useQuery({
    queryKey: officeDashboardKey(companyId, officeId),
    queryFn: () => getOfficeDashboard(officeId),
    enabled: enabled && Boolean(companyId),
  });
}

/** Company-wide KPI, book value, office distribution, and quota meter. */
export function useCompanyDashboard(
  companyId: string | null,
  enabled = true,
) {
  return useQuery({
    queryKey: companyDashboardKey(companyId),
    queryFn: getCompanyDashboard,
    enabled: enabled && Boolean(companyId),
  });
}
