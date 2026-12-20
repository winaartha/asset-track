import assert from "node:assert/strict";
import { test } from "node:test";

import {
  borrowingCreateSchema,
  canSelectTargetOffice,
  defaultBorrowingDates,
  toBorrowingCreateRequest,
  type BorrowingCreateFormValues,
} from "../src/lib/validation/borrowing.ts";

const OFFICE_A = "11111111-1111-4111-8111-111111111111";
const OFFICE_B = "22222222-2222-4222-8222-222222222222";
const ASSET_1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ASSET_2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function validValues(
  overrides: Partial<BorrowingCreateFormValues> = {},
): BorrowingCreateFormValues {
  return {
    source_office_id: OFFICE_A,
    target_office_id: OFFICE_B,
    asset_ids: [ASSET_1],
    requested_start_date: "2026-06-01",
    expected_return_date: "2026-06-08",
    reason: "Kebutuhan proyek cabang selama 1 minggu",
    ...overrides,
  };
}

test("canSelectTargetOffice allows company-wide roles and restricts office roles", () => {
  assert.equal(canSelectTargetOffice("company_owner"), true);
  assert.equal(canSelectTargetOffice("company_admin"), true);
  assert.equal(canSelectTargetOffice("office_admin"), false);
  assert.equal(canSelectTargetOffice("inventory_manager"), false);
});

test("borrowingCreateSchema accepts valid multi-asset payload and same-day return", () => {
  const result = borrowingCreateSchema.safeParse(
    validValues({
      asset_ids: [ASSET_1, ASSET_2],
      requested_start_date: "2026-06-01",
      expected_return_date: "2026-06-01",
    }),
  );
  assert.equal(result.success, true);
});

test("borrowingCreateSchema requires at least one valid asset UUID", () => {
  const empty = borrowingCreateSchema.safeParse(validValues({ asset_ids: [] }));
  assert.equal(empty.success, false);
  if (!empty.success) {
    assert.ok(
      empty.error.issues.some((issue) => issue.path[0] === "asset_ids"),
    );
  }

  const malformed = borrowingCreateSchema.safeParse(
    validValues({ asset_ids: ["not-a-uuid"] }),
  );
  assert.equal(malformed.success, false);
});

test("borrowingCreateSchema rejects identical source and target offices", () => {
  const same = borrowingCreateSchema.safeParse(
    validValues({
      source_office_id: OFFICE_A,
      target_office_id: OFFICE_A,
    }),
  );
  assert.equal(same.success, false);
  if (!same.success) {
    assert.ok(
      same.error.issues.some(
        (issue) =>
          issue.path[0] === "source_office_id" &&
          /tidak boleh sama/i.test(issue.message),
      ),
    );
  }
});

test("borrowingCreateSchema validates ISO date format and return >= start date", () => {
  const invalidFormat = borrowingCreateSchema.safeParse(
    validValues({ requested_start_date: "2026-02-30" }),
  );
  assert.equal(invalidFormat.success, false);

  const reversed = borrowingCreateSchema.safeParse(
    validValues({
      requested_start_date: "2026-06-10",
      expected_return_date: "2026-06-05",
    }),
  );
  assert.equal(reversed.success, false);
  if (!reversed.success) {
    assert.ok(
      reversed.error.issues.some(
        (issue) =>
          issue.path[0] === "expected_return_date" &&
          /setelah tanggal pinjam/i.test(issue.message),
      ),
    );
  }
});

test("borrowingCreateSchema requires non-empty reason within 500 chars", () => {
  const blank = borrowingCreateSchema.safeParse(validValues({ reason: "   " }));
  assert.equal(blank.success, false);

  const tooLong = borrowingCreateSchema.safeParse(
    validValues({ reason: "a".repeat(501) }),
  );
  assert.equal(tooLong.success, false);
});

test("toBorrowingCreateRequest deduplicates assets and trims fields", () => {
  const dto = toBorrowingCreateRequest(
    validValues({
      asset_ids: [ASSET_1, ASSET_2, ASSET_1],
      reason: "  Audit tahunan  ",
    }),
  );
  assert.deepEqual(dto.asset_ids, [ASSET_1, ASSET_2]);
  assert.equal(dto.reason, "Audit tahunan");
});

test("defaultBorrowingDates returns a 7-day UTC window", () => {
  const dates = defaultBorrowingDates(new Date("2026-06-01T10:00:00Z"));
  assert.deepEqual(dates, {
    requested_start_date: "2026-06-01",
    expected_return_date: "2026-06-08",
  });
});
