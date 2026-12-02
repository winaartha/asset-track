/**
 * Session/role model for route guards.
 *
 * Authentication is implemented in module `02-auth-and-rbac`; until then this
 * module is the single seam the route groups read from. Replace the internals
 * with the real Zustand store + `expo-secure-store` in task 3.2.
 */

export type Role = "super_admin" | "company_owner" | "company_admin" | "office_admin" | "inventory_manager";

export type Session = {
  userId: string;
  role: Role;
  companyId: string | null;
  officeId: string | null;
};

/** Placeholder: always unauthenticated until the auth module lands. */
export function getSession(): Session | null {
  return null;
}

export function isSuperAdmin(session: Session | null): boolean {
  return session?.role === "super_admin";
}

export function isTenantUser(session: Session | null): boolean {
  return session !== null && session.role !== "super_admin";
}
