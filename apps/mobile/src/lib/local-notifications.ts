/**
 * Expo-wired native local notifications adapter (issue #188).
 *
 * All native calls are guarded so web (`Platform.OS === "web"`) and Node test
 * environments stay safe no-ops.
 */

import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import {
  ANDROID_NOTIFICATION_CHANNEL_ID,
  createLocalNotificationSync,
  type LocalNotificationDriver,
} from "./local-notifications-core";
import { listNotifications } from "./notification-service";
import { appStorage } from "./storage";

const UNREAD_SYNC_LIMIT = 20;

let handlerConfigured = false;
let channelConfigured = false;

export function isNativeNotificationsSupported(): boolean {
  return Platform.OS === "android" || Platform.OS === "ios";
}

/**
 * Configure foreground notification presentation once at app startup so
 * banners, sounds, and badges behave consistently in foreground and background.
 */
export function configureForegroundNotificationHandler(): void {
  if (handlerConfigured || !isNativeNotificationsSupported()) return;
  handlerConfigured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
}

/** Create the Android high-importance channel before requesting permission or alerting. */
export async function ensureAndroidNotificationChannel(): Promise<void> {
  if (channelConfigured || Platform.OS !== "android") return;
  try {
    await Notifications.setNotificationChannelAsync(
      ANDROID_NOTIFICATION_CHANNEL_ID,
      {
        name: "Notifikasi AssetTrack",
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: "#2563EB",
        sound: "default",
        enableVibrate: true,
        showBadge: true,
      },
    );
    channelConfigured = true;
  } catch {
    // Channel setup failures should not crash the app.
  }
}

/**
 * Request local notification permission politely. Returns `false` on web, on
 * denial, or on any native error without throwing.
 */
export async function requestLocalNotificationPermission(): Promise<boolean> {
  if (!isNativeNotificationsSupported()) return false;
  try {
    await ensureAndroidNotificationChannel();
    const current = await Notifications.getPermissionsAsync();
    if (current.status === "granted") return true;
    if (current.canAskAgain === false) return false;
    const requested = await Notifications.requestPermissionsAsync();
    return requested.status === "granted";
  } catch {
    return false;
  }
}

export const expoLocalNotificationDriver: LocalNotificationDriver = {
  isSupported: isNativeNotificationsSupported,

  ensurePermission: requestLocalNotificationPermission,

  async scheduleLocal(payload) {
    if (!isNativeNotificationsSupported()) return;
    await ensureAndroidNotificationChannel();
    await Notifications.scheduleNotificationAsync({
      identifier: payload.notificationId,
      content: {
        title: payload.title,
        body: payload.body,
        data: payload.data,
        sound: "default",
      },
      trigger:
        Platform.OS === "android"
          ? { channelId: ANDROID_NOTIFICATION_CHANNEL_ID }
          : null,
    });
  },

  async clearAll() {
    if (!isNativeNotificationsSupported()) return;
    await Promise.all([
      Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined),
      Notifications.dismissAllNotificationsAsync().catch(() => undefined),
      Notifications.setBadgeCountAsync(0).catch(() => undefined),
    ]);
  },

  async setBadgeCount(count) {
    if (!isNativeNotificationsSupported()) return;
    const normalized = Number.isFinite(count) ? Math.max(0, Math.trunc(count)) : 0;
    await Notifications.setBadgeCountAsync(normalized).catch(() => undefined);
  },
};

export const localNotificationSync = createLocalNotificationSync({
  storage: appStorage,
  driver: expoLocalNotificationDriver,
  fetchUnreadNotifications: async () => {
    const page = await listNotifications({
      limit: UNREAD_SYNC_LIMIT,
      offset: 0,
      is_read: false,
    });
    return page.items;
  },
});
