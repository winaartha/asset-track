/**
 * Session model and role helpers shared by the auth store and route guards.
 *
 * This module is intentionally free of Expo/React imports so it can be used
 * from anywhere (including Node unit tests).
 */

export const ROLES = [
  "super_admin",
  "company_owner",
  "company_admin",
  "office_admin",
  "inventory_manager",
] as const;

export type Role = (typeof ROLES)[number];

export type SessionUser = {
  id: string;
  email?: string;
  name?: string;
};

export type Session = {
  user: SessionUser;
  role: Role;
  companyId: string | null;
  officeId: string | null;
};

/**
 * Subset of the API `UserProfile`/`MeResponse` needed to build a session.
 * Kept structural so this module stays free of generated-client imports.
 */
export type SessionProfile = {
  id: string;
  email?: string;
  name?: string;
  role: Role;
  company_id: string | null;
  office_id: string | null;
};

export function sessionFromProfile(profile: SessionProfile): Session {
  return {
    user: {
      id: profile.id,
      email: profile.email,
      name: profile.name,
    },
    role: profile.role,
    companyId: profile.company_id,
    officeId: profile.office_id,
  };
}

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

export function isSuperAdmin(session: Session | null): boolean {
  return session?.role === "super_admin";
}

export function isTenantUser(session: Session | null): boolean {
  return session !== null && session.role !== "super_admin";
}

function asNullableId(value: unknown): string | null | undefined {
  if (value === null || value === undefined) return null;
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/**
 * Parse a persisted session blob.
 *
 * Returns `null` for anything that does not fully validate, so a corrupted or
 * outdated value can never grant access.
 */
export function parseSession(raw: string | null): Session | null {
  if (!raw) return null;

  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }

  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;

  const user = record.user;
  if (typeof user !== "object" || user === null) return null;
  const userRecord = user as Record<string, unknown>;
  if (typeof userRecord.id !== "string" || userRecord.id.length === 0) return null;

  if (!isRole(record.role)) return null;

  const companyId = asNullableId(record.companyId);
  const officeId = asNullableId(record.officeId);
  if (companyId === undefined || officeId === undefined) return null;

  return {
    user: {
      id: userRecord.id,
      email: typeof userRecord.email === "string" ? userRecord.email : undefined,
      name: typeof userRecord.name === "string" ? userRecord.name : undefined,
    },
    role: record.role,
    companyId,
    officeId,
  };
}
