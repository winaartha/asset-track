/**
 * Pure domain helpers for the Add/Edit Asset form (module 06, task 3.2).
 *
 * Everything here is framework-free so condition/status transitions, role
 * restrictions, DTO mapping, and photo cap checks stay unit-testable in Node.
 * Rules mirror `apps/api/app/modules/assets/condition_status.py`,
 * `service.py`, and `schemas.py`.
 */

import type {
  AssetCreateRequest,
  AssetDetailResponse,
  AssetUpdateRequest,
} from "./api";
import {
  ASSET_CONDITION_KEYS,
  ASSET_STATUS_KEYS,
  conditionBadge,
  operationalStatusBadge,
} from "./asset-format.ts";
import type { Role } from "./session.ts";

export type AssetConditionValue = (typeof ASSET_CONDITION_KEYS)[number];
export type AssetStatusValue = (typeof ASSET_STATUS_KEYS)[number];

export const ASSET_PHOTO_MAX_COUNT = 5;
export const ASSET_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const GALLERY_PERMISSION_DENIED_MESSAGE =
  "Izin galeri diperlukan untuk memilih foto aset. Aktifkan di pengaturan perangkat.";

export const CAMERA_PERMISSION_DENIED_MESSAGE =
  "Izin kamera diperlukan untuk memotret aset. Aktifkan di pengaturan perangkat.";
export const ASSET_PHOTO_ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type AssetPhotoMimeType = (typeof ASSET_PHOTO_ALLOWED_MIME_TYPES)[number];

export const TERMINAL_ASSET_STATUSES = ["retired", "lost"] as const;

const TERMINAL_STATUS_SET: ReadonlySet<string> = new Set(TERMINAL_ASSET_STATUSES);
const TERMINAL_STATUS_ROLES: ReadonlySet<Role> = new Set([
  "company_owner",
  "company_admin",
  "office_admin",
]);
const ASSET_FORM_ROLES: ReadonlySet<Role> = new Set([
  "company_owner",
  "company_admin",
  "office_admin",
  "inventory_manager",
]);
const OFFICE_SCOPED_ASSET_ROLES: ReadonlySet<Role> = new Set([
  "office_admin",
  "inventory_manager",
]);

/** Roles allowed to call asset endpoints (`TenantAssetActor`). */
export function canAccessAssetForm(role: Role): boolean {
  return ASSET_FORM_ROLES.has(role);
}

/** Office-scoped roles have their `home_office_id` pinned to their own office. */
export function isOfficeScopedAssetRole(role: Role): boolean {
  return OFFICE_SCOPED_ASSET_ROLES.has(role);
}

/**
 * Only company-wide roles may choose the owner office in the form.
 * `office_admin`/`inventory_manager` are pinned to their own office; the
 * backend also rejects any other office with `OFFICE_ACCESS_DENIED`.
 */
export function canChooseAssetOffice(role: Role): boolean {
  return role === "company_owner" || role === "company_admin";
}

export function isTerminalAssetStatus(status: string): boolean {
  return TERMINAL_STATUS_SET.has(status);
}

/** `inventory_manager` may not set or reactivate `retired`/`lost`. */
export function canManageTerminalStatus(role: Role): boolean {
  return TERMINAL_STATUS_ROLES.has(role);
}

export function isImpairedCondition(condition: AssetConditionValue): boolean {
  return condition !== "good";
}

/** A borrowed asset can only become `available` through the borrowing return flow. */
export function isBorrowedReturnBlocked(
  currentStatus: AssetStatusValue | null | undefined,
  requestedStatus: AssetStatusValue,
): boolean {
  return currentStatus === "borrowed" && requestedStatus === "available";
}

/**
 * Mirror of `ConditionStatusValidator._assert_matrix`: `damaged`/`under_repair`
 * can never be `available`, and `under_repair` can never be `borrowed`.
 */
export function conditionStatusMatrixError(
  condition: AssetConditionValue,
  status: AssetStatusValue,
): string | null {
  if (condition !== "good" && status === "available") {
    return "Aset dengan kondisi Damaged/Under Repair tidak boleh berstatus Available.";
  }
  if (condition === "under_repair" && status === "borrowed") {
    return "Aset yang sedang diperbaiki tidak boleh berstatus Borrowed.";
  }
  return null;
}

