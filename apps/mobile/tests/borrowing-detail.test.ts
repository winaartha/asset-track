import assert from "node:assert/strict";
import { test } from "node:test";

import {
  BORROWING_ITEM_STATUS_KEYS,
  borrowingActionErrorText,
  borrowingAvailableActions,
  borrowingDetailTarget,
  borrowingItemStatusToken,
  borrowingTimeline,
  hasDamagedOrLostInspection,
  returnConditionMeta,
  validateExtensionInput,
  validateReasonInput,
  type BorrowingDetailLike,
} from "../src/lib/borrowing-detail.ts";
import type { BorrowingItemResponse } from "../src/lib/api";

const SOURCE_OFFICE = "11111111-1111-4111-8111-111111111111";
const TARGET_OFFICE = "22222222-2222-4222-8222-222222222222";
const OTHER_OFFICE = "33333333-3333-4333-8333-333333333333";
const REQUESTER_ID = "44444444-4444-4444-8444-444444444444";

function makeItem(
  overrides: Partial<BorrowingItemResponse> = {},
): BorrowingItemResponse {
  return {
    id: "item-1",
    asset_id: "asset-1",
    asset_code: "AST-001",
    asset_name: "Laptop ThinkPad",
    asset_condition: "good",
    asset_operational_status: "available",
    status: "pending",
    ...overrides,
  };
}

function makeDetail(
  overrides: Partial<BorrowingDetailLike> = {},
): BorrowingDetailLike {
  return {
    status: "pending_approval",
    source_office_id: SOURCE_OFFICE,
    target_office_id: TARGET_OFFICE,
    requested_by_user_id: REQUESTER_ID,
    items: [makeItem()],
    extensions: [],
    ...overrides,
  };
}

test("borrowingDetailTarget builds typed route params", () => {
  assert.deepEqual(borrowingDetailTarget("  req-123  "), {
    pathname: "/(app)/borrowings/[id]",
    params: { id: "req-123" },
  });
});

test("borrowingItemStatusToken covers all 11 item statuses with fallback", () => {
  assert.equal(BORROWING_ITEM_STATUS_KEYS.length, 11);
  for (const key of BORROWING_ITEM_STATUS_KEYS) {
    const token = borrowingItemStatusToken(key);
    assert.ok(token.label.length > 0);
    assert.ok(token.color.startsWith("#"));
  }
  assert.equal(borrowingItemStatusToken("returned_good").label, "Returned Good");
  assert.equal(borrowingItemStatusToken("returned_damaged").label, "Returned Damaged");
  assert.equal(borrowingItemStatusToken("lost").label, "Lost");
  assert.equal(borrowingItemStatusToken("unknown").label, "unknown");
  assert.equal(borrowingItemStatusToken("").label, "—");
});

test("AC-08: inventory_manager cannot approve or reject pending requests", () => {
  const detail = makeDetail({ status: "pending_approval" });

  const sourceInvMgr = borrowingAvailableActions(detail, {
    role: "inventory_manager",
    officeId: SOURCE_OFFICE,
  });
  assert.equal(sourceInvMgr.canApprove, false);
  assert.equal(sourceInvMgr.canReject, false);

  const sourceOfficeAdmin = borrowingAvailableActions(detail, {
    role: "office_admin",
    officeId: SOURCE_OFFICE,
  });
  assert.equal(sourceOfficeAdmin.canApprove, true);
  assert.equal(sourceOfficeAdmin.canReject, true);

  const companyAdmin = borrowingAvailableActions(detail, {
    role: "company_admin",
    officeId: null,
  });
  assert.equal(companyAdmin.canApprove, true);
  assert.equal(companyAdmin.canReject, true);

  const unrelatedOfficeAdmin = borrowingAvailableActions(detail, {
    role: "office_admin",
    officeId: OTHER_OFFICE,
  });
  assert.equal(unrelatedOfficeAdmin.canApprove, false);
  assert.equal(unrelatedOfficeAdmin.canReject, false);
});

