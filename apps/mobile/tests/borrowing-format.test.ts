import assert from "node:assert/strict";
import { test } from "node:test";

import {
  availableBorrowingActions,
  borrowingCardAccessibilityLabel,
  borrowingErrorText,
  borrowingItemCountLabel,
  borrowingItemStatusBadge,
  borrowingListQuery,
  borrowingLockFromSubscription,
  borrowingRouteLabel,
  borrowingSides,
  borrowingStatusBadgeFor,
  borrowingStatusFilters,
  borrowingTimeline,
  buildReturnInspection,
  classifyReceiveScan,
  defaultBorrowingStatusFilter,
  initialBorrowingFilters,
  inspectionConfirmCopy,
  primaryBorrowingAction,
  scannedAssetId,
  todayIsoDate,
  type BorrowingDetailLike,
} from "../src/lib/borrowing-format.ts";
import { borrowingStatusBadge } from "../src/theme/tokens.ts";

const BALI = "11111111-1111-4111-8111-111111111111";
const JAKARTA = "22222222-2222-4222-8222-222222222222";
const SURABAYA = "33333333-3333-4333-8333-333333333333";

function detail(
  overrides: Partial<BorrowingDetailLike> = {},
): BorrowingDetailLike {
  return {
    status: "pending_approval",
    source_office_id: BALI,
    target_office_id: JAKARTA,
    expected_return_date: "2027-01-10",
    items: [
      {
        id: "item-1",
        asset_id: "asset-1",
        asset_code: "AST-BALI-0001",
        asset_name: "Laptop 1",
        status: "pending",
      },
      {
        id: "item-2",
        asset_id: "asset-2",
        asset_code: "AST-BALI-0002",
        asset_name: "Laptop 2",
        status: "pending",
      },
    ],
    extensions: [],
    ...overrides,
  };
}

test("header and item badges reuse the style-guide tokens with safe fallbacks", () => {
  assert.equal(
    borrowingStatusBadgeFor("overdue"),
    borrowingStatusBadge.overdue,
  );
  assert.equal(borrowingStatusBadgeFor("mystery").label, "mystery");
  assert.equal(borrowingStatusBadgeFor("").label, "—");

  assert.equal(borrowingItemStatusBadge("pending").label, "Pending");
  assert.equal(
    borrowingItemStatusBadge("borrowed"),
    borrowingStatusBadge.borrowed,
  );
  assert.equal(
    borrowingItemStatusBadge("returned_good").label,
    "Returned · Good",
  );
  assert.equal(
    borrowingItemStatusBadge("returned_damaged").label,
    "Returned · Damaged",
  );
  assert.equal(
    borrowingItemStatusBadge("lost").color,
    borrowingStatusBadge.overdue.color,
  );
});

test("tabs map to direction and a single server-side status filter", () => {
  assert.deepEqual(
    borrowingListQuery(initialBorrowingFilters("incoming"), 0, 20),
    {
      limit: 20,
      offset: 0,
      direction: "incoming",
    },
  );
  assert.deepEqual(
    borrowingListQuery(
      { tab: "outgoing", status: "pending_approval", search: "  BRW-01 " },
      20,
      20,
    ),
    {
      limit: 20,
      offset: 20,
      direction: "outgoing",
      status: "pending_approval",
      q: "BRW-01",
    },
  );
  assert.deepEqual(
    borrowingListQuery(initialBorrowingFilters("active"), 0, 20),
    {
      limit: 20,
      offset: 0,
      direction: "all",
      status: "borrowed",
    },
  );
  assert.equal(defaultBorrowingStatusFilter("history"), "completed");
  assert.ok(!borrowingStatusFilters("active").includes("all"));
  assert.ok(!borrowingStatusFilters("history").includes("pending_approval"));
  assert.equal(borrowingStatusFilters("incoming")[0], "all");
});

test("card copy shows route, partial-return count, and an accessible summary", () => {
  const summary = {
    request_code: "BRW-2026-0001",
    source_office_name: "Kantor Bali",
    target_office_name: "Kantor Jakarta",
    requested_start_date: "2026-12-21",
    expected_return_date: "2027-01-10",
    item_count: 3,
    active_item_count: 1,
    status: "partially_returned",
  };
  assert.equal(borrowingRouteLabel(summary), "Kantor Bali → Kantor Jakarta");
  assert.equal(borrowingItemCountLabel(summary), "3 aset · 1 belum kembali");
  assert.equal(
    borrowingItemCountLabel({ ...summary, status: "borrowed" }),
    "3 aset",
  );
  assert.match(
    borrowingCardAccessibilityLabel(summary),
    /BRW-2026-0001.*Partially Returned/,
  );
});

