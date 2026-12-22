import assert from "node:assert/strict";
import { test } from "node:test";

import { createMemoryStorage } from "../src/lib/key-value.ts";
import {
  bindAuthLocalNotificationReset,
  createLocalNotificationSync,
  detectNewNotifications,
  localNotificationStorageKey,
  resolveNotificationTapTarget,
  type LocalNotificationCandidate,
  type LocalNotificationDriver,
  type LocalNotificationPayload,
} from "../src/lib/local-notifications-core.ts";
import type { Session } from "../src/lib/session.ts";
import { createTokenStore } from "../src/lib/token-store.ts";
import { createAuthStore } from "../src/store/auth-store.ts";

function makeNotification(
  overrides: Partial<LocalNotificationCandidate> & { id: string },
): LocalNotificationCandidate {
  return {
    title: `Title ${overrides.id}`,
    body: `Body ${overrides.id}`,
    is_read: false,
    created_at: "2026-12-22T09:00:00.000Z",
    reference_type: "borrowing_request",
    reference_id: `ref-${overrides.id}`,
    ...overrides,
  };
}

function createFakeDriver(options?: {
  supported?: boolean;
  permissionGranted?: boolean;
}) {
  const scheduled: LocalNotificationPayload[] = [];
  let clearCount = 0;
  let permissionCalls = 0;

  const driver: LocalNotificationDriver = {
    isSupported: () => options?.supported ?? true,
    async ensurePermission() {
      permissionCalls += 1;
      return options?.permissionGranted ?? true;
    },
    async scheduleLocal(payload) {
      scheduled.push(payload);
    },
    async clearAll() {
      clearCount += 1;
    },
  };

  return {
    driver,
    scheduled,
    get clearCount() {
      return clearCount;
    },
    get permissionCalls() {
      return permissionCalls;
    },
  };
}

test("first hydration records baseline without spamming historical unread items", () => {
  const history = [
    makeNotification({ id: "n-1", created_at: "2026-12-22T08:00:00.000Z" }),
    makeNotification({ id: "n-2", created_at: "2026-12-22T08:30:00.000Z" }),
    makeNotification({
      id: "n-read",
      is_read: true,
      created_at: "2026-12-22T08:45:00.000Z",
    }),
  ];

  const first = detectNewNotifications(history, null);
  assert.deepEqual(first.toNotify, []);
  assert.equal(first.nextCursor.hydrated, true);
  assert.equal(first.nextCursor.lastSeenAt, "2026-12-22T08:30:00.000Z");
  assert.deepEqual(first.nextCursor.seenIds, ["n-2", "n-1"]);
});

test("subsequent sync detects only unseen newer unread items in chronological order", () => {
  const initial = [
    makeNotification({ id: "n-1", created_at: "2026-12-22T08:00:00.000Z" }),
  ];
  const { nextCursor: cursor1 } = detectNewNotifications(initial, null);

  const incoming = [
    makeNotification({ id: "n-3", created_at: "2026-12-22T09:10:00.000Z" }),
    makeNotification({ id: "n-2", created_at: "2026-12-22T09:05:00.000Z" }),
    makeNotification({ id: "n-1", created_at: "2026-12-22T08:00:00.000Z" }),
    makeNotification({
      id: "n-old-unseen",
      created_at: "2026-12-22T07:00:00.000Z",
    }),
  ];

  const second = detectNewNotifications(incoming, cursor1);
  assert.deepEqual(
    second.toNotify.map((item) => item.id),
    ["n-2", "n-3"],
  );
  assert.equal(second.nextCursor.lastSeenAt, "2026-12-22T09:10:00.000Z");

  // Re-running with the exact same list triggers nothing.
  const third = detectNewNotifications(incoming, second.nextCursor);
  assert.deepEqual(third.toNotify, []);
});

test("sync service schedules new unread notifications once and skips duplicates", async () => {
  const storage = createMemoryStorage();
  const fake = createFakeDriver();
  let serverItems: LocalNotificationCandidate[] = [
    makeNotification({ id: "old-1", created_at: "2026-12-22T08:00:00.000Z" }),
  ];

  const service = createLocalNotificationSync({
    storage,
    driver: fake.driver,
    fetchUnreadNotifications: async () => serverItems,
  });

  // First sync: baseline hydration, zero alerts.
  const hydrateResult = await service.sync("user-1", "company-1");
  assert.deepEqual(hydrateResult, { notifiedCount: 0, hydrated: true });
  assert.equal(fake.scheduled.length, 0);

  // New notification arrives.
  serverItems = [
    makeNotification({
      id: "new-1",
      title: "Pengajuan Disetujui",
      body: "Peminjaman Laptop disetujui",
      created_at: "2026-12-22T09:00:00.000Z",
      reference_type: "borrowing_request",
      reference_id: "borrow-42",
    }),
    ...serverItems,
  ];

  const poll1 = await service.sync("user-1", "company-1");
  assert.deepEqual(poll1, { notifiedCount: 1, hydrated: false });
  assert.equal(fake.scheduled.length, 1);
  assert.deepEqual(fake.scheduled[0], {
    notificationId: "new-1",
    title: "Pengajuan Disetujui",
    body: "Peminjaman Laptop disetujui",
    data: {
      notificationId: "new-1",
      referenceType: "borrowing_request",
      referenceId: "borrow-42",
    },
  });

  // Polling again with the same unread list does not duplicate.
  const poll2 = await service.sync("user-1", "company-1");
  assert.deepEqual(poll2, { notifiedCount: 0, hydrated: false });
  assert.equal(fake.scheduled.length, 1);
});

