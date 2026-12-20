import assert from "node:assert/strict";
import { test } from "node:test";

import {
  BORROWING_ACTIVE_STATUSES,
  BORROWING_HISTORY_STATUSES,
  BORROWING_STATUS_KEYS,
  BORROWING_TAB_OPTIONS,
  borrowingDateRangeLabel,
  borrowingDirectionForTab,
  borrowingEmptyCopy,
  borrowingItemCountLabel,
  borrowingListQuery,
  borrowingLockFromSubscription,
  borrowingRouteLabel,
  borrowingStatusToken,
  matchesBorrowingTab,
  type BorrowingLockSourceLike,
} from "../src/lib/borrowing-format.ts";
import { borrowingStatusBadge } from "../src/theme/tokens.ts";

function lockSource(
  overrides: Partial<BorrowingLockSourceLike> = {},
): BorrowingLockSourceLike {
  return {
    soft_locked: false,
    plan: {
      code: "pro",
      name: "Pro",
      inter_office_borrowing: true,
    },
    ...overrides,
  };
}

test("borrowing status badges cover all 11 documented keys and degrade safely", () => {
  assert.deepEqual(
    [...BORROWING_STATUS_KEYS],
    Object.keys(borrowingStatusBadge),
  );
  assert.equal(BORROWING_STATUS_KEYS.length, 11);

  assert.equal(borrowingStatusToken("pending_approval").label, "Pending Approval");
  assert.equal(borrowingStatusToken("ready_for_handover").label, "Ready for Handover");
  assert.equal(borrowingStatusToken("partially_returned").label, "Partially Returned");
  assert.equal(borrowingStatusToken("overdue").label, "Overdue");
  assert.equal(borrowingStatusToken("completed").label, "Completed");

  assert.equal(borrowingStatusToken("unknown_state").label, "unknown_state");
  assert.equal(borrowingStatusToken("").label, "—");
});

test("active and history status groups partition all 11 borrowing statuses", () => {
  const combined = [
    ...BORROWING_ACTIVE_STATUSES,
    ...BORROWING_HISTORY_STATUSES,
  ].sort();
  const expected = [...BORROWING_STATUS_KEYS].sort();
  assert.deepEqual(combined, expected);

  const overlap = BORROWING_ACTIVE_STATUSES.filter((status) =>
    BORROWING_HISTORY_STATUSES.includes(status),
  );
  assert.deepEqual(overlap, []);
});

test("tab direction and client-side status filters behave as specified", () => {
  assert.deepEqual(
    BORROWING_TAB_OPTIONS.map((t) => t.label),
    ["Masuk", "Keluar", "Aktif", "Riwayat"],
  );
  assert.equal(borrowingDirectionForTab("incoming"), "incoming");
  assert.equal(borrowingDirectionForTab("outgoing"), "outgoing");
  assert.equal(borrowingDirectionForTab("active"), "all");
  assert.equal(borrowingDirectionForTab("history"), "all");

  for (const status of BORROWING_ACTIVE_STATUSES) {
    assert.equal(matchesBorrowingTab(status, "active"), true);
    assert.equal(matchesBorrowingTab(status, "history"), false);
    assert.equal(matchesBorrowingTab(status, "incoming"), true);
    assert.equal(matchesBorrowingTab(status, "outgoing"), true);
  }

  for (const status of BORROWING_HISTORY_STATUSES) {
    assert.equal(matchesBorrowingTab(status, "active"), false);
    assert.equal(matchesBorrowingTab(status, "history"), true);
    assert.equal(matchesBorrowingTab(status, "incoming"), true);
    assert.equal(matchesBorrowingTab(status, "outgoing"), true);
  }
});

test("borrowing list query maps direction, pagination, and trimmed search", () => {
  assert.deepEqual(borrowingListQuery("incoming", "   ", 0, 20), {
    limit: 20,
    offset: 0,
    direction: "incoming",
  });
  assert.deepEqual(borrowingListQuery("history", "  BRW-001 ", 20, 20), {
    limit: 20,
    offset: 20,
    direction: "all",
    q: "BRW-001",
  });
});

test("route, item count, and date range labels format cleanly", () => {
  assert.equal(
    borrowingRouteLabel("Kantor Pusat", "Cabang Bali"),
    "Kantor Pusat → Cabang Bali",
  );
  assert.equal(borrowingRouteLabel("  ", null), "— → —");

  assert.equal(borrowingItemCountLabel(3, 3), "3 aset");
  assert.equal(borrowingItemCountLabel(3, 1), "1/3 aset aktif");
  assert.equal(borrowingItemCountLabel(3, 0), "3 aset");
  assert.equal(borrowingItemCountLabel(-2), "0 aset");

  assert.equal(
    borrowingDateRangeLabel("2026-05-12", "2026-05-19"),
    "12 Mei 2026 – 19 Mei 2026",
  );
  assert.equal(borrowingDateRangeLabel(null, null), "—");
});

test("borrowing lock detects Soft Lock and Free Tier while keeping Pro/Enterprise open", () => {
  assert.equal(borrowingLockFromSubscription(null).locked, false);
  assert.equal(borrowingLockFromSubscription(undefined).locked, false);
  assert.equal(borrowingLockFromSubscription(lockSource()).locked, false);

  const freePlan = borrowingLockFromSubscription(
    lockSource({
      plan: { code: "free", name: "Free", inter_office_borrowing: false },
    }),
  );
  assert.equal(freePlan.locked, true);
  assert.equal(freePlan.reason, "plan_tier");
  assert.equal(freePlan.title, "Fitur Peminjaman Terkunci");
  assert.match(freePlan.message, /Pro/);

  const softLocked = borrowingLockFromSubscription(
    lockSource({
      soft_locked: true,
      plan: { code: "free", name: "Free", inter_office_borrowing: false },
    }),
  );
  assert.equal(softLocked.locked, true);
  assert.equal(softLocked.reason, "soft_locked");
  assert.equal(softLocked.title, "Soft Lock Aktif");
  assert.match(softLocked.message, /riwayat peminjaman tetap dapat dibaca/);
});

test("empty copy adapts to search and each tab", () => {
  assert.match(borrowingEmptyCopy("incoming", true).title, /Cocok/);
  assert.match(borrowingEmptyCopy("incoming", false).title, /Masuk/);
  assert.match(borrowingEmptyCopy("outgoing", false).title, /Keluar/);
  assert.match(borrowingEmptyCopy("active", false).title, /Aktif/);
  assert.match(borrowingEmptyCopy("history", false).title, /Riwayat/);
});
