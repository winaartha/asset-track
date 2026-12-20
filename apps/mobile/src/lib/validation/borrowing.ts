/**
 * Zod schemas for the borrowing forms (module 08, tasks 3.2–3.3).
 *
 * Limits mirror `app/modules/borrowings/schemas.py` (1–50 assets, reason
 * 1–1000 chars, notes ≤ 500) plus the workflow rules from the spec: one
 * source office → one different target office, no start date in the past,
 * and a return date on/after the start date. `today` is injected so the
 * rules stay deterministic in tests.
 */

import { z } from "zod";

import { isIsoDateString } from "../asset-form.ts";

export const BORROWING_MAX_ASSETS = 50;
export const BORROWING_REASON_MAX_LENGTH = 1000;

const ISO_DATE_MESSAGE = "Tanggal harus dalam format YYYY-MM-DD yang valid.";

function addIssue(
  context: z.RefinementCtx,
  path: (string | number)[],
  message: string,
): void {
  context.addIssue({ code: z.ZodIssueCode.custom, path, message });
}

const reasonField = z
  .string()
  .trim()
  .min(1, "Alasan wajib diisi.")
  .max(
    BORROWING_REASON_MAX_LENGTH,
    `Alasan maksimal ${BORROWING_REASON_MAX_LENGTH} karakter.`,
  );

const borrowingFormBaseSchema = z.object({
  source_office_id: z
    .string()
    .trim()
    .min(1, "Kantor asal wajib dipilih.")
    .uuid("ID kantor asal tidak valid."),
  target_office_id: z
    .string()
    .trim()
    .min(1, "Kantor peminjam wajib dipilih.")
    .uuid("ID kantor peminjam tidak valid."),
  asset_ids: z
    .array(z.string().uuid("ID aset tidak valid."))
    .min(1, "Pilih minimal 1 aset untuk dipinjam.")
    .max(
      BORROWING_MAX_ASSETS,
      `Maksimal ${BORROWING_MAX_ASSETS} aset per permintaan.`,
    ),
  requested_start_date: z.string().trim(),
  expected_return_date: z.string().trim(),
  reason: reasonField,
});

export type BorrowingFormValues = z.infer<typeof borrowingFormBaseSchema>;

export const EMPTY_BORROWING_FORM_VALUES: BorrowingFormValues = {
  source_office_id: "",
  target_office_id: "",
  asset_ids: [],
  requested_start_date: "",
  expected_return_date: "",
  reason: "",
};

/**
 * Create Borrowing Request form (task 3.2).
 */
export function createBorrowingFormSchema(today: string) {
  return borrowingFormBaseSchema.superRefine((values, context) => {
    if (
      values.source_office_id &&
      values.source_office_id === values.target_office_id
    ) {
      addIssue(
        context,
        ["source_office_id"],
        "Kantor asal harus berbeda dari kantor peminjam.",
      );
    }

    if (new Set(values.asset_ids).size !== values.asset_ids.length) {
      addIssue(
        context,
        ["asset_ids"],
        "Aset yang sama tidak boleh dipilih dua kali.",
      );
    }

    const startValid = isIsoDateString(values.requested_start_date);
    if (!values.requested_start_date) {
      addIssue(
        context,
        ["requested_start_date"],
        "Tanggal pinjam wajib diisi.",
      );
    } else if (!startValid) {
      addIssue(context, ["requested_start_date"], ISO_DATE_MESSAGE);
    } else if (values.requested_start_date < today) {
      addIssue(
        context,
        ["requested_start_date"],
        "Tanggal pinjam tidak boleh sebelum hari ini.",
      );
    }

    if (!values.expected_return_date) {
      addIssue(
        context,
        ["expected_return_date"],
        "Tanggal kembali wajib diisi.",
      );
    } else if (!isIsoDateString(values.expected_return_date)) {
      addIssue(context, ["expected_return_date"], ISO_DATE_MESSAGE);
    } else if (
      startValid &&
      values.expected_return_date < values.requested_start_date
    ) {
      addIssue(
        context,
        ["expected_return_date"],
        "Tanggal kembali tidak boleh sebelum tanggal pinjam.",
      );
    }
  });
}

/**
 * Structural `BorrowingCreateRequest` body built from parsed form values.
 */
export function toCreateBorrowingRequest(values: BorrowingFormValues): {
  source_office_id: string;
  target_office_id: string;
  asset_ids: string[];
  requested_start_date: string;
  expected_return_date: string;
  reason: string;
} {
  return {
    source_office_id: values.source_office_id,
    target_office_id: values.target_office_id,
    asset_ids: [...values.asset_ids],
    requested_start_date: values.requested_start_date,
    expected_return_date: values.expected_return_date,
    reason: values.reason.trim(),
  };
}

/**
 * Reject / cancel reason (`BorrowingReasonRequest`).
 */
export const borrowingReasonSchema = z.object({ reason: reasonField });
export type BorrowingReasonValues = z.infer<typeof borrowingReasonSchema>;

const extensionBaseSchema = z.object({
  new_expected_return_date: z.string().trim(),
  reason: reasonField,
});

export type BorrowingExtensionValues = z.infer<typeof extensionBaseSchema>;

/**
 * Request Extension: the new date must be valid, later than the current
 * expected return date, and not in the past.
 */
export function createBorrowingExtensionSchema(
  currentExpectedReturnDate: string,
  today: string,
) {
  return extensionBaseSchema.superRefine((values, context) => {
    const date = values.new_expected_return_date;
    if (!date) {
      addIssue(
        context,
        ["new_expected_return_date"],
        "Tanggal kembali baru wajib diisi.",
      );
    } else if (!isIsoDateString(date)) {
      addIssue(context, ["new_expected_return_date"], ISO_DATE_MESSAGE);
    } else if (date <= currentExpectedReturnDate) {
      addIssue(
        context,
        ["new_expected_return_date"],
        "Tanggal kembali baru harus setelah tanggal kembali saat ini.",
      );
    } else if (date < today) {
      addIssue(
        context,
        ["new_expected_return_date"],
        "Tanggal kembali baru tidak boleh sebelum hari ini.",
      );
    }
  });
}
