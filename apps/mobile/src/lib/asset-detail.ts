/**
 * Pure helpers for the Asset Detail screen (module 06, task 3.3).
 *
 * Everything here is framework-free (no React Native imports) so activity
 * formatting, archive/terminal-status confirmation rules, QR payload parsing,
 * and depreciation formatting stay unit-testable in Node.
 */

import * as QRCode from "qrcode";

import type {
  AssetActivityLogResponse,
  AssetDepreciationResponse,
  AssetUpdateRequest,
} from "./api";
import {
  canManageTerminalStatus,
  conditionStatusMatrixError,
  isBorrowedReturnBlocked,
  isConditionStatusLockedForRole,
  isTerminalAssetStatus,
  type AssetConditionValue,
  type AssetStatusValue,
} from "./asset-form.ts";
import type { Role } from "./session.ts";
import { formatCurrency, formatDate } from "./subscription-format.ts";

export type ActivityTone = "success" | "info" | "warning" | "danger" | "neutral";

export type ActivityActionMeta = {
  label: string;
  tone: ActivityTone;
};

const ACTIVITY_ACTION_META: Record<string, ActivityActionMeta> = {
  ASSET_CREATED: { label: "Aset didaftarkan", tone: "success" },
  ASSET_UPDATED: { label: "Data aset diperbarui", tone: "info" },
  ASSET_CONDITION_STATUS_CHANGED: {
    label: "Kondisi/status diubah",
    tone: "warning",
  },
  ASSET_ARCHIVED: { label: "Aset diarsipkan", tone: "danger" },
  ASSET_PHOTO_ADDED: { label: "Foto ditambahkan", tone: "info" },
  ASSET_PHOTO_DELETED: { label: "Foto dihapus", tone: "neutral" },
  FINANCIAL_UPDATED: { label: "Data finansial diperbarui", tone: "info" },
};