/**
 * Auto-adjust the selected status when a condition change would create an
 * impossible pair. The backend auto-moves an `available` asset to
 * `under_maintenance` on an impaired condition; the UI mirrors that and also
 * resolves the `under_repair` + `borrowed` conflict.
 */
export function normalizeStatusForCondition(
  condition: AssetConditionValue,
  currentStatus: AssetStatusValue,
): AssetStatusValue {
  if (condition !== "good" && currentStatus === "available") {
    return "under_maintenance";
  }
  if (condition === "under_repair" && currentStatus === "borrowed") {
    return "under_maintenance";
  }
  return currentStatus;
}

export type AssetFormValues = {
  home_office_id: string;
  category_id: string;
  asset_code: string;
  asset_name: string;
  brand: string;
  model: string;
  serial_number: string;
  condition: AssetConditionValue;
  operational_status: AssetStatusValue;
  is_depreciable: boolean;
  purchase_date: string;
  purchase_price: string;
  residual_value: string;
  useful_life_months: string;
  depreciation_start_date: string;
  warranty_expiration: string;
  description: string;
};

export const EMPTY_ASSET_FORM_VALUES: AssetFormValues = {
  home_office_id: "",
  category_id: "",
  asset_code: "",
  asset_name: "",
  brand: "",
  model: "",
  serial_number: "",
  condition: "good",
  operational_status: "available",
  is_depreciable: true,
  purchase_date: "",
  purchase_price: "",
  residual_value: "0",
  useful_life_months: "",
  depreciation_start_date: "",
  warranty_expiration: "",
  description: "",
};

export function conditionChoiceOptions(): {
  value: AssetConditionValue;
  label: string;
}[] {
  return ASSET_CONDITION_KEYS.map((value) => ({
    value,
    label: conditionBadge(value).label,
  }));
}

export type StatusChoiceOption = {
  value: AssetStatusValue;
  label: string;
  description?: string;
  disabled?: boolean;
};

export type StatusChoiceContext = {
  role: Role;
  condition: AssetConditionValue;
  currentStatus?: AssetStatusValue | null;
  editing?: boolean;
};

/**
 * Status options with the same restrictions `ConditionStatusValidator` applies,
 * surfaced as disabled chips with a short explanation.
 */
export function statusChoiceOptions({
  role,
  condition,
  currentStatus,
  editing = false,
}: StatusChoiceContext): StatusChoiceOption[] {
  const terminalAllowed = canManageTerminalStatus(role);

  return ASSET_STATUS_KEYS.map((value) => {
    const option: StatusChoiceOption = {
      value,
      label: operationalStatusBadge(value).label,
    };

    if (value === "available") {
      if (editing && currentStatus === "borrowed") {
        option.disabled = true;
        option.description = "Gunakan alur pengembalian peminjaman.";
        return option;
      }
      if (isImpairedCondition(condition)) {
        option.disabled = true;
        option.description = "Tidak boleh untuk kondisi rusak.";
        return option;
      }
    }

    if (value === "borrowed" && condition === "under_repair") {
      option.disabled = true;
      option.description = "Tidak boleh saat Under Repair.";
      return option;
    }

    if (isTerminalAssetStatus(value) && !terminalAllowed) {
      option.disabled = true;
      option.description = "Hanya untuk Office/Company Admin.";
    }

    return option;
  });
}

/**
 * When editing an existing terminal asset, a non-admin actor cannot change
 * condition or operational status at all (backend returns
 * `ASSET_TERMINAL_STATUS_FORBIDDEN`) but may still edit other attributes.
 */
export function isConditionStatusLockedForRole({
  role,
  currentStatus,
  editing,
}: {
  role: Role;
  currentStatus?: AssetStatusValue | null;
  editing: boolean;
}): boolean {
  return Boolean(
    editing &&
      currentStatus &&
      isTerminalAssetStatus(currentStatus) &&
      !canManageTerminalStatus(role),
  );
}

function isIsoCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/** Whole-rupiah input normalisation; empty values become `"0"`. */
export function normalizeMoneyDigits(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "0";
  const stripped = trimmed.replace(/^0+(?=\d)/, "");
  return stripped || "0";
}