test("sync service is a safe no-op on unsupported platform (web) and when permission is denied", async () => {
  const webStorage = createMemoryStorage();
  const webFake = createFakeDriver({ supported: false });
  let webFetches = 0;

  const webService = createLocalNotificationSync({
    storage: webStorage,
    driver: webFake.driver,
    fetchUnreadNotifications: async () => {
      webFetches += 1;
      return [makeNotification({ id: "n-1" })];
    },
  });

  assert.deepEqual(await webService.sync("user-1", "company-1"), {
    notifiedCount: 0,
    hydrated: false,
  });
  assert.equal(webFetches, 0);
  assert.equal(webFake.scheduled.length, 0);

  // Permission denied: hydrates and advances cursor safely without throwing or scheduling.
  const deniedStorage = createMemoryStorage();
  const deniedFake = createFakeDriver({ permissionGranted: false });
  let items: LocalNotificationCandidate[] = [];
  const deniedService = createLocalNotificationSync({
    storage: deniedStorage,
    driver: deniedFake.driver,
    fetchUnreadNotifications: async () => items,
  });

  await deniedService.sync("user-1", "company-1");
  items = [makeNotification({ id: "n-2", created_at: "2026-12-22T10:00:00.000Z" })];

  const result = await deniedService.sync("user-1", "company-1");
  assert.deepEqual(result, { notifiedCount: 0, hydrated: false });
  assert.equal(deniedFake.permissionCalls, 1);
  assert.equal(deniedFake.scheduled.length, 0);
});

test("storage keys are isolated per user and company and cleared on sign out or account switch", async () => {
  const storage = createMemoryStorage();
  const tokenStore = createTokenStore(storage);
  const store = createAuthStore({ tokenStore, sessionStore: storage });
  const fake = createFakeDriver();

  const service = createLocalNotificationSync({
    storage,
    driver: fake.driver,
    fetchUnreadNotifications: async () => [makeNotification({ id: "n-1" })],
  });

  const userOne: Session = {
    user: { id: "user-1", email: "one@example.com", name: "User One" },
    role: "company_owner",
    companyId: "company-1",
    officeId: null,
  };
  const userTwo: Session = {
    user: { id: "user-2", email: "two@example.com", name: "User Two" },
    role: "office_admin",
    companyId: "company-2",
    officeId: "office-2",
  };

  const unsubscribe = bindAuthLocalNotificationReset(store, service);

  await store.getState().signIn(userOne, { accessToken: "a", refreshToken: "r" });
  await service.sync("user-1", "company-1");

  const keyOne = localNotificationStorageKey("user-1", "company-1");
  assert.notEqual(await storage.getItem(keyOne), null);

  // Signing out wipes the previous user's cursor and clears tray notifications.
  await store.getState().signOut();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(await storage.getItem(keyOne), null);
  assert.equal(fake.clearCount, 1);

  // Switching directly to another tenant also cleans up the previous session.
  store.getState().setSession(userOne);
  await service.sync("user-1", "company-1");
  assert.notEqual(await storage.getItem(keyOne), null);

  store.getState().setSession(userTwo);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(await storage.getItem(keyOne), null);
  assert.equal(fake.clearCount, 2);

  unsubscribe();
});

test("tap target resolution maps known references and falls back to notifications inbox", () => {
  assert.deepEqual(
    resolveNotificationTapTarget({
      notificationId: "notif-1",
      referenceType: "borrowing_request",
      referenceId: "borrow-1",
    }),
    {
      pathname: "/(app)/(tabs)/borrowings",
      params: { referenceId: "borrow-1" },
      notificationId: "notif-1",
    },
  );

  assert.deepEqual(
    resolveNotificationTapTarget({
      notificationId: "notif-2",
      referenceType: "asset",
      referenceId: "asset-9",
    }),
    {
      pathname: "/(app)/(tabs)/assets",
      params: { referenceId: "asset-9" },
      notificationId: "notif-2",
    },
  );

  assert.deepEqual(
    resolveNotificationTapTarget({
      notificationId: "notif-3",
      referenceType: "subscription",
      referenceId: "sub-1",
    }),
    {
      pathname: "/(app)/subscription",
      params: { referenceId: "sub-1" },
      notificationId: "notif-3",
    },
  );

  // Fallback to inbox when reference is unknown or missing.
  assert.deepEqual(
    resolveNotificationTapTarget({
      notificationId: "notif-4",
      referenceType: "unknown_type",
      referenceId: "x-1",
    }),
    {
      pathname: "/(app)/notifications",
      notificationId: "notif-4",
    },
  );

  assert.deepEqual(resolveNotificationTapTarget(null), {
    pathname: "/(app)/notifications",
    notificationId: null,
  });
});
