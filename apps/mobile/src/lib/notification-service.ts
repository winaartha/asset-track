/**
 * Notifications inbox API calls (module 03, task 3.1).
 *
 * Screens deal with `ApiError`; this module keeps the generated DTOs and the
 * paginated envelope out of the UI code.
 */

import { api } from "./api";
import type {
  MarkAllReadResponse,
  NotificationListQuery,
  NotificationResponse,
  PaginatedNotificationResponse,
  UnreadCountResponse,
} from "./api";

export function listNotifications(
  query: NotificationListQuery,
): Promise<PaginatedNotificationResponse> {
  return api.notifications.list(query);
}

export function getUnreadCount(): Promise<UnreadCountResponse> {
  return api.notifications.unreadCount();
}

export function markNotificationRead(
  notificationId: string,
): Promise<NotificationResponse> {
  return api.notifications.markRead(notificationId);
}

export function markAllNotificationsRead(): Promise<MarkAllReadResponse> {
  return api.notifications.readAll();
}
