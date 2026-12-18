/**
 * Zod schemas for the Add/Edit Asset form (module 06, task 3.2).
 *
 * Rules mirror the backend asset contracts so inline validation matches the
 * API: required/optional lengths, active requirement for owner office and
 * category IDs, depreciation fields when `is_depreciable` is true,
 * `residual_value <= purchase_price`, the `ConditionStatusValidator` matrix,
 * borrowed return lock, and terminal-status role restriction.
 */

import { z } from "zod";

import {
  ASSET_CONDITION_KEYS,
  ASSET_STATUS_KEYS,
} from "../asset-format.ts";
import {
  canManageTerminalStatus,
  conditionStatusMatrixError,
  isBorrowedReturnBlocked,
  isIsoDateString,
  isTerminalAssetStatus,
  type AssetConditionValue,
  type AssetStatusValue,
} from "../asset-form.ts";
import type { Role } from "../session.ts";

const DIGITS_ONLY = /^\d+$/;
const MAX_RUPIAH_DIGITS = 13;
const MAX_INT4 = 2_147_483_647;

function addIssue(
  context: z.RefinementCtx,
  path: (string | number)[],
  message: string,
): void {
  context.addIssue({
    code: z.ZodIssueCode.custom,
    path,
    message,
  });
}

const assetFormBaseSchema = z.object({
  home_office_id: z
    .string()
    .trim()
    .min(1, "Kantor pemilik wajib dipilih.")
    .uuid("ID kantor pemilik tidak valid."),
  category_id: z
    .string()
    .trim()
    .min(1, "Kategori aset wajib dipilih.")
    .uuid("ID kategori aset tidak valid."),
  asset_code: z
    .string()
    .trim()
    .max(50, "Kode aset maksimal 50 karakter.")
    .transform((value) => value.toUpperCase()),
  asset_name: z
    .string()
    .trim()
    .min(1, "Nama aset wajib diisi.")
    .max(150, "Nama aset maksimal 150 karakter."),
  brand: z.string().trim().max(100, "Merek maksimal 100 karakter."),
  model: z.string().trim().max(100, "Model maksimal 100 karakter."),
  serial_number: z
    .string()
    .trim()
    .max(100, "Nomor seri maksimal 100 karakter."),
  condition: z.enum(ASSET_CONDITION_KEYS),
  operational_status: z.enum(ASSET_STATUS_KEYS),
  is_depreciable: z.boolean(),
  purchase_date: z.string().trim(),
  purchase_price: z.string().trim(),
  residual_value: z.string().trim(),
  useful_life_months: z.string().trim(),
  depreciation_start_date: z.string().trim(),
  warranty_expiration: z.string().trim(),
  description: z.string().trim(),
});

export type AssetFormValues = z.infer<typeof assetFormBaseSchema>;

export type EditAssetFormContext = {
  actorRole: Role;
  currentCondition: AssetConditionValue;
  currentOperationalStatus: AssetStatusValue;
};

