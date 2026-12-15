import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";
import { unreadCountKey } from "@/lib/notification-keys";

/** Poll interval for the unread badge while the app is in the foreground. */
const REFETCH_INTERVAL_MS = 60_000;

/**
 * Unread notification badge (`GET /notifications/unread-count`).
 *
 * The query key includes the user and company id; the 60s poll keeps the tab
 * bar/header badge reasonably fresh without a websocket, and TanStack pauses the
 * interval while the app is backgrounded.
 */
export function useUnreadCount(
  userId: string | undefined,
  companyId: string | null | undefined,
) {
  return useQuery({
    queryKey: unreadCountKey(userId ?? "anonymous", companyId ?? null),
    queryFn: () => api.notifications.unreadCount(),
    enabled: Boolean(userId && companyId),
    staleTime: 30_000,
    refetchInterval: REFETCH_INTERVAL_MS,
    refetchOnReconnect: true,
  });
}

/** Convenience selector so callers never render `undefined` as a count. */
export function unreadCountValue(
  result: { data?: { unread_count: number } } | undefined,
): number {
  return result?.data?.unread_count ?? 0;
}
