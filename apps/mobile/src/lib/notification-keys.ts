/**
 * TanStack Query keys for the notifications inbox.
 *
 * Keys always include the active `userId` and `companyId` so switching accounts
 * or tenants can never reuse another user's cached inbox or unread badge.
 */

export type NotificationFilter = "all" | "unread";

/** Prefix shared by every notification query; use it to invalidate the inbox. */
export const notificationsRootKey = ["notifications"] as const;

/** Prefix for paginated inbox pages (excluding the unread badge counter). */
export const notificationsListRootKey = [...notificationsRootKey, "list"] as const;

export function notificationsListKey(
  userId: string,
  companyId: string | null,
  filter: NotificationFilter,
) {
  return [...notificationsListRootKey, userId, companyId ?? "none", filter] as const;
}

export function unreadCountKey(userId: string, companyId: string | null) {
  return [...notificationsRootKey, "unread-count", userId, companyId ?? "none"] as const;
}
