/**
 * Role-aware visibility for the More menu (task 3.4).
 *
 * Pure helpers so the menu (and its tests) never need the API: the backend
 * still enforces every action. `inventory_manager` keeps read-only access to
 * the operational tabs (Aset, Pinjam, Notifikasi, Profil).
 */

import type { Role } from "./session.ts";

const COMPANY_MANAGERS: readonly Role[] = ["company_owner", "company_admin"];
const OFFICE_MANAGERS: readonly Role[] = [
  "company_owner",
  "company_admin",
  "office_admin",
];

/**
 * Mirrors the API's `DepreciationViewer` dependency (`GET /depreciation/summary`).
 */
const DEPRECIATION_VIEWERS: readonly Role[] = [
  "company_owner",
  "company_admin",
  "office_admin",
  "inventory_manager",
];

export function canManageCompany(role: Role): boolean {
  return COMPANY_MANAGERS.includes(role);
}

export function canManageOffices(role: Role): boolean {
  return OFFICE_MANAGERS.includes(role);
}

export function canViewReports(role: Role): boolean {
  return OFFICE_MANAGERS.includes(role);
}

/**
 * Depreciation Overview (module 07); office roles see their own office only.
 */
export function canViewDepreciation(role: Role): boolean {
  return DEPRECIATION_VIEWERS.includes(role);
}

export function canManageSubscription(role: Role): boolean {
  return role === "company_owner";
}

/** Every tenant role receives in-app notifications. */
export function canViewNotifications(role: Role): boolean {
  return role !== "super_admin";
}