function humanizeActivityAction(action: string): string {
  if (!action) return "Aktivitas Aset";
  return action
    .trim()
    .toLowerCase()
    .replace(/_+/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

/** Display label + tone for an append-only activity action. */
export function activityActionMeta(
  action: string | null | undefined,
): ActivityActionMeta {
  const key = (action ?? "").trim();
  return (
    ACTIVITY_ACTION_META[key] ?? {
      label: humanizeActivityAction(key),
      tone: "neutral",
    }
  );
}

/** Actor fallback: deleted/system actors show as Sistem, unnamed as Pengguna. */
export function activityActorLabel(
  log: Pick<AssetActivityLogResponse, "actor_name" | "actor_user_id">,
): string {
  const name = log.actor_name?.trim();
  if (name) return name;
  return log.actor_user_id ? "Pengguna" : "Sistem";
}

/** `16 Des 2026, 14.05 UTC` in UTC so devices and tests agree. */
export function formatActivityTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const hours = String(date.getUTCHours()).padStart(2, "0");
  const minutes = String(date.getUTCMinutes()).padStart(2, "0");
  return `${formatDate(iso)}, ${hours}.${minutes} UTC`;
}

export type ActivityLogView = {
  label: string;
  tone: ActivityTone;
  actor: string;
  timestamp: string;
  description: string;
};

/** Normalized view of one activity row. */
export function activityLogView(
  log: Pick<
    AssetActivityLogResponse,
    "action" | "actor_name" | "actor_user_id" | "created_at" | "description"
  >,
): ActivityLogView {
  const meta = activityActionMeta(log.action);
  return {
    label: meta.label,
    tone: meta.tone,
    actor: activityActorLabel(log),
    timestamp: formatActivityTime(log.created_at),
    description: log.description?.trim() || meta.label,
  };
}

export type ConfirmCopy = {
  title: string;
  message: string;
  confirmLabel: string;
  destructive: boolean;
};

export type ArchiveEligibility =
  | { allowed: true }
  | { allowed: false; message: string };

/**
 * Mirror the archive endpoint guards: already archived is a no-op in the API,
 * while borrowed assets get `ASSET_BORROWED_CANNOT_ARCHIVE`.
 */
export function archiveEligibility(asset: {
  archived_at: string | null;
  operational_status: string;
}): ArchiveEligibility {
  if (asset.archived_at) {
    return { allowed: false, message: "Aset ini sudah diarsipkan." };
  }
  if (asset.operational_status === "borrowed") {
    return {
      allowed: false,
      message:
        "Aset yang sedang dipinjam tidak dapat diarsipkan. Selesaikan alur pengembalian peminjaman terlebih dahulu.",
    };
  }
  return { allowed: true };
}

export function archiveConfirmCopy(asset: {
  asset_name?: string | null;
}): ConfirmCopy {
  const name = asset.asset_name?.trim() || "Aset ini";
  return {
    title: "Arsipkan Aset?",
    message: `${name} akan diarsipkan (soft delete) dan tidak tampil di daftar aktif. Riwayat aktivitas dan data historis tetap tersimpan.`,
    confirmLabel: "Ya, Arsipkan",
    destructive: true,
  };
}

const TERMINAL_STATUS_LABELS: Record<string, string> = {
  retired: "Retired",
  lost: "Lost",
};

/**
 * Terminal statuses (`retired`/`lost`) need explicit confirmation both when
 * entering and when leaving them, because depreciation and role restrictions
 * change on that transition.
 */
export function needsTerminalStatusConfirmation(
  currentStatus: AssetStatusValue | null | undefined,
  nextStatus: AssetStatusValue | null | undefined,
): boolean {
  if (!nextStatus || currentStatus === nextStatus) return false;
  if (isTerminalAssetStatus(nextStatus)) return true;
  return Boolean(currentStatus && isTerminalAssetStatus(currentStatus));
}

export function statusChangeConfirmCopy(
  currentStatus: AssetStatusValue | null | undefined,
  nextStatus: AssetStatusValue,
  assetName?: string | null,
): ConfirmCopy {
  const name = assetName?.trim() || "Aset ini";

  if (nextStatus === "lost") {
    return {
      title: "Tandai Aset Hilang?",
      message: `${name} akan ditandai Lost. Penyusutan aset dihentikan per hari ini, dan status terminal hanya dapat diubah oleh Office Admin, Company Admin, atau Company Owner.`,
      confirmLabel: "Ya, Tandai Lost",
      destructive: true,
    };
  }

  if (nextStatus === "retired") {
    return {
      title: "Tandai Aset Retired?",
      message: `${name} akan ditandai Retired. Penyusutan aset dihentikan per hari ini, dan status terminal hanya dapat diubah oleh Office Admin, Company Admin, atau Company Owner.`,
      confirmLabel: "Ya, Tandai Retired",
      destructive: true,
    };
  }

  const currentLabel =
    TERMINAL_STATUS_LABELS[currentStatus ?? ""] ?? "terminal";
  return {
    title: "Ubah Status Terminal?",
    message: `${name} akan diubah dari status ${currentLabel} menjadi ${nextStatus}. Perubahan status terminal hanya dapat dilakukan oleh Office Admin, Company Admin, atau Company Owner.`,
    confirmLabel: "Ya, Ubah Status",
    destructive: true,
  };
}

export type ConditionStatusDraft = {
  condition: AssetConditionValue;
  operational_status: AssetStatusValue;
};

export type ConditionStatusUpdateResult =
  | {
      ok: true;
      body: AssetUpdateRequest | null;
      condition: AssetConditionValue;
      operational_status: AssetStatusValue;
    }
  | { ok: false; message: string };

/**
 * Validate a quick condition/status edit on the detail screen using the same
 * rules as the edit form and backend `ConditionStatusValidator`.
 */
export function buildAssetConditionStatusUpdate(
  current: {
    condition: string;
    operational_status: string;
    archived_at?: string | null;
  },
  draft: ConditionStatusDraft,
  role: Role,
): ConditionStatusUpdateResult {
  if (current.archived_at) {
    return {
      ok: false,
      message:
        "Aset yang sudah diarsipkan tidak dapat diubah. Riwayat dan datanya tetap dapat dibaca.",
    };
  }

  const currentCondition = current.condition as AssetConditionValue;
  const currentStatus = current.operational_status as AssetStatusValue;
  const conditionChanged = draft.condition !== currentCondition;
  const statusChanged = draft.operational_status !== currentStatus;

  if (!conditionChanged && !statusChanged) {
    return {
      ok: true,
      body: null,
      condition: draft.condition,
      operational_status: draft.operational_status,
    };
  }

  if (
    isConditionStatusLockedForRole({
      role,
      currentStatus,
      editing: true,
    })
  ) {
    return {
      ok: false,
      message:
        "Aset berstatus terminal hanya dapat diubah kondisi atau statusnya oleh Office Admin, Company Admin, atau Company Owner.",
    };
  }

  if (
    isTerminalAssetStatus(draft.operational_status) &&
    !canManageTerminalStatus(role)
  ) {
    return {
      ok: false,
      message:
        "Status Retired/Lost hanya dapat diatur oleh Office Admin, Company Admin, atau Company Owner.",
    };
  }

  if (isBorrowedReturnBlocked(currentStatus, draft.operational_status)) {
    return {
      ok: false,
      message:
        "Status Borrowed tidak dapat diubah manual menjadi Available. Gunakan alur pengembalian peminjaman.",
    };
  }

  const matrixError = conditionStatusMatrixError(
    draft.condition,
    draft.operational_status,
  );
  if (matrixError) {
    return { ok: false, message: matrixError };
  }

  const body: AssetUpdateRequest = {};
  if (conditionChanged) body.condition = draft.condition;
  if (statusChanged) body.operational_status = draft.operational_status;

  return {
    ok: true,
    body,
    condition: draft.condition,
    operational_status: draft.operational_status,
  };
}

const DETAIL_ACTION_ERRORS: Record<string, string> = {
  ASSET_NOT_FOUND:
    "Aset tidak ditemukan atau tidak dapat diakses oleh akun Anda.",
  ASSET_BORROWED_CANNOT_ARCHIVE:
    "Aset yang sedang dipinjam tidak dapat diarsipkan. Selesaikan alur pengembalian peminjaman terlebih dahulu.",
  ASSET_ARCHIVED:
    "Aset yang sudah diarsipkan tidak dapat diubah. Riwayat dan datanya tetap dapat dibaca.",
  ASSET_TERMINAL_STATUS_FORBIDDEN:
    "Hanya Office Admin, Company Admin, atau Company Owner yang dapat mengubah status terminal.",
  ASSET_BORROWED_RETURN_REQUIRED:
    "Status Borrowed tidak dapat diubah manual menjadi Available. Gunakan alur pengembalian peminjaman.",
  ASSET_CONDITION_STATUS_INVALID:
    "Kombinasi kondisi dan status operasional tidak valid.",
  ASSET_TERMINAL_STATUS_INVALID:
    "Status terminal harus memakai kondisi yang diperbolehkan.",
  ASSET_PHOTO_NOT_FOUND:
    "Foto aset tidak ditemukan. Muat ulang halaman lalu coba lagi.",
  ASSET_PHOTO_LIMIT_REACHED:
    "Batas 5 foto per aset tercapai. Hapus salah satu foto lalu coba lagi.",
  ASSET_PHOTO_TOO_LARGE:
    "Ukuran foto melebihi batas 5 MB. Pilih foto yang lebih kecil.",
  ASSET_PHOTO_INVALID_TYPE: "Format foto harus JPEG, PNG, atau WebP.",
  ASSET_PHOTO_EMPTY: "File foto kosong. Pilih foto lain.",
};

/** Friendly copy for API error codes surfaced by detail actions/photos. */
export function assetDetailErrorText(
  error: { code?: string | null } | null | undefined,
): string | null {
  const code = error?.code;
  if (!code) return null;
  return DETAIL_ACTION_ERRORS[code] ?? null;
}

export const ASSET_QR_DEEP_LINK_PREFIX = "assettrack://assets/";
export const ASSET_QR_MIME_TYPE = "image/svg+xml";
export const ASSET_QR_SVG_WIDTH = 240;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const QR_DEEP_LINK_PATTERN =
  /^assettrack:\/\/assets\/([^/?#]+)\/?(?:[?#].*)?$/i;

export function buildAssetQrPayload(assetId: string): string {
  return `${ASSET_QR_DEEP_LINK_PREFIX}${assetId.trim()}`;
}

/**
 * Parse `assettrack://assets/<uuid>` (or a pasted raw UUID) into an asset id.
 * Returns `null` for unrelated schemes, malformed ids, or nested paths.
 */
export function parseAssetQrPayload(
  payload: string | null | undefined,
): string | null {
  const raw = payload?.trim();
  if (!raw) return null;

  const deepLink = QR_DEEP_LINK_PATTERN.exec(raw);
  let candidate = deepLink ? deepLink[1] : raw;
  try {
    candidate = decodeURIComponent(candidate);
  } catch {
    return null;
  }

  return UUID_PATTERN.test(candidate) ? candidate.toLowerCase() : null;
}

/** Expo Router href for the Asset Detail route (`(app)` is omitted in URLs). */
export function assetDetailHref(assetId: string): `/(app)/assets/${string}` {
  return `/(app)/assets/${assetId.trim()}`;
}

/**
 * Typed Expo Router object target for Asset Detail (`[id]/index.tsx`).
 * Compatible with Expo Router `typedRoutes` both before and after
 * `.expo/types/router.d.ts` generation.
 */
export function assetDetailTarget(assetId: string): {
  pathname: "/(app)/assets/[id]/index";
  params: { id: string };
} {
  return {
    pathname: "/(app)/assets/[id]/index",
    params: { id: assetId.trim() },
  };
}

/**
 * Shared scanner/deep-link resolver for Dev 3's QR Scanner (task 3.4):
 * `assettrack://assets/<uuid>` maps straight to the Asset Detail route.
 */
export function assetDetailHrefFromQrPayload(
  payload: string | null | undefined,
): `/(app)/assets/${string}` | null {
  const assetId = parseAssetQrPayload(payload);
  return assetId ? assetDetailHref(assetId) : null;
}

function sanitizeFileSegment(
  value: string | null | undefined,
  fallback: string,
): string {
  const cleaned = (value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || fallback;
}

/** Download/share filename for an asset's SVG QR image. */
export function assetQrFileName(asset: {
  id: string;
  asset_code?: string | null;
}): string {
  const segment = sanitizeFileSegment(
    asset.asset_code,
    sanitizeFileSegment(asset.id, "aset"),
  );
  return `asset-qr-${segment}.svg`;
}

/** Render the QR payload as a standalone SVG XML string (no DOM canvas). */
export async function generateAssetQrSvg(payload: string): Promise<string> {
  const text = payload.trim();
  if (!text) throw new Error("Payload QR aset kosong.");
  return QRCode.toString(text, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 2,
    width: ASSET_QR_SVG_WIDTH,
  });
}

export function depreciationMethodLabel(
  method: string | null | undefined,
): string {
  const raw = (method ?? "").trim();
  if (!raw) return "—";
  const key = raw.toLowerCase().replace(/[\s-]+/g, "_");
  if (key === "straight_line") return "Garis Lurus";
  return raw;
}

function optionalCurrency(
  value: string | number | null | undefined,
): string {
  if (value === null || value === undefined) return "—";
  const text = String(value).trim();
  if (!text) return "—";
  return formatCurrency(text);
}

export type DepreciationSummaryRow = {
  label: string;
  value: string;
  tabular: boolean;
};

export type DepreciationSummaryView = {
  isDepreciable: boolean;
  methodLabel: string;
  rows: DepreciationSummaryRow[];
  bookValue: string;
  stopNote: string | null;
  asOfLabel: string;
  disclaimer: string;
};

function depreciationStopNote(
  depreciation: Pick<AssetDepreciationResponse, "depreciation_stopped_at">,
): string | null {
  const stoppedAt = depreciation.depreciation_stopped_at;
  if (!stoppedAt) return null;
  const formatted = formatDate(stoppedAt);
  return formatted === "—" ? null : `Penyusutan dihentikan per ${formatted}.`;
}

/** Format the embedded `AssetDetailResponse.depreciation` payload for the card. */
export function depreciationSummary(
  depreciation: AssetDepreciationResponse,
): DepreciationSummaryView {
  const isDepreciable = depreciation.is_depreciable;
  const rows: DepreciationSummaryRow[] = [
    {
      label: "Harga Perolehan",
      value: optionalCurrency(depreciation.purchase_price),
      tabular: true,
    },
  ];

  if (isDepreciable) {
    rows.push(
      {
        label: "Nilai Residu",
        value: optionalCurrency(depreciation.residual_value),
        tabular: true,
      },
      {
        label: "Umur Ekonomis",
        value:
          depreciation.useful_life_months !== null &&
          depreciation.useful_life_months > 0
            ? `${depreciation.useful_life_months} bulan`
            : "—",
        tabular: true,
      },
      {
        label: "Penyusutan per Tahun",
        value: optionalCurrency(depreciation.annual_depreciation),
        tabular: true,
      },
      {
        label: "Penyusutan per Bulan",
        value: optionalCurrency(depreciation.monthly_depreciation),
        tabular: true,
      },
      {
        label: "Akumulasi Penyusutan",
        value: optionalCurrency(depreciation.accumulated_depreciation),
        tabular: true,
      },
    );
  }

  const bookValueRaw =
    depreciation.current_book_value?.trim() ||
    (!isDepreciable ? depreciation.purchase_price?.trim() : "") ||
    "";
  const asOf = depreciation.as_of_date?.trim();

  return {
    isDepreciable,
    methodLabel: isDepreciable
      ? depreciationMethodLabel(depreciation.method)
      : "Tidak disusutkan",
    rows,
    bookValue: bookValueRaw ? optionalCurrency(bookValueRaw) : "—",
    stopNote: depreciationStopNote(depreciation),
    asOfLabel: asOf ? `Per ${formatDate(asOf)}` : "",
    disclaimer: depreciation.disclaimer?.trim() ?? "",
  };
}
