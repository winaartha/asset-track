import assert from "node:assert/strict";
import { test } from "node:test";

import { resolveNotificationLink } from "../src/lib/notification-link.ts";

test("notifications deep-link to the list screen for each reference type", () => {
  assert.deepEqual(resolveNotificationLink("borrowing_request", "borrowing-1"), {
    pathname: "/(app)/(tabs)/borrowings",
    params: { referenceId: "borrowing-1" },
    targetLabel: "daftar peminjaman",
  });
  assert.deepEqual(resolveNotificationLink("asset", "asset-1"), {
    pathname: "/(app)/(tabs)/assets",
    params: { referenceId: "asset-1" },
    targetLabel: "daftar aset",
  });
  assert.deepEqual(resolveNotificationLink("subscription", "subscription-1"), {
    pathname: "/(app)/subscription",
    params: { referenceId: "subscription-1" },
    targetLabel: "langganan",
  });
});

test("unknown or incomplete references resolve to no target", () => {
  assert.equal(resolveNotificationLink("unknown_type", "id-1"), null);
  assert.equal(resolveNotificationLink("asset", null), null);
  assert.equal(resolveNotificationLink(null, "asset-1"), null);
  assert.equal(resolveNotificationLink(undefined, undefined), null);
});