function applyCommonRules(
  values: AssetFormValues,
  context: z.RefinementCtx,
  editContext?: EditAssetFormContext,
): void {
  if (values.is_depreciable) {
    if (!values.purchase_date) {
      addIssue(
        context,
        ["purchase_date"],
        "Tanggal perolehan wajib diisi untuk aset yang disusutkan.",
      );
    } else if (!isIsoDateString(values.purchase_date)) {
      addIssue(
        context,
        ["purchase_date"],
        "Tanggal harus dalam format YYYY-MM-DD yang valid.",
      );
    }

    let purchaseDigits: string | null = null;
    if (!values.purchase_price) {
      addIssue(
        context,
        ["purchase_price"],
        "Harga perolehan wajib diisi untuk aset yang disusutkan.",
      );
    } else if (!DIGITS_ONLY.test(values.purchase_price)) {
      addIssue(
        context,
        ["purchase_price"],
        "Harga perolehan harus berupa angka rupiah tanpa simbol atau desimal.",
      );
    } else if (values.purchase_price.length > MAX_RUPIAH_DIGITS) {
      addIssue(
        context,
        ["purchase_price"],
        "Harga perolehan maksimal 13 digit angka.",
      );
    } else {
      purchaseDigits = values.purchase_price;
    }

    if (!values.useful_life_months) {
      addIssue(
        context,
        ["useful_life_months"],
        "Umur ekonomis wajib diisi untuk aset yang disusutkan.",
      );
    } else if (!DIGITS_ONLY.test(values.useful_life_months)) {
      addIssue(
        context,
        ["useful_life_months"],
        "Umur ekonomis harus berupa bilangan bulat positif (bulan).",
      );
    } else {
      const months = Number(values.useful_life_months);
      if (!Number.isSafeInteger(months) || months <= 0) {
        addIssue(
          context,
          ["useful_life_months"],
          "Umur ekonomis harus berupa bilangan bulat positif (bulan).",
        );
      } else if (months > MAX_INT4) {
        addIssue(context, ["useful_life_months"], "Umur ekonomis terlalu besar.");
      }
    }

    const residualRaw = values.residual_value || "0";
    let residualDigits: string | null = null;
    if (!DIGITS_ONLY.test(residualRaw)) {
      addIssue(
        context,
        ["residual_value"],
        "Nilai residu harus berupa angka rupiah tanpa simbol atau desimal.",
      );
    } else if (residualRaw.length > MAX_RUPIAH_DIGITS) {
      addIssue(
        context,
        ["residual_value"],
        "Nilai residu maksimal 13 digit angka.",
      );
    } else {
      residualDigits = residualRaw;
    }

    if (purchaseDigits && residualDigits) {
      if (BigInt(residualDigits) > BigInt(purchaseDigits)) {
        addIssue(
          context,
          ["residual_value"],
          "Nilai residu tidak boleh melebihi harga perolehan.",
        );
      }
    }

    if (
      values.depreciation_start_date &&
      !isIsoDateString(values.depreciation_start_date)
    ) {
      addIssue(
        context,
        ["depreciation_start_date"],
        "Tanggal mulai penyusutan harus dalam format YYYY-MM-DD yang valid.",
      );
    }
  }

  if (
    values.warranty_expiration &&
    !isIsoDateString(values.warranty_expiration)
  ) {
    addIssue(
      context,
      ["warranty_expiration"],
      "Tanggal kedaluwarsa garansi harus dalam format YYYY-MM-DD yang valid.",
    );
  }

  const matrixError = conditionStatusMatrixError(
    values.condition,
    values.operational_status,
  );
  if (matrixError) {
    addIssue(context, ["operational_status"], matrixError);
  }

  if (editContext) {
    if (
      isBorrowedReturnBlocked(
        editContext.currentOperationalStatus,
        values.operational_status,
      )
    ) {
      addIssue(
        context,
        ["operational_status"],
        "Status aset yang sedang dipinjam tidak dapat diubah manual menjadi Available. Selesaikan melalui alur pengembalian peminjaman.",
      );
    }

    const statusChanged =
      values.operational_status !== editContext.currentOperationalStatus;
    const conditionChanged =
      values.condition !== editContext.currentCondition;
    const terminalInvolved =
      isTerminalAssetStatus(editContext.currentOperationalStatus) ||
      isTerminalAssetStatus(values.operational_status);

    if (
      terminalInvolved &&
      (statusChanged || conditionChanged) &&
      !canManageTerminalStatus(editContext.actorRole)
    ) {
      addIssue(
        context,
        [conditionChanged ? "condition" : "operational_status"],
        "Hanya Office Admin, Company Admin, atau Company Owner yang dapat mengubah atau mereaktivasi status Retired/Lost.",
      );
    }
  }
}

/** Schema for `POST /assets` (asset_code optional; blank auto-generates). */
export function createAssetFormSchema(actorRole: Role = "company_owner") {
  return assetFormBaseSchema.superRefine((values, context) => {
    applyCommonRules(values, context);
    if (
      isTerminalAssetStatus(values.operational_status) &&
      !canManageTerminalStatus(actorRole)
    ) {
      addIssue(
        context,
        ["operational_status"],
        "Hanya Office Admin, Company Admin, atau Company Owner yang dapat menetapkan status Retired/Lost.",
      );
    }
  });
}

/** Schema for `PATCH /assets/{id}` (asset_code required, role/transition aware). */
export function createEditAssetFormSchema(context: EditAssetFormContext) {
  return assetFormBaseSchema
    .extend({
      asset_code: z
        .string()
        .trim()
        .min(1, "Kode aset wajib diisi.")
        .max(50, "Kode aset maksimal 50 karakter.")
        .transform((value) => value.toUpperCase()),
    })
    .superRefine((values, refinementContext) => {
      applyCommonRules(values, refinementContext, context);
    });
}

export type AssetFormSchema = ReturnType<typeof createAssetFormSchema>;
export type EditAssetFormSchema = ReturnType<typeof createEditAssetFormSchema>;
