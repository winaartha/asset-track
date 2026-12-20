/**
 * Zod validation schema and form helpers for Create Borrowing Request
 * (module 08, task 3.2).
 *
 * Framework-free so every client-side constraint (min 1 asset, return date >=
 * start date, source_office_id !== target_office_id, ISO dates, reason length)
 * can be unit tested directly in Node.
 */

import { z } from "zod";

import type { BorrowingCreateRequest } from "../api";
import { isIsoDateString } from "../asset-form.ts";
import type { Role } from "../session.ts";

const COMPANY_WIDE_BORROWING_ROLES: ReadonlySet<Role> = new Set([
  "company_owner",
  "company_admin",
]);

/**
 * `company_owner` and `company_admin` choose `target_office_id` explicitly;
 * `office_admin` and `inventory_manager` borrow into their own assigned office.
 */
export function canSelectTargetOffice(role: Role): boolean {
  return COMPANY_WIDE_BORROWING_ROLES.has(role);
}

export const borrowingCreateSchema = z
  .object({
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
      .array(z.string().trim().uuid("ID aset tidak valid."))
      .min(1, "Pilih minimal 1 aset yang akan dipinjam."),
    requested_start_date: z
      .string()
      .trim()
      .min(1, "Tanggal mulai pinjam wajib diisi.")
      .refine(isIsoDateString, {
        message: "Tanggal pinjam harus berformat YYYY-MM-DD yang valid.",
      }),
    expected_return_date: z
      .string()
      .trim()
      .min(1, "Tanggal rencana kembali wajib diisi.")
      .refine(isIsoDateString, {
        message: "Tanggal kembali harus berformat YYYY-MM-DD yang valid.",
      }),
    reason: z
      .string()
      .trim()
      .min(1, "Alasan peminjaman wajib diisi.")
      .max(500, "Alasan peminjaman maksimal 500 karakter."),
  })
  .superRefine((values, ctx) => {
    if (
      values.source_office_id &&
      values.target_office_id &&
      values.source_office_id.toLowerCase() ===
        values.target_office_id.toLowerCase()
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["source_office_id"],
        message: "Kantor asal tidak boleh sama dengan kantor peminjam.",
      });
    }

    if (
      isIsoDateString(values.requested_start_date) &&
      isIsoDateString(values.expected_return_date) &&
      values.expected_return_date < values.requested_start_date
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["expected_return_date"],
        message:
          "Tanggal kembali harus sama dengan atau setelah tanggal pinjam.",
      });
    }
  });

export type BorrowingCreateFormValues = z.infer<typeof borrowingCreateSchema>;

/** Normalizes validated form values into `POST /api/v1/borrowings` payload. */
export function toBorrowingCreateRequest(
  values: BorrowingCreateFormValues,
): BorrowingCreateRequest {
  const uniqueAssets = Array.from(new Set(values.asset_ids.map((id) => id.trim())));
  return {
    source_office_id: values.source_office_id.trim(),
    target_office_id: values.target_office_id.trim(),
    asset_ids: uniqueAssets,
    requested_start_date: values.requested_start_date.trim(),
    expected_return_date: values.expected_return_date.trim(),
    reason: values.reason.trim(),
  };
}

function toIsoDate(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Default 7-day borrowing window starting today (UTC). */
export function defaultBorrowingDates(now: Date = new Date()): {
  requested_start_date: string;
  expected_return_date: string;
} {
  const start = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const end = new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000);
  return {
    requested_start_date: toIsoDate(start),
    expected_return_date: toIsoDate(end),
  };
}
