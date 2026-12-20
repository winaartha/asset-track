import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";

import type { PaginatedNotificationResponse } from "@/lib/api";
import {
  notificationsListRootKey,
  notificationsListKey,
  notificationsRootKey,
  type NotificationFilter,
} from "@/lib/notification-keys";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/notification-service";

/** Default page size; the API caps `limit` at 100. */
export const NOTIFICATIONS_PAGE_SIZE = 20;

type NotificationPages = InfiniteData<PaginatedNotificationResponse>;

/**
 * Infinite inbox query for the current user and tenant.
 *
 * Background polling is handled by `useUnreadCount`; this query only refetches
 * on mount, pull-to-refresh, or after a mark-read mutation.
 */
export function useNotificationList(
  userId: string | undefined,
  companyId: string | null | undefined,
  filter: NotificationFilter,
) {
  return useInfiniteQuery({
    queryKey: notificationsListKey(userId ?? "anonymous", companyId ?? null, filter),
    queryFn: ({ pageParam }) =>
      listNotifications({
        limit: NOTIFICATIONS_PAGE_SIZE,
        offset: pageParam,
        ...(filter === "unread" ? { is_read: false } : {}),
      }),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => {
      const nextOffset = lastPage.offset + lastPage.items.length;
      return nextOffset < lastPage.total ? nextOffset : undefined;
    },
    enabled: Boolean(userId),
  });
}

/** Mark one notification as read and patch the cached pages in place. */
export function useMarkNotificationRead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (notificationId: string) => markNotificationRead(notificationId),
    meta: {
      toast: {
        success: "Notifikasi ditandai sudah dibaca.",
        error: "Notifikasi gagal ditandai sudah dibaca.",
      },
    },
    onSuccess: (updated) => {
      queryClient.setQueriesData<NotificationPages>(
        { queryKey: notificationsListRootKey },
        (data) => {
          if (!data || !Array.isArray(data.pages)) return data;
          return {
            ...data,
            pages: data.pages.map((page) => ({
              ...page,
              items: page.items.map((item) => (item.id === updated.id ? updated : item)),
            })),
          };
        },
      );
      void queryClient.invalidateQueries({ queryKey: notificationsRootKey });
    },
  });
}

/** Mark every unread notification as read, then refresh inbox + badge. */
export function useMarkAllNotificationsRead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => markAllNotificationsRead(),
    meta: {
      toast: {
        success: "Semua notifikasi ditandai sudah dibaca.",
        error: "Notifikasi gagal ditandai sudah dibaca.",
      },
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: notificationsRootKey });
    },
  });
}