test("handover, receive, extension, and partial return actions gate by office and status", () => {
  const approved = makeDetail({ status: "approved" });
  assert.equal(
    borrowingAvailableActions(approved, {
      role: "inventory_manager",
      officeId: SOURCE_OFFICE,
    }).canMarkReady,
    true,
  );
  assert.equal(
    borrowingAvailableActions(approved, {
      role: "office_admin",
      officeId: TARGET_OFFICE,
    }).canMarkReady,
    false,
  );

  const ready = makeDetail({ status: "ready_for_handover" });
  assert.equal(
    borrowingAvailableActions(ready, {
      role: "inventory_manager",
      officeId: TARGET_OFFICE,
    }).canConfirmReceive,
    true,
  );
  assert.equal(
    borrowingAvailableActions(ready, {
      role: "office_admin",
      officeId: SOURCE_OFFICE,
    }).canConfirmReceive,
    false,
  );

  const partial = makeDetail({
    status: "partially_returned",
    items: [
      makeItem({ id: "i1", status: "borrowed" }),
      makeItem({ id: "i2", status: "return_requested" }),
    ],
    extensions: [
      {
        id: "ext-1",
        borrowing_request_id: "req-1",
        previous_expected_return_date: "2026-06-08",
        requested_expected_return_date: "2026-06-15",
        reason: "Perlu tambahan waktu",
        status: "pending",
        created_at: "2026-06-06T08:00:00Z",
      },
    ],
  });

  const borrower = borrowingAvailableActions(partial, {
    role: "office_admin",
    officeId: TARGET_OFFICE,
  });
  assert.equal(borrower.canRequestReturn, true);
  assert.equal(borrower.returnableItems.length, 1);
  assert.equal(borrower.canRequestExtension, false); // pending extension exists
  assert.equal(borrower.canConfirmReturn, false);

  const lender = borrowingAvailableActions(partial, {
    role: "office_admin",
    officeId: SOURCE_OFFICE,
  });
  assert.equal(lender.canConfirmReturn, true);
  assert.equal(lender.inspectableItems.length, 1);
  assert.equal(lender.canReviewExtension, true);
});

test("borrowingTimeline renders chronological milestones and extensions", () => {
  const timeline = borrowingTimeline({
    status: "completed",
    created_at: "2026-06-01T08:00:00Z",
    requested_by_name: "Budi",
    approved_at: "2026-06-01T09:00:00Z",
    approved_by_name: "Siti",
    ready_at: "2026-06-01T10:00:00Z",
    handover_notes: "Di meja resepsionis",
    received_at: "2026-06-01T11:00:00Z",
    received_by_name: "Andi",
    completed_at: "2026-06-10T15:00:00Z",
    updated_at: "2026-06-10T15:00:00Z",
    rejection_reason: null,
    extensions: [
      {
        id: "ext-1",
        borrowing_request_id: "req-1",
        previous_expected_return_date: "2026-06-08",
        requested_expected_return_date: "2026-06-12",
        reason: "Event diperpanjang",
        status: "approved",
        created_at: "2026-06-07T08:00:00Z",
        reviewed_at: "2026-06-07T09:00:00Z",
      },
    ],
  });

  assert.deepEqual(
    timeline.map((e) => e.id),
    ["created", "approved", "ready", "received", "ext-ext-1", "completed"],
  );
  assert.match(timeline[0].timestamp, /1 Jun 2026, 08\.00 UTC/);
});

test("inspection confirmation check flags damaged or lost conditions", () => {
  assert.equal(hasDamagedOrLostInspection([{ condition: "good" }]), false);
  assert.equal(
    hasDamagedOrLostInspection([{ condition: "good" }, { condition: "damaged" }]),
    true,
  );
  assert.equal(hasDamagedOrLostInspection([{ condition: "lost" }]), true);
  assert.equal(returnConditionMeta("lost").destructive, true);
  assert.equal(returnConditionMeta("good").destructive, false);
});

test("reason and extension validators enforce required fields and later date", () => {
  assert.ok(validateReasonInput("   "));
  assert.equal(validateReasonInput("Alasan valid"), null);

  const badDate = validateExtensionInput("2026-06-08", "2026-06-08", "Perlu");
  assert.ok(badDate.dateError);
  assert.equal(badDate.reasonError, null);

  const valid = validateExtensionInput("2026-06-12", "2026-06-08", "Perlu");
  assert.equal(valid.dateError, null);
  assert.equal(valid.reasonError, null);
});

test("borrowingActionErrorText handles 403, 409, and known error codes", () => {
  assert.match(
    borrowingActionErrorText({ code: "BORROWING_APPROVAL_FORBIDDEN" }),
    /Office Admin kantor asal/i,
  );
  assert.match(
    borrowingActionErrorText({ status: 403 }),
    /tidak memiliki izin/i,
  );
  assert.match(
    borrowingActionErrorText({ status: 409 }),
    /konflik status/i,
  );
  assert.equal(
    borrowingActionErrorText({ status: 409, message: "Aset sedang dipinjam" }),
    "Aset sedang dipinjam",
  );
});
