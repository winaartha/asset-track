import assert from "node:assert/strict";
import { test } from "node:test";

import {
  formatNotificationTime,
  formatUnreadBadge,
  notificationTypeMeta,
} from "../src/lib/notification-display.ts";

test("notificationTypeMeta maps known types and falls back safely", () => {
  assert.deepEqual(notificationTypeMeta("borrowing_request"), {
    icon: "↔",
    label: "Peminjaman",
  });
  assert.deepEqual(notificationTypeMeta("asset"), { icon: "📦", label: "Aset" });
  assert.deepEqual(notificationTypeMeta("subscription"), {
    icon: "💳",
    label: "Langganan",
  });
  assert.deepEqual(notificationTypeMeta("unknown_type"), {
    icon: "🔔",
    label: "Notifikasi",
  });
  assert.deepEqual(notificationTypeMeta(null), { icon: "🔔", label: "Notifikasi" });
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
