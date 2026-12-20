import assert from "node:assert/strict";
import { test } from "node:test";

import {
  BORROWING_MAX_ASSETS,
  borrowingReasonSchema,
  createBorrowingExtensionSchema,
  createBorrowingFormSchema,
  toCreateBorrowingRequest,
} from "../src/lib/validation/borrowing.ts";

const TODAY = "2026-12-20";
const BALI = "11111111-1111-4111-8111-111111111111";
const JAKARTA = "22222222-2222-4222-8222-222222222222";
const ASSET_1 = "aaaaaaaa-0000-4000-8000-000000000001";
const ASSET_2 = "aaaaaaaa-0000-4000-8000-000000000002";

function validForm(overrides: Record<string, unknown> = {}) {
  return {
    source_office_id: BALI,
    target_office_id: JAKARTA,
    asset_ids: [ASSET_1, ASSET_2],
    requested_start_date: "2026-12-21",
    expected_return_date: "2027-01-10",
    reason: "  Kebutuhan audit kantor Jakarta  ",
    ...overrides,
  };
}

function firstMessage(
  result: {
    success: boolean;
    error?: { issues: { path: (string | number)[]; message: string }[] };
  },
  field: string,
) {
  return result.error?.issues.find((issue) => issue.path[0] === field)?.message;
}

test("a complete multi-asset request parses and trims the reason", () => {
  const result = createBorrowingFormSchema(TODAY).safeParse(validForm());
  assert.equal(result.success, true);
  if (!result.success) return;
  assert.deepEqual(toCreateBorrowingRequest(result.data), {
    source_office_id: BALI,
    target_office_id: JAKARTA,
    asset_ids: [ASSET_1, ASSET_2],
    requested_start_date: "2026-12-21",
    expected_return_date: "2027-01-10",
    reason: "Kebutuhan audit kantor Jakarta",
  });
});

test("source and target office must differ", () => {
  const result = createBorrowingFormSchema(TODAY).safeParse(
    validForm({ target_office_id: BALI }),
  );
  assert.equal(
    firstMessage(result, "source_office_id"),
    "Kantor asal harus berbeda dari kantor peminjam.",
  );
});

test("asset selection needs 1–50 unique assets", () => {
  const schema = createBorrowingFormSchema(TODAY);
  assert.equal(
    firstMessage(schema.safeParse(validForm({ asset_ids: [] })), "asset_ids"),
    "Pilih minimal 1 aset untuk dipinjam.",
  );
  assert.equal(
    firstMessage(
      schema.safeParse(validForm({ asset_ids: [ASSET_1, ASSET_1] })),
      "asset_ids",
    ),
    "Aset yang sama tidak boleh dipilih dua kali.",
  );
  const tooMany = Array.from(
    { length: BORROWING_MAX_ASSETS + 1 },
    (_, index) => `aaaaaaaa-0000-4000-8000-${String(index).padStart(12, "0")}`,
  );
  assert.equal(
    firstMessage(
      schema.safeParse(validForm({ asset_ids: tooMany })),
      "asset_ids",
    ),
    `Maksimal ${BORROWING_MAX_ASSETS} aset per permintaan.`,
  );
});

test("dates must be valid, not in the past, and return on/after start", () => {
  const schema = createBorrowingFormSchema(TODAY);
  assert.equal(
    firstMessage(
      schema.safeParse(validForm({ requested_start_date: "2026-12-19" })),
      "requested_start_date",
    ),
    "Tanggal pinjam tidak boleh sebelum hari ini.",
  );
  assert.equal(
    firstMessage(
      schema.safeParse(validForm({ requested_start_date: "2026-02-30" })),
      "requested_start_date",
    ),
    "Tanggal harus dalam format YYYY-MM-DD yang valid.",
  );
  assert.equal(
    firstMessage(
      schema.safeParse(validForm({ expected_return_date: "2026-12-20" })),
      "expected_return_date",
    ),
    "Tanggal kembali tidak boleh sebelum tanggal pinjam.",
  );
  assert.equal(
    schema.safeParse(
      validForm({ requested_start_date: TODAY, expected_return_date: TODAY }),
    ).success,
    true,
  );
});

test("reject/cancel reason is required and capped at 1000 characters", () => {
  assert.equal(
    borrowingReasonSchema.safeParse({ reason: "   " }).success,
    false,
  );
  assert.equal(
    borrowingReasonSchema.safeParse({ reason: "x".repeat(1001) }).success,
    false,
  );
  assert.equal(
    borrowingReasonSchema.safeParse({ reason: "Aset dipakai audit" }).success,
    true,
  );
});

test("extension date must be after the current return date and not in the past", () => {
  const schema = createBorrowingExtensionSchema("2027-01-10", TODAY);
  assert.equal(
    firstMessage(
      schema.safeParse({
        new_expected_return_date: "2027-01-10",
        reason: "Proyek",
      }),
      "new_expected_return_date",
    ),
    "Tanggal kembali baru harus setelah tanggal kembali saat ini.",
  );
  assert.equal(
    firstMessage(
      createBorrowingExtensionSchema("2026-12-01", TODAY).safeParse({
        new_expected_return_date: "2026-12-10",
        reason: "Proyek",
      }),
      "new_expected_return_date",
    ),
    "Tanggal kembali baru tidak boleh sebelum hari ini.",
  );
  assert.equal(
    schema.safeParse({
      new_expected_return_date: "2027-01-20",
      reason: "Proyek diperpanjang",
    }).success,
    true,
  );
});
