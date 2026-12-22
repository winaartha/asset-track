/**
 * Pure local-notification synchronization, deduplication, and tap-target
 * resolution for the mobile app (issue #188).
 *
 * Kept free of `react-native` and `expo-*` imports so every state transition
 * can be unit tested directly in Node with in-memory storage and a fake driver.
 */

import type { StoreApi } from "zustand/vanilla";

import type { AuthState } from "../store/auth-store.ts";
import type { KeyValueStorage } from "./key-value.ts";
import {
  resolveNotificationLink,
  type NotificationTargetPath,
} from "./notification-link.ts";

export const ANDROID_NOTIFICATION_CHANNEL_ID = "assettrack-alerts";

/**
 * Cap persisted IDs so the serialized cursor stays well under Expo SecureStore's
 * 2048-byte per-entry limit on Android and iOS.
 */
export const MAX_TRACKED_NOTIFICATION_IDS = 40;

export type LocalNotificationCandidate = {
  id: string;
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
  reference_type: string | null;
  reference_id: string | null;
};

export type LocalNotificationData = {
  notificationId: string;
  referenceType: string | null;
  referenceId: string | null;
};

export type LocalNotificationPayload = {
  notificationId: string;
  title: string;
  body: string;
  data: LocalNotificationData;
};

export type LocalNotificationCursor = {
  hydrated: true;
  lastSeenAt: string | null;
  seenIds: string[];
};

export type LocalNotificationTapTarget = {
  pathname: NotificationTargetPath | "/(app)/notifications";
  params?: { referenceId: string };
  notificationId: string | null;
};

export type LocalNotificationDriver = {
  isSupported(): boolean;
  ensurePermission(): Promise<boolean>;
  scheduleLocal(payload: LocalNotificationPayload): Promise<void>;
  clearAll(): Promise<void>;
  setBadgeCount?(count: number): Promise<void>;
};

export type LocalNotificationSyncResult = {
  notifiedCount: number;
  hydrated: boolean;
};

export type LocalNotificationSyncService = {
  sync(
    userId: string,
    companyId: string | null,
    options?: { unreadCountHint?: number },
  ): Promise<LocalNotificationSyncResult>;
  clearSession(userId: string, companyId: string | null): Promise<void>;
};

function sanitizeKeySegment(value: string): string {
  const cleaned = value.replace(/[^a-zA-Z0-9._-]/g, "_");
  return cleaned.length > 0 ? cleaned : "none";
}

/** SecureStore-safe key isolated per `(userId, companyId)`. */
export function localNotificationStorageKey(
  userId: string,
  companyId: string | null,
): string {
  return `assettrack.local_notifications.${sanitizeKeySegment(userId)}.${sanitizeKeySegment(companyId ?? "none")}`;
}

function parseTimestampMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

function compareByCreatedAtAsc(
  a: LocalNotificationCandidate,
  b: LocalNotificationCandidate,
): number {
  const aMs = parseTimestampMs(a.created_at);
  const bMs = parseTimestampMs(b.created_at);
  if (aMs !== null && bMs !== null && aMs !== bMs) {
    return aMs - bMs;
  }
  return a.id.localeCompare(b.id);
}

function pickLatestIso(
  a: string | null,
  b: string | null,
): string | null {
  if (!a) return b;
  if (!b) return a;
  const aMs = parseTimestampMs(a);
  const bMs = parseTimestampMs(b);
  if (aMs === null) return b;
  if (bMs === null) return a;
  return bMs >= aMs ? b : a;
}

function mergeSeenIds(
  newestFirst: readonly string[],
  previous: readonly string[],
): string[] {
  const merged: string[] = [];
  const seen = new Set<string>();

  for (const id of newestFirst) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    merged.push(id);
    if (merged.length >= MAX_TRACKED_NOTIFICATION_IDS) return merged;
  }

  for (const id of previous) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    merged.push(id);
    if (merged.length >= MAX_TRACKED_NOTIFICATION_IDS) return merged;
  }

  return merged;
}

