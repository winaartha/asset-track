/**
 * RBAC rules for the mobile user-management screens (task 3.3).
 *
 * The backend remains the enforcement point (`apps/api/app/core/rbac.py`); the
 * helpers here only shape the UI so it never offers a role the actor cannot
 * grant. Pure module (tokens + types only) so it is unit-testable in Node.
 */

import { roleBadge } from "../theme/tokens.ts";

import type { Role } from "./session.ts";

/** Order used by selectors and badges, highest authority first. */
export const ROLE_ORDER: readonly Role[] = [
  "super_admin",
  "company_owner",
  "company_admin",
  "office_admin",
  "inventory_manager",
];

/**
 * Roles each actor may invite or promote to. Mirrors the backend matrix; an
 * actor never appears in their own list, so they cannot change their own role.
 */
export const MANAGEABLE_ROLES: Record<Role, readonly Role[]> = {
  super_admin: [],
  company_owner: ["company_admin", "office_admin", "inventory_manager"],
  company_admin: ["office_admin", "inventory_manager"],
  office_admin: ["inventory_manager"],
  inventory_manager: [],
};

export function manageableRoles(actorRole: Role): Role[] {
  return [...MANAGEABLE_ROLES[actorRole]];
}

export function canManageUsers(actorRole: Role): boolean {
  return MANAGEABLE_ROLES[actorRole].length > 0;
}

export function canManageMember(actorRole: Role, targetRole: Role): boolean {
  return MANAGEABLE_ROLES[actorRole].includes(targetRole);
}

/** Roles that must be tied to one office (database CHECK constraints too). */
export function isOfficeScopedRole(role: Role): boolean {
  return role === "office_admin" || role === "inventory_manager";
}

/**
 * Default role offered by the invite form: the least-privileged manageable
 * role, so an accidental invite cannot grant more authority than necessary.
 * `null` when management is denied.
 */
export function defaultInviteRole(actorRole: Role): Role | null {
  const roles = MANAGEABLE_ROLES[actorRole];
  return roles[roles.length - 1] ?? null;
}

export function roleLabel(role: Role): string {
  return roleBadge[role].label;
}

export type QuotaDetails = {
  limit: number;
  used: number;
  activeUsers: number;
  pendingInvitations: number;
};

function asNonNegativeInt(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

/**
 * Parse `ApiError.details` for `USER_QUOTA_EXCEEDED` so the banner can show
 * `used / limit` without depending on the raw payload shape.
 */
export function readQuotaDetails(details: unknown): QuotaDetails | null {
  if (typeof details !== "object" || details === null) return null;
  const record = details as Record<string, unknown>;
  const limit = asNonNegativeInt(record.limit);
  const used = asNonNegativeInt(record.used);
  if (limit === null || used === null) return null;

  return {
    limit,
    used,
    activeUsers: asNonNegativeInt(record.active_users) ?? 0,
    pendingInvitations: asNonNegativeInt(record.pending_invitations) ?? 0,
  };
}

export function describeQuota(details: QuotaDetails): string {
  return `${details.used} dari ${details.limit} kursi terpakai (${details.activeUsers} aktif, ${details.pendingInvitations} undangan tertunda).`;
}
