/**
 * Dashboard API calls (module 09, task 2.1).
 *
 * Wraps the generated `@asset-track/api-client` dashboard endpoints so screens
 * and hooks never construct paths or query objects directly.
 */

import { api } from "./api";
import type { CompanyDashboardResponse, OfficeDashboardResponse } from "./api";

/** `GET /api/v1/dashboard/office` — single-office metrics and recent activities. */
export function getOfficeDashboard(
  officeId?: string | null,
): Promise<OfficeDashboardResponse> {
  return api.dashboard.office(officeId ? { office_id: officeId } : undefined);
}

/** `GET /api/v1/dashboard/company` — cross-office metrics, book value, and quota. */
export function getCompanyDashboard(): Promise<CompanyDashboardResponse> {
  return api.dashboard.company();
}