test("Free Tier and Soft Lock lock request creation with distinct copy", () => {
  assert.equal(borrowingLockFromSubscription(null).locked, false);

  const free = borrowingLockFromSubscription({
    soft_locked: false,
    plan: { name: "Free", inter_office_borrowing: false },
  });
  assert.equal(free.reason, "plan");
  assert.equal(free.title, "Fitur Peminjaman Terkunci");

  const softLocked = borrowingLockFromSubscription({
    soft_locked: true,
    plan: { name: "Pro", inter_office_borrowing: true },
  });
  assert.equal(softLocked.reason, "soft_locked");
  assert.match(softLocked.message, /pengembalian/);

  assert.equal(
    borrowingLockFromSubscription({
      soft_locked: false,
      plan: { name: "Pro", inter_office_borrowing: true },
    }).locked,
    false,
  );
});

test("office-scoped actors act only for their own side; company roles for both", () => {
  const header = { source_office_id: BALI, target_office_id: JAKARTA };
  assert.deepEqual(
    borrowingSides({ role: "company_admin", officeId: null }, header),
    {
      source: true,
      target: true,
    },
  );
  assert.deepEqual(
    borrowingSides({ role: "office_admin", officeId: BALI }, header),
    {
      source: true,
      target: false,
    },
  );
  assert.deepEqual(
    borrowingSides({ role: "inventory_manager", officeId: SURABAYA }, header),
    {
      source: false,
      target: false,
    },
  );
  assert.deepEqual(
    borrowingSides({ role: "office_admin", officeId: null }, header),
    {
      source: false,
      target: false,
    },
  );
});

test("approve/reject belong to the source office approver, never Inventory Manager (AC-08)", () => {
  const pending = detail();
  const sourceAdmin = availableBorrowingActions(
    { role: "office_admin", officeId: BALI },
    pending,
  );
  assert.equal(sourceAdmin.approve, true);
  assert.equal(sourceAdmin.reject, true);
  assert.equal(sourceAdmin.cancel, false);

  const sourceManager = availableBorrowingActions(
    { role: "inventory_manager", officeId: BALI },
    pending,
  );
  assert.equal(sourceManager.approve, false);
  assert.equal(sourceManager.reject, false);

  const borrower = availableBorrowingActions(
    { role: "inventory_manager", officeId: JAKARTA },
    pending,
  );
  assert.equal(borrower.approve, false);
  assert.equal(borrower.cancel, true);
});

test("handover actions follow the status machine", () => {
  const sourceAdmin = { role: "office_admin" as const, officeId: BALI };
  const borrower = { role: "office_admin" as const, officeId: JAKARTA };

  assert.equal(
    availableBorrowingActions(sourceAdmin, detail({ status: "approved" }))
      .markReady,
    true,
  );
  assert.equal(
    availableBorrowingActions(borrower, detail({ status: "approved" }))
      .markReady,
    false,
  );

  const ready = detail({ status: "ready_for_handover" });
  assert.equal(availableBorrowingActions(borrower, ready).confirmReceive, true);
  assert.equal(
    availableBorrowingActions(sourceAdmin, ready).confirmReceive,
    false,
  );
  assert.equal(availableBorrowingActions(borrower, ready).cancel, true);
  assert.equal(
    availableBorrowingActions(borrower, detail({ status: "borrowed" })).cancel,
    false,
  );
});

test("extension, partial return, and inspection actions depend on item state", () => {
  const sourceAdmin = { role: "office_admin" as const, officeId: BALI };
  const borrower = { role: "inventory_manager" as const, officeId: JAKARTA };
  const partial = detail({
    status: "partially_returned",
    items: [
      {
        id: "item-1",
        asset_id: "asset-1",
        asset_code: "A1",
        asset_name: "Laptop 1",
        status: "return_requested",
      },
      {
        id: "item-2",
        asset_id: "asset-2",
        asset_code: "A2",
        asset_name: "Laptop 2",
        status: "borrowed",
      },
    ],
  });

  const borrowerActions = availableBorrowingActions(borrower, partial);
  assert.equal(borrowerActions.requestReturn, true);
  assert.equal(borrowerActions.requestExtension, true);
  assert.equal(borrowerActions.confirmReturn, false);

  const ownerActions = availableBorrowingActions(sourceAdmin, partial);
  assert.equal(ownerActions.confirmReturn, true);
  assert.equal(ownerActions.decideExtension, false);

  const withPendingExtension = {
    ...partial,
    extensions: [
      {
        id: "ext-1",
        status: "pending",
        requested_expected_return_date: "2027-02-01",
      },
    ],
  };
  assert.equal(
    availableBorrowingActions(borrower, withPendingExtension).requestExtension,
    false,
  );
  assert.equal(
    availableBorrowingActions(sourceAdmin, withPendingExtension)
      .decideExtension,
    true,
  );
  assert.equal(
    availableBorrowingActions(
      { role: "inventory_manager", officeId: BALI },
      withPendingExtension,
    ).decideExtension,
    false,
  );
});