function nullableText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function nullableDate(value: string): string | null {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function parseUsefulLifeMonths(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/** Detail `date` fields are ISO strings; defensively strip any time suffix. */
function dateInput(value: string | null | undefined): string {
  if (!value) return "";
  return value.length >= 10 ? value.slice(0, 10) : value;
}

/**
 * Convert an API Decimal string (`"15000000.00"`) into a whole-rupiah input.
 * Non-zero fractional rupiah are rounded half-up because the form input is
 * digit-only whole rupiah.
 */
export function decimalToMoneyInput(
  value: string | number | null | undefined,
): string {
  if (value === null || value === undefined) return "";
  const raw = String(value).trim();
  if (!raw) return "";

  const normalised =
    raw.includes(",") && !raw.includes(".") ? raw.replace(",", ".") : raw;
  const match = /^(\d+)(?:\.(\d+))?$/.exec(normalised);
  if (!match) return "";

  const whole = BigInt(match[1]);
  const fraction = match[2] ?? "";
  if (fraction && Number(fraction[0]) >= 5) {
    return (whole + 1n).toString();
  }
  return whole.toString();
}

export function assetFormValuesFromDetail(
  detail: AssetDetailResponse,
): AssetFormValues {
  const depreciation = detail.depreciation;
  return {
    home_office_id: detail.home_office_id,
    category_id: detail.category_id,
    asset_code: detail.asset_code,
    asset_name: detail.asset_name,
    brand: detail.brand ?? "",
    model: detail.model ?? "",
    serial_number: detail.serial_number ?? "",
    condition: detail.condition,
    operational_status: detail.operational_status,
    is_depreciable: detail.is_depreciable,
    purchase_date: dateInput(depreciation.purchase_date),
    purchase_price: decimalToMoneyInput(
      depreciation.purchase_price ?? detail.purchase_price,
    ),
    residual_value: decimalToMoneyInput(depreciation.residual_value),
    useful_life_months:
      depreciation.useful_life_months !== null
        ? String(depreciation.useful_life_months)
        : "",
    depreciation_start_date: dateInput(depreciation.depreciation_start_date),
    warranty_expiration: dateInput(detail.warranty_expiration),
    description: detail.description ?? "",
  };
}

function depreciationPayload(values: AssetFormValues) {
  if (!values.is_depreciable) {
    return {
      purchase_date: null,
      purchase_price: null,
      residual_value: "0",
      useful_life_months: null,
      depreciation_start_date: null,
    };
  }
  return {
    purchase_date: nullableDate(values.purchase_date),
    purchase_price: normalizeMoneyDigits(values.purchase_price),
    residual_value: normalizeMoneyDigits(values.residual_value || "0"),
    useful_life_months: parseUsefulLifeMonths(values.useful_life_months),
    depreciation_start_date: nullableDate(values.depreciation_start_date),
  };
}

/** Build the `POST /assets` body from inline-validated form values. */
export function toCreateAssetRequest(
  values: AssetFormValues,
): AssetCreateRequest {
  return {
    home_office_id: values.home_office_id.trim(),
    category_id: values.category_id.trim(),
    asset_code: nullableText(values.asset_code)?.toUpperCase() ?? null,
    asset_name: values.asset_name.trim(),
    brand: nullableText(values.brand),
    model: nullableText(values.model),
    serial_number: nullableText(values.serial_number),
    condition: values.condition,
    operational_status: values.operational_status,
    is_depreciable: values.is_depreciable,
    ...depreciationPayload(values),
    warranty_expiration: nullableDate(values.warranty_expiration),
    description: nullableText(values.description),
  };
}

/**
 * Build the `PATCH /assets/{id}` body. `home_office_id` is intentionally
 * absent because ownership transfer is not part of the edit form.
 */
export function toUpdateAssetRequest(
  values: AssetFormValues,
  options: { includeCategory?: boolean } = {},
): AssetUpdateRequest {
  const { includeCategory = true } = options;
  return {
    ...(includeCategory ? { category_id: values.category_id.trim() } : {}),
    asset_code: values.asset_code.trim().toUpperCase(),
    asset_name: values.asset_name.trim(),
    brand: nullableText(values.brand),
    model: nullableText(values.model),
    serial_number: nullableText(values.serial_number),
    condition: values.condition,
    operational_status: values.operational_status,
    is_depreciable: values.is_depreciable,
    ...depreciationPayload(values),
    warranty_expiration: nullableDate(values.warranty_expiration),
    description: nullableText(values.description),
  };
}

export type AssetPhotoValidationCode =
  | "ASSET_PHOTO_LIMIT_REACHED"
  | "ASSET_PHOTO_TOO_LARGE"
  | "ASSET_PHOTO_INVALID_TYPE"
  | "ASSET_PHOTO_EMPTY"
  | "ASSET_PHOTO_SIZE_UNKNOWN";

export type PickedPhotoInfo = {
  mimeType?: string | null;
  fileName?: string | null;
  uri?: string | null;
  fileSize?: number | null;
};

export type PhotoValidationResult =
  | { ok: true; mimeType: AssetPhotoMimeType; fileSize: number }
  | { ok: false; code: AssetPhotoValidationCode; message: string };

/** Normalise picker MIME/extension metadata to the API's three allowed types. */
export function normalizePhotoMimeType(
  mimeType?: string | null,
  fileName?: string | null,
  uri?: string | null,
): AssetPhotoMimeType | null {
  const raw = (mimeType ?? "").split(";")[0].trim().toLowerCase();
  if (raw === "image/jpg" || raw === "image/pjpeg") return "image/jpeg";
  if ((ASSET_PHOTO_ALLOWED_MIME_TYPES as readonly string[]).includes(raw)) {
    return raw as AssetPhotoMimeType;
  }

  const source = (fileName ?? uri ?? "").split("?")[0].toLowerCase();
  if (source.endsWith(".jpg") || source.endsWith(".jpeg")) return "image/jpeg";
  if (source.endsWith(".png")) return "image/png";
  if (source.endsWith(".webp")) return "image/webp";
  return null;
}

export function photoExtensionForMimeType(mimeType: AssetPhotoMimeType): string {
  if (mimeType === "image/png") return "png";
  if (mimeType === "image/webp") return "webp";
  return "jpg";
}

/** Fallback filename when the picker did not provide one. */
export function photoFileName(
  mimeType: AssetPhotoMimeType,
  providedName?: string | null,
  uri?: string | null,
): string {
  const provided = providedName?.trim();
  if (provided) {
    return provided.includes(".")
      ? provided
      : `${provided}.${photoExtensionForMimeType(mimeType)}`;
  }
  const fromUri = uri?.split("?")[0]?.split("/").pop()?.trim();
  if (fromUri && fromUri.includes(".")) return fromUri;
  return `asset-photo.${photoExtensionForMimeType(mimeType)}`;
}

/**
 * Enforce the mobile-side photo limits before upload: max 5 photos total and
 * max 5 MB per JPEG/PNG/WebP file (matching backend 409/413/422 responses).
 */
export function validatePickedPhoto(
  photo: PickedPhotoInfo,
  currentTotalCount: number,
): PhotoValidationResult {
  if (currentTotalCount >= ASSET_PHOTO_MAX_COUNT) {
    return {
      ok: false,
      code: "ASSET_PHOTO_LIMIT_REACHED",
      message: "Maksimal 5 foto per aset. Hapus salah satu foto sebelum menambah yang baru.",
    };
  }

  const size = photo.fileSize;
  if (size === null || size === undefined || !Number.isFinite(size)) {
    return {
      ok: false,
      code: "ASSET_PHOTO_SIZE_UNKNOWN",
      message: "Ukuran foto tidak dapat diperiksa. Pilih file foto lain.",
    };
  }
  if (size <= 0) {
    return {
      ok: false,
      code: "ASSET_PHOTO_EMPTY",
      message: "File foto kosong. Pilih foto lain.",
    };
  }
  if (size > ASSET_PHOTO_MAX_BYTES) {
    return {
      ok: false,
      code: "ASSET_PHOTO_TOO_LARGE",
      message: "Ukuran foto melebihi batas 5 MB. Pilih foto yang lebih kecil.",
    };
  }

  const mimeType = normalizePhotoMimeType(
    photo.mimeType,
    photo.fileName,
    photo.uri,
  );
  if (!mimeType) {
    return {
      ok: false,
      code: "ASSET_PHOTO_INVALID_TYPE",
      message: "Format foto harus JPEG, PNG, atau WebP.",
    };
  }

  return { ok: true, mimeType, fileSize: size };
}

export type AssetWriteErrorLike = {
  code: string;
  message: string;
  details?: unknown;
};

function readQuotaDetails(details: unknown): { used: number; limit: number } | null {
  if (typeof details !== "object" || details === null) return null;
  const record = details as Record<string, unknown>;
  if (typeof record.used !== "number" || typeof record.limit !== "number") {
    return null;
  }
  return { used: record.used, limit: record.limit };
}

/** Banner content for create-time quota/Soft Lock API errors. */
export function assetWriteErrorBanner(
  error: AssetWriteErrorLike,
): { title: string; message: string } | null {
  if (error.code === "ASSET_QUOTA_EXCEEDED") {
    const quota = readQuotaDetails(error.details);
    const usage = quota ? ` (${quota.used}/${quota.limit} aset terpakai)` : "";
    return {
      title: "Kuota Aset Penuh",
      message: `Kuota aset paket langganan sudah habis${usage}. Upgrade paket untuk menambah aset baru.`,
    };
  }
  if (error.code === "SUBSCRIPTION_SOFT_LOCKED") {
    return {
      title: "Soft Lock Aktif",
      message:
        "Perusahaan melebihi kuota paket aktif. Penambahan aset baru dibatasi sampai pemakaian kembali di bawah kuota.",
    };
  }
  return null;
}

const ASSET_ERROR_FIELD_MAP: Record<string, keyof AssetFormValues> = {
  ASSET_CODE_TAKEN: "asset_code",
  ASSET_CODE_REQUIRED: "asset_code",
  ASSET_NAME_REQUIRED: "asset_name",
  ASSET_CATEGORY_REQUIRED: "category_id",
  CATEGORY_NOT_FOUND: "category_id",
  ASSET_RESIDUAL_EXCEEDS_PURCHASE: "residual_value",
  ASSET_CONDITION_STATUS_INVALID: "operational_status",
  ASSET_BORROWED_RETURN_REQUIRED: "operational_status",
  ASSET_TERMINAL_STATUS_FORBIDDEN: "operational_status",
  OFFICE_ACCESS_DENIED: "home_office_id",
  OFFICE_INACTIVE: "home_office_id",
};

/** Map a backend error code to the inline field it belongs to, if any. */
export function assetErrorField(code: string): keyof AssetFormValues | null {
  return ASSET_ERROR_FIELD_MAP[code] ?? null;
}

const ASSET_PHOTO_ERROR_MESSAGES: Record<string, string> = {
  ASSET_PHOTO_LIMIT_REACHED:
    "Batas 5 foto per aset tercapai. Hapus salah satu foto lalu coba lagi.",
  ASSET_PHOTO_TOO_LARGE:
    "Ukuran foto melebihi batas 5 MB. Pilih foto yang lebih kecil.",
  ASSET_PHOTO_INVALID_TYPE: "Format foto harus JPEG, PNG, atau WebP.",
  ASSET_PHOTO_EMPTY: "File foto kosong. Pilih foto lain.",
};

/**
 * Friendly text for a server-side photo rejection. Falls back to the server
 * message when the code is unknown so unexpected errors stay visible.
 */
export function assetPhotoErrorText(error: AssetWriteErrorLike): string | null {
  return ASSET_PHOTO_ERROR_MESSAGES[error.code] ?? null;
}

/**
 * Picked photo metadata ready for `POST /assets/{id}/photos`.
 *
 * Web supplies the real `File`; native only has a content URI, which React
 * Native's `FormData` turns into a multipart part when shaped as
 * `{ uri, name, type }`.
 */
export type AssetPhotoUpload = {
  uri: string;
  fileName: string;
  mimeType: AssetPhotoMimeType;
  file?: File | null;
};

/** Build the multipart body the API expects under the `file` field. */
export function buildAssetPhotoFormData(photo: AssetPhotoUpload): FormData {
  const formData = new FormData();
  if (photo.file) {
    formData.append("file", photo.file);
    return formData;
  }
  formData.append(
    "file",
    {
      uri: photo.uri,
      name: photo.fileName,
      type: photo.mimeType,
    } as unknown as Blob,
  );
  return formData;
}

export { isIsoCalendarDate as isIsoDateString };