export function parseLocalNotificationCursor(
  raw: string | null,
): LocalNotificationCursor | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<LocalNotificationCursor>;
    if (!parsed || parsed.hydrated !== true || !Array.isArray(parsed.seenIds)) {
      return null;
    }
    const seenIds = parsed.seenIds
      .filter((id): id is string => typeof id === "string" && id.length > 0)
      .slice(0, MAX_TRACKED_NOTIFICATION_IDS);
    const lastSeenAt =
      typeof parsed.lastSeenAt === "string" && parsed.lastSeenAt.length > 0
        ? parsed.lastSeenAt
        : null;
    return { hydrated: true, lastSeenAt, seenIds };
  } catch {
    return null;
  }
}

/**
 * Determine which unread notifications are genuinely new since `previous`.
 *
 * When `previous` is `null` (first login / first hydration), returns an empty
 * `toNotify` list and records the current unread set as the baseline so users
 * are never flooded with historical unread items.
 */
export function detectNewNotifications(
  items: readonly LocalNotificationCandidate[],
  previous: LocalNotificationCursor | null,
): {
  nextCursor: LocalNotificationCursor;
  toNotify: LocalNotificationCandidate[];
} {
  const unreadAsc = items
    .filter((item) => !item.is_read)
    .slice()
    .sort(compareByCreatedAtAsc);

  const unreadDescIds = unreadAsc
    .slice()
    .reverse()
    .map((item) => item.id);

  let latestCreatedAt: string | null = previous?.lastSeenAt ?? null;
  for (const item of unreadAsc) {
    latestCreatedAt = pickLatestIso(latestCreatedAt, item.created_at);
  }

  if (previous === null) {
    return {
      nextCursor: {
        hydrated: true,
        lastSeenAt: latestCreatedAt,
        seenIds: mergeSeenIds(unreadDescIds, []),
      },
      toNotify: [],
    };
  }

  const previousSeen = new Set(previous.seenIds);
  const previousLastSeenMs = parseTimestampMs(previous.lastSeenAt);

  const toNotify = unreadAsc.filter((item) => {
    if (previousSeen.has(item.id)) return false;
    if (previousLastSeenMs === null) return true;
    const itemMs = parseTimestampMs(item.created_at);
    return itemMs === null ? true : itemMs >= previousLastSeenMs;
  });

  return {
    nextCursor: {
      hydrated: true,
      lastSeenAt: latestCreatedAt,
      seenIds: mergeSeenIds(unreadDescIds, previous.seenIds),
    },
    toNotify,
  };
}

export function toLocalNotificationPayload(
  item: LocalNotificationCandidate,
): LocalNotificationPayload {
  return {
    notificationId: item.id,
    title: item.title,
    body: item.body,
    data: {
      notificationId: item.id,
      referenceType: item.reference_type,
      referenceId: item.reference_id,
    },
  };
}

