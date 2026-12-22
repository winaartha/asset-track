import { useQueryClient } from "@tanstack/react-query";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { useEffect, useRef } from "react";

import {
  expoLocalNotificationDriver,
  isNativeNotificationsSupported,
  localNotificationSync,
  requestLocalNotificationPermission,
} from "@/lib/local-notifications";
import { resolveNotificationTapTarget } from "@/lib/local-notifications-core";
import { notificationsRootKey } from "@/lib/notification-keys";
import { markNotificationRead } from "@/lib/notification-service";
import { isSuperAdmin, type Session } from "@/lib/session";

import { unreadCountValue, useUnreadCount } from "./use-unread-count";

/**
 * Coordinates native local notifications for an authenticated tenant session:
 * - Requests device notification permission politely once per session.
 * - Syncs incoming unread notifications whenever `useUnreadCount` refreshes.
 * - Routes notification taps (foreground, background, and cold-start) via
 *   `resolveNotificationLink` and marks the tapped notification as read.
 *
 * Safe no-op on web and for unauthenticated / `super_admin` sessions.
 */
export function useLocalNotifications(session: Session | null): void {
  const queryClient = useQueryClient();
  const handledResponsesRef = useRef<Set<string>>(new Set());

  const activeSession =
    session && !isSuperAdmin(session) && session.companyId ? session : null;
  const userId = activeSession?.user.id;
  const companyId = activeSession?.companyId ?? null;

  const unreadQuery = useUnreadCount(userId, companyId);
  const unreadCount = unreadCountValue(unreadQuery);

  useEffect(() => {
    if (!userId || !companyId || !isNativeNotificationsSupported()) return;
    void requestLocalNotificationPermission();
  }, [userId, companyId]);

  useEffect(() => {
    if (
      !userId ||
      !companyId ||
      !isNativeNotificationsSupported() ||
      unreadQuery.dataUpdatedAt === 0
    ) {
      return;
    }

    void expoLocalNotificationDriver.setBadgeCount?.(unreadCount);
    void localNotificationSync
      .sync(userId, companyId, { unreadCountHint: unreadCount })
      .catch(() => undefined);
  }, [userId, companyId, unreadCount, unreadQuery.dataUpdatedAt]);

  useEffect(() => {
    if (!userId || !companyId || !isNativeNotificationsSupported()) return;

    let cancelled = false;

    const handleNotificationResponse = (
      response: Notifications.NotificationResponse | null,
    ) => {
      if (cancelled || !response) return;

      const responseKey = `${response.notification.request.identifier}:${response.actionIdentifier}`;
      if (handledResponsesRef.current.has(responseKey)) return;
      handledResponsesRef.current.add(responseKey);

      const rawData = response.notification.request.content.data as
        | Record<string, unknown>
        | undefined;
      const target = resolveNotificationTapTarget(rawData);

      if (target.notificationId) {
        void markNotificationRead(target.notificationId)
          .then(() =>
            queryClient.invalidateQueries({ queryKey: notificationsRootKey }),
          )
          .catch(() => undefined);
      }

      if (target.params) {
        router.push({ pathname: target.pathname, params: target.params });
      } else {
        router.push(target.pathname);
      }

      void Notifications.clearLastNotificationResponseAsync().catch(
        () => undefined,
      );
    };

    const subscription = Notifications.addNotificationResponseReceivedListener(
      handleNotificationResponse,
    );

    void Notifications.getLastNotificationResponseAsync()
      .then(handleNotificationResponse)
      .catch(() => undefined);

    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, [userId, companyId, queryClient]);
}
