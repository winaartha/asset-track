/**
 * Super Admin console API calls (module 04, task 3.3).
 *
 * The backend rejects every non-`super_admin` caller with `403`; these wrappers
 * keep the generated DTOs out of the screens.
 */

import { api } from "./api";
import type {
  PaginatedSuperAdminCompanySummary,
  PlanResponse,
  SuperAdminBillingSimulationRequest,
  SuperAdminCompanyDetailResponse,
  SuperAdminCompanyListQuery,
  SuperAdminCompanyStatusRequest,
  SuperAdminCompanySummary,
  SuperAdminPlanUpdateRequest,
  SuperAdminSubscriptionOverrideRequest,
} from "./api";

export function listCompanies(
  query: SuperAdminCompanyListQuery,
): Promise<PaginatedSuperAdminCompanySummary> {
  return api.superAdmin.listCompanies(query);
}

export function getCompany(companyId: string): Promise<SuperAdminCompanyDetailResponse> {
  return api.superAdmin.getCompany(companyId);
}

export function updateCompanyStatus(
  companyId: string,
  body: SuperAdminCompanyStatusRequest,
): Promise<SuperAdminCompanySummary> {
  return api.superAdmin.updateCompanyStatus(companyId, body);
}

export function overrideSubscription(
  companyId: string,
  body: SuperAdminSubscriptionOverrideRequest,
): Promise<SuperAdminCompanyDetailResponse> {
  return api.superAdmin.overrideSubscription(companyId, body);
}

export function simulateBilling(
  companyId: string,
  body: SuperAdminBillingSimulationRequest,
): Promise<SuperAdminCompanyDetailResponse> {
  return api.superAdmin.simulateBilling(companyId, body);
}

export function listPlans(): Promise<PlanResponse[]> {
  return api.superAdmin.listPlans();
}

export function updatePlan(planId: string, body: SuperAdminPlanUpdateRequest): Promise<PlanResponse> {
  return api.superAdmin.updatePlan(planId, body);
}