function readOptionalString(
  data: Record<string, unknown> | null | undefined,
  key: string,
): string | null {
  if (!data) return null;
  const value = data[key];
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Resolve the screen destination for a tapped local notification, falling back
 * to the notifications inbox when the reference is missing or unknown.
 */
export function resolveNotificationTapTarget(
  rawData: Record<string, unknown> | null | undefined,
): LocalNotificationTapTarget {
  const notificationId = readOptionalString(rawData, "notificationId");
  const referenceType = readOptionalString(rawData, "referenceType");
  const referenceId = readOptionalString(rawData, "referenceId");

  const resolved = resolveNotificationLink(referenceType, referenceId);
  if (resolved) {
    return {
      pathname: resolved.pathname,
      params: resolved.params,
      notificationId,
    };
  }

  return {
    pathname: "/(app)/notifications",
    notificationId,
  };
}

export type CreateLocalNotificationSyncOptions = {
  storage: KeyValueStorage;
  driver: LocalNotificationDriver;
  fetchUnreadNotifications: () => Promise<readonly LocalNotificationCandidate[]>;
};

export function createLocalNotificationSync(
  options: CreateLocalNotificationSyncOptions,
): LocalNotificationSyncService {
  const { storage, driver, fetchUnreadNotifications } = options;
  const inFlight = new Map<string, Promise<LocalNotificationSyncResult>>();
  const hydratedKeys = new Set<string>();

  async function runSync(
    key: string,
    unreadCountHint?: number,
  ): Promise<LocalNotificationSyncResult> {
    if (!driver.isSupported()) {
      return { notifiedCount: 0, hydrated: false };
    }

    if (unreadCountHint === 0 && hydratedKeys.has(key)) {
      return { notifiedCount: 0, hydrated: false };
    }

    const rawCursor = await storage.getItem(key).catch(() => null);
    const previousCursor = parseLocalNotificationCursor(rawCursor);

    if (unreadCountHint === 0 && previousCursor !== null) {
      hydratedKeys.add(key);
      return { notifiedCount: 0, hydrated: false };
    }

    const unreadItems = await fetchUnreadNotifications();
    const { nextCursor, toNotify } = detectNewNotifications(
      unreadItems,
      previousCursor,
    );

    await storage
      .setItem(key, JSON.stringify(nextCursor))
      .catch(() => undefined);
    hydratedKeys.add(key);

    if (previousCursor === null) {
      return { notifiedCount: 0, hydrated: true };
    }

    if (toNotify.length === 0) {
      return { notifiedCount: 0, hydrated: false };
    }

    const granted = await driver.ensurePermission().catch(() => false);
    if (!granted) {
      return { notifiedCount: 0, hydrated: false };
    }

    let notifiedCount = 0;
    for (const item of toNotify) {
      try {
        await driver.scheduleLocal(toLocalNotificationPayload(item));
        notifiedCount += 1;
      } catch {
        // Keep iterating so one OS scheduling failure does not block others.
      }
    }

    return { notifiedCount, hydrated: false };
  }

  return {
    sync(userId, companyId, syncOptions) {
      if (!userId || !companyId || !driver.isSupported()) {
        return Promise.resolve({ notifiedCount: 0, hydrated: false });
      }
      const key = localNotificationStorageKey(userId, companyId);
      const active = inFlight.get(key);
      if (active) return active;

      const promise = runSync(key, syncOptions?.unreadCountHint).finally(() => {
        if (inFlight.get(key) === promise) {
          inFlight.delete(key);
        }
      });
      inFlight.set(key, promise);
      return promise;
    },

    async clearSession(userId, companyId) {
      const key = localNotificationStorageKey(userId, companyId);
      hydratedKeys.delete(key);
      await Promise.all([
        storage.removeItem(key).catch(() => undefined),
        driver.clearAll().catch(() => undefined),
      ]);
    },
  };
}

/**
 * Clear persisted local-notification tracking state and device tray alerts
 * whenever the authenticated user signs out or switches account/tenant.
 */
export function bindAuthLocalNotificationReset(
  store: StoreApi<AuthState>,
  service: Pick<LocalNotificationSyncService, "clearSession">,
): () => void {
  let previousUserId = store.getState().session?.user.id ?? null;
  let previousCompanyId = store.getState().session?.companyId ?? null;

  return store.subscribe((state) => {
    const nextUserId = state.session?.user.id ?? null;
    const nextCompanyId = state.session?.companyId ?? null;

    if (
      previousUserId !== null &&
      (nextUserId !== previousUserId || nextCompanyId !== previousCompanyId)
    ) {
      const staleUserId = previousUserId;
      const staleCompanyId = previousCompanyId;
      void service.clearSession(staleUserId, staleCompanyId).catch(() => undefined);
    }

    previousUserId = nextUserId;
    previousCompanyId = nextCompanyId;
  });
}