test("return inspection requires a condition per item and notes for damaged/lost", () => {
  assert.equal(buildReturnInspection([], {}).ok, false);
  assert.deepEqual(
    buildReturnInspection(["item-1"], {
      "item-1": { condition: null, notes: "" },
    }),
    {
      ok: false,
      message: "Pilih kondisi untuk setiap aset yang dikembalikan.",
    },
  );
  assert.equal(
    buildReturnInspection(["item-1"], {
      "item-1": { condition: "lost", notes: "  " },
    }).ok,
    false,
  );

  const result = buildReturnInspection(["item-1", "item-2"], {
    "item-1": { condition: "good", notes: "" },
    "item-2": { condition: "damaged", notes: " Layar retak " },
  });
  assert.deepEqual(result, {
    ok: true,
    body: {
      items: [
        { borrowing_item_id: "item-1", condition: "good" },
        {
          borrowing_item_id: "item-2",
          condition: "damaged",
          notes: "Layar retak",
        },
      ],
    },
    damaged: 1,
    lost: 0,
  });

  assert.equal(inspectionConfirmCopy(0, 0), null);
  assert.match(
    inspectionConfirmCopy(1, 1)?.message ?? "",
    /Under Maintenance.*Lost/,
  );
});

test("receive scanner classifies matched, duplicate, and unexpected assets", () => {
  const expected = [
    "AAAAAAAA-0000-4000-8000-000000000001",
    "aaaaaaaa-0000-4000-8000-000000000002",
  ];
  assert.equal(
    classifyReceiveScan(expected, [], "aaaaaaaa-0000-4000-8000-000000000001"),
    "matched",
  );
  assert.equal(
    classifyReceiveScan(
      expected,
      ["aaaaaaaa-0000-4000-8000-000000000002"],
      "aaaaaaaa-0000-4000-8000-000000000002",
    ),
    "duplicate",
  );
  assert.equal(
    classifyReceiveScan(expected, [], "bbbbbbbb-0000-4000-8000-000000000009"),
    "unexpected",
  );
});

test("todayIsoDate uses the device-local calendar day", () => {
  assert.equal(todayIsoDate(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
});

test("borrowing errors map codes first, then 403/409", () => {
  assert.match(
    borrowingErrorText({ status: 501, code: "NOT_IMPLEMENTED" }) ?? "",
    /belum tersedia/,
  );
  assert.match(
    borrowingErrorText({ status: 403, code: "FEATURE_NOT_AVAILABLE" }) ?? "",
    /Pro/,
  );
  assert.match(
    borrowingErrorText({ status: 409, code: "SOMETHING" }) ?? "",
    /sudah berubah/,
  );
  assert.match(borrowingErrorText({ status: 403 }) ?? "", /wewenang/);
  assert.equal(borrowingErrorText({ status: 500 }), null);
  assert.equal(borrowingErrorText(null), null);
});

test("timeline lists only milestones that happened, with actors when known", () => {
  assert.deepEqual(
    borrowingTimeline({
      created_at: "2026-12-20T03:15:00Z",
      requested_by_name: " Rina ",
      approved_at: "2026-12-20T05:00:00Z",
      approved_by_name: null,
      ready_at: null,
      received_at: null,
      completed_at: null,
    }),
    [
      { label: "Diajukan", timestamp: "20 Des 2026, 03.15 UTC", actor: "Rina" },
      { label: "Disetujui", timestamp: "20 Des 2026, 05.00 UTC", actor: null },
    ],
  );
});

test("only one action is primary, chosen by workflow priority", () => {
  const none = {
    approve: false,
    reject: false,
    cancel: false,
    markReady: false,
    confirmReceive: false,
    requestExtension: false,
    decideExtension: false,
    requestReturn: false,
    confirmReturn: false,
  };
  assert.equal(primaryBorrowingAction(none), null);
  assert.equal(
    primaryBorrowingAction({ ...none, reject: true, cancel: true }),
    null,
  );
  assert.equal(
    primaryBorrowingAction({
      ...none,
      approve: true,
      reject: true,
      cancel: true,
    }),
    "approve",
  );
  assert.equal(
    primaryBorrowingAction({
      ...none,
      requestReturn: true,
      confirmReturn: true,
      decideExtension: true,
    }),
    "confirmReturn",
  );
  assert.equal(
    primaryBorrowingAction({
      ...none,
      requestExtension: true,
      requestReturn: true,
    }),
    "requestReturn",
  );
});

test("receive scanner accepts only AssetTrack labels and returns the asset id", () => {
  assert.equal(
    scannedAssetId("ASSETTRACK://assets/AAAAAAAA-0000-4000-8000-000000000001/"),
    "aaaaaaaa-0000-4000-8000-000000000001",
  );
  assert.equal(scannedAssetId("aaaaaaaa-0000-4000-8000-000000000001"), null);
  assert.equal(scannedAssetId("https://example.com/assets/1"), null);
});
