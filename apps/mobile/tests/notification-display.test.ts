import assert from "node:assert/strict";
import { test } from "node:test";

import {
  formatNotificationTime,
  formatUnreadBadge,
  notificationTypeMeta,
} from "../src/lib/notification-display.ts";

test("notificationTypeMeta maps core types to Ionicons and semantic tones", () => {
  assert.deepEqual(notificationTypeMeta("borrowing_request"), {
    icon: "swap-horizontal-outline",
    label: "Peminjaman",
    tone: "primary",
  });
  assert.deepEqual(notificationTypeMeta("asset"), {
    icon: "cube-outline",
    label: "Aset",
    tone: "primary",
  });
  assert.deepEqual(notificationTypeMeta("subscription"), {
    icon: "card-outline",
    label: "Langganan",
    tone: "primary",
  });
  assert.deepEqual(notificationTypeMeta("unknown_type"), {
    icon: "notifications-outline",
    label: "Notifikasi",
    tone: "neutral",
  });
  assert.deepEqual(notificationTypeMeta(null), {
    icon: "notifications-outline",
    label: "Notifikasi",
    tone: "neutral",
  });
});

test("notificationTypeMeta covers all backend borrowing, asset, and subscription events", () => {
  const backendEvents = [
    "borrowing_request",
    "borrowing_requested",
    "borrowing_approved",
    "borrowing_rejected",
    "borrowing_conflict_rejected",
    "borrowing_cancelled",
    "borrowing_ready_for_handover",
    "borrowing_received",
    "borrowing_extension_requested",
    "borrowing_extension_approved",
    "borrowing_extension_rejected",
    "borrowing_return_requested",
    "borrowing_returned",
    "borrowing_due_tomorrow",
    "borrowing_due_today",
    "borrowing_overdue",
    "borrowing_expired",
    "borrowing_asset_lost",
    "asset",
    "asset_lost",
    "asset_damaged",
    "maintenance",
    "subscription",
    "billing",
    "payment_succeeded",
    "payment_failed",
    "subscription_past_due",
    "subscription_downgraded",
    "invitation",
  ];

  for (const eventType of backendEvents) {
    const meta = notificationTypeMeta(eventType);
    assert.notEqual(
      meta.label,
      "Notifikasi",
      `${eventType} should not fall back to generic label`,
    );
    assert.notEqual(
      meta.icon,
      "notifications-outline",
      `${eventType} should not fall back to generic icon`,
    );
    assert.match(meta.icon, /^[a-z0-9-]+$/);
  }
});

test("formatUnreadBadge caps counters and hides invalid values", () => {
  assert.equal(formatUnreadBadge(0), "0");
  assert.equal(formatUnreadBadge(-3), "0");
  assert.equal(formatUnreadBadge(Number.NaN), "0");
  assert.equal(formatUnreadBadge(7), "7");
  assert.equal(formatUnreadBadge(99), "99");
  assert.equal(formatUnreadBadge(100), "99+");
});

test("formatNotificationTime renders Indonesian relative timestamps", () => {
  // Local-time construction keeps the test deterministic in every timezone.
  const now = new Date(2026, 0, 15, 12, 0, 0);
  const at = (month: number, day: number, hour: number, minute: number, second = 0) =>
    new Date(2026, month, day, hour, minute, second).toISOString();

  assert.equal(formatNotificationTime(at(0, 15, 11, 59, 40), now), "Baru saja");
  assert.equal(formatNotificationTime(at(0, 15, 11, 55), now), "5 menit lalu");
  assert.equal(formatNotificationTime(at(0, 15, 10, 0), now), "2 jam lalu");
  assert.equal(formatNotificationTime(at(0, 12, 12, 0), now), "3 hari lalu");
  assert.equal(formatNotificationTime(at(0, 5, 12, 0), now), "5 Jan 2026");
});

test("formatNotificationTime treats future or invalid dates safely", () => {
  const now = new Date(2026, 0, 15, 12, 0, 0);
  const future = new Date(2026, 0, 15, 12, 5, 0).toISOString();

  assert.equal(formatNotificationTime(future, now), "Baru saja");
  assert.equal(formatNotificationTime("not-a-date", now), "");
});
