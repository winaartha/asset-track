/**
 * Deep-link resolution for notifications (module 03, task 3.1).
 *
 * `reference_type`/`reference_id` are a soft reference (no cross-module foreign
 * key), so the mobile app maps them to the first screen that can show the
 * related data. Detail screens land in later modules; until then each target
 * points at its list screen, which keeps the link safe instead of a 404.
 */

export type NotificationTargetPath =
  | "/(app)/(tabs)/borrowings"
  | "/(app)/(tabs)/assets"
  | "/(app)/subscription";

export type NotificationLinkTarget = {
  pathname: NotificationTargetPath;
  params: { referenceId: string };
  /** Human-readable destination shown as an accessibility hint. */
  targetLabel: string;
};

const TARGETS: Record<
  string,
  { pathname: NotificationTargetPath; targetLabel: string }
> = {
  borrowing_request: {
    pathname: "/(app)/(tabs)/borrowings",
    targetLabel: "daftar peminjaman",
  },
  asset: {
    pathname: "/(app)/(tabs)/assets",
    targetLabel: "daftar aset",
  },
  subscription: {
    pathname: "/(app)/subscription",
    targetLabel: "langganan",
  },
};

/**
 * Resolve a notification reference to a route.
 *
 * Returns `null` when the reference is missing or its type is unknown, so the
 * caller can safely only mark the notification as read.
 */
export function resolveNotificationLink(
  referenceType: string | null | undefined,
  referenceId: string | null | undefined,
): NotificationLinkTarget | null {
  if (!referenceType || !referenceId) return null;
  const target = TARGETS[referenceType];
  if (!target) return null;
  return {
    pathname: target.pathname,
    params: { referenceId },
    targetLabel: target.targetLabel,
  };
}
