/**
 * Pure domain, RBAC, timeline, and error-mapping helpers for the Borrowing
 * Detail & Workflow Actions screen (module 08, task 3.3).
 *
 * Framework-free so role/status action gating (including AC-08: Inventory
 * Manager cannot approve), item badge mapping, timeline construction, and
 * 403/409 friendly error messages can be unit tested in Node.
 */

import {
  borrowingStatusBadge,
  palette,
  type BadgeToken,
} from "../theme/tokens.ts";
import type {
  BorrowingDetailResponse,
  BorrowingExtensionResponse,
  BorrowingItemResponse,
  BorrowingItemStatus,
  BorrowingReturnCondition,
} from "./api";
import { isIsoDateString } from "./asset-form.ts";
import type { Role } from "./session.ts";
import { formatDate } from "./subscription-format.ts";

/** Typed Expo Router object target for Borrowing Detail (`borrowings/[id].tsx`). */
export function borrowingDetailTarget(borrowingId: string): {
  pathname: "/(app)/borrowings/[id]";
  params: { id: string };
} {
  return {
    pathname: "/(app)/borrowings/[id]",
    params: { id: borrowingId.trim() },
  };
}

export const BORROWING_ITEM_STATUS_KEYS = [
  "pending",
  "approved",
  "ready_for_handover",
  "borrowed",
  "return_requested",
  "returned_good",
  "returned_damaged",
  "lost",
  "rejected",
  "cancelled",
  "expired",
] as const satisfies readonly BorrowingItemStatus[];

const ITEM_STATUS_BADGE: Record<BorrowingItemStatus, BadgeToken> = {
  pending: borrowingStatusBadge.pending_approval,
  approved: borrowingStatusBadge.approved,
  ready_for_handover: borrowingStatusBadge.ready_for_handover,
  borrowed: borrowingStatusBadge.borrowed,
  return_requested: borrowingStatusBadge.return_requested,
  returned_good: {
    label: "Returned Good",
    color: palette.success,
    bg: palette.successBg,
    border: "#86EFAC",
  },
  returned_damaged: {
    label: "Returned Damaged",
    color: palette.warning,
    bg: palette.warningBg,
    border: "#FCD34D",
  },
  lost: {
    label: "Lost",
    color: palette.danger,
    bg: palette.dangerBg,
    border: "#FCA5A5",
  },
  rejected: borrowingStatusBadge.rejected,
  cancelled: borrowingStatusBadge.cancelled,
  expired: borrowingStatusBadge.expired,
};

const FALLBACK_BADGE: BadgeToken = {
  label: "—",
  color: palette.neutral,
  bg: palette.neutralBg,
  border: "#CBD5E1",
};

/** Resolves a `borrowing_items.status` value into a display badge token. */
export function borrowingItemStatusToken(status: string): BadgeToken {
  return (
    ITEM_STATUS_BADGE[status as BorrowingItemStatus] ?? {
      ...FALLBACK_BADGE,
      label: status || "—",
    }
  );
}

const RETURN_CONDITION_META: Record<
  BorrowingReturnCondition,
  { label: string; description: string; destructive: boolean }
> = {
  good: {
    label: "Baik (Good)",
    description: "Aset kembali utuh dan siap digunakan kembali.",
    destructive: false,
  },
  damaged: {
    label: "Rusak (Damaged)",
    description: "Aset kembali dalam kondisi rusak dan perlu perbaikan.",
    destructive: true,
  },
  lost: {
    label: "Hilang (Lost)",
    description: "Aset hilang saat dipinjam; penyusutan akan dihentikan.",
    destructive: true,
  },
};

export const RETURN_CONDITION_OPTIONS: readonly BorrowingReturnCondition[] = [
  "good",
  "damaged",
  "lost",
];

export function returnConditionMeta(condition: BorrowingReturnCondition) {
  return RETURN_CONDITION_META[condition];
}

export type BorrowingActorLike = {
  role: Role;
  officeId: string | null;
  userId?: string | null;
};

export type BorrowingDetailLike = Pick<
  BorrowingDetailResponse,
  | "status"
  | "source_office_id"
  | "target_office_id"
  | "requested_by_user_id"
  | "items"
  | "extensions"
>;

export type BorrowingAvailableActions = {
  canApprove: boolean;
  canReject: boolean;
  canCancel: boolean;
  canMarkReady: boolean;
  canConfirmReceive: boolean;
  canRequestExtension: boolean;
  canReviewExtension: boolean;
  canRequestReturn: boolean;
  canConfirmReturn: boolean;
  returnableItems: BorrowingItemResponse[];
  inspectableItems: BorrowingItemResponse[];
  pendingExtension: BorrowingExtensionResponse | null;
};

const COMPANY_OVERRIDE_ROLES: ReadonlySet<Role> = new Set([
  "company_owner",
  "company_admin",
]);

const CANCELLABLE_STATUSES: ReadonlySet<string> = new Set([
  "pending_approval",
  "approved",
  "ready_for_handover",
]);

const EXTENDABLE_STATUSES: ReadonlySet<string> = new Set([
  "borrowed",
  "partially_returned",
  "overdue",
]);

/**
 * Determines which workflow actions are legal for the current actor and
 * borrowing state so the UI never displays actions the backend would reject.
 */
export function borrowingAvailableActions(
  detail: BorrowingDetailLike,
  actor: BorrowingActorLike,
): BorrowingAvailableActions {
  const isCompanyWide = COMPANY_OVERRIDE_ROLES.has(actor.role);
  const isSourceOffice =
    Boolean(actor.officeId) && actor.officeId === detail.source_office_id;
  const isTargetOffice =
    Boolean(actor.officeId) && actor.officeId === detail.target_office_id;
  const isRequester =
    Boolean(actor.userId) && actor.userId === detail.requested_by_user_id;

  // AC-08: Inventory Manager is explicitly forbidden from approving/rejecting.
  const canApproveSource =
    isCompanyWide || (actor.role === "office_admin" && isSourceOffice);
  const canOperateSource = isCompanyWide || isSourceOffice;
  const canOperateTarget = isCompanyWide || isTargetOffice;

  const pendingExtension =
    detail.extensions.find((ext) => ext.status === "pending") ?? null;
  const returnableItems = detail.items.filter(
    (item) => item.status === "borrowed",
  );
  const inspectableItems = detail.items.filter(
    (item) => item.status === "return_requested",
  );

  return {
    canApprove: detail.status === "pending_approval" && canApproveSource,
    canReject: detail.status === "pending_approval" && canApproveSource,
    canCancel:
      CANCELLABLE_STATUSES.has(detail.status) &&
      (canOperateTarget || isRequester),
    canMarkReady: detail.status === "approved" && canOperateSource,
    canConfirmReceive:
      detail.status === "ready_for_handover" && canOperateTarget,
    canRequestExtension:
      EXTENDABLE_STATUSES.has(detail.status) &&
      pendingExtension === null &&
      canOperateTarget,
    canReviewExtension: pendingExtension !== null && canApproveSource,
    canRequestReturn: returnableItems.length > 0 && canOperateTarget,
    canConfirmReturn: inspectableItems.length > 0 && canOperateSource,
    returnableItems,
    inspectableItems,
    pendingExtension,
  };
}

export type TimelineTone = "info" | "success" | "warning" | "danger" | "neutral";

export type BorrowingTimelineEntry = {
  id: string;
  title: string;
  subtitle: string;
  timestamp: string;
  tone: TimelineTone;
};

function formatDateTimeUtc(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const hours = String(date.getUTCHours()).padStart(2, "0");
  const minutes = String(date.getUTCMinutes()).padStart(2, "0");
  return `${formatDate(iso)}, ${hours}.${minutes} UTC`;
}

/** Builds a chronological workflow timeline from the borrowing detail record. */
export function borrowingTimeline(
  detail: Pick<
    BorrowingDetailResponse,
    | "status"
    | "created_at"
    | "requested_by_name"
    | "approved_at"
    | "approved_by_name"
    | "ready_at"
    | "handover_notes"
    | "received_at"
    | "received_by_name"
    | "completed_at"
    | "updated_at"
    | "rejection_reason"
    | "extensions"
  >,
): BorrowingTimelineEntry[] {
  const entries: BorrowingTimelineEntry[] = [
    {
      id: "created",
      title: "Permintaan Diajukan",
      subtitle: detail.requested_by_name
        ? `Oleh ${detail.requested_by_name}`
        : "Permintaan peminjaman dibuat",
      timestamp: formatDateTimeUtc(detail.created_at),
      tone: "info",
    },
  ];

  if (detail.approved_at) {
    entries.push({
      id: "approved",
      title: "Disetujui Kantor Asal",
      subtitle: detail.approved_by_name
        ? `Oleh ${detail.approved_by_name}`
        : "Aset dikunci untuk peminjaman",
      timestamp: formatDateTimeUtc(detail.approved_at),
      tone: "success",
    });
  }

  if (detail.ready_at) {
    entries.push({
      id: "ready",
      title: "Siap Diserahterimakan",
      subtitle: detail.handover_notes?.trim() || "Aset telah disiapkan kantor asal",
      timestamp: formatDateTimeUtc(detail.ready_at),
      tone: "info",
    });
  }

  if (detail.received_at) {
    entries.push({
      id: "received",
      title: "Diterima Kantor Peminjam",
      subtitle: detail.received_by_name
        ? `Dikonfirmasi oleh ${detail.received_by_name}`
        : "Penerimaan aset dikonfirmasi",
      timestamp: formatDateTimeUtc(detail.received_at),
      tone: "success",
    });
  }

  for (const ext of detail.extensions) {
    const extTone: TimelineTone =
      ext.status === "approved"
        ? "success"
        : ext.status === "rejected"
          ? "danger"
          : "warning";
    const extStatusText =
      ext.status === "approved"
        ? "Perpanjangan Disetujui"
        : ext.status === "rejected"
          ? "Perpanjangan Ditolak"
          : "Perpanjangan Diajukan";
    entries.push({
      id: `ext-${ext.id}`,
      title: extStatusText,
      subtitle: `${formatDate(ext.previous_expected_return_date)} → ${formatDate(
        ext.requested_expected_return_date,
      )}`,
      timestamp: formatDateTimeUtc(ext.reviewed_at ?? ext.created_at),
      tone: extTone,
    });
  }

  if (detail.completed_at) {
    entries.push({
      id: "completed",
      title: "Peminjaman Selesai",
      subtitle: "Seluruh item telah selesai dikembalikan/diinspeksi",
      timestamp: formatDateTimeUtc(detail.completed_at),
      tone: "success",
    });
  } else if (detail.status === "rejected") {
    entries.push({
      id: "rejected",
      title: "Permintaan Ditolak",
      subtitle: detail.rejection_reason?.trim() || "Ditolak oleh kantor asal",
      timestamp: formatDateTimeUtc(detail.updated_at),
      tone: "danger",
    });
  } else if (detail.status === "cancelled") {
    entries.push({
      id: "cancelled",
      title: "Permintaan Dibatalkan",
      subtitle: detail.rejection_reason?.trim() || "Dibatalkan sebelum serah terima",
      timestamp: formatDateTimeUtc(detail.updated_at),
      tone: "neutral",
    });
  } else if (detail.status === "expired") {
    entries.push({
      id: "expired",
      title: "Permintaan Kedaluwarsa",
      subtitle: "Tidak diproses hingga batas waktu",
      timestamp: formatDateTimeUtc(detail.updated_at),
      tone: "neutral",
    });
  } else if (detail.status === "overdue") {
    entries.push({
      id: "overdue",
      title: "Melewati Jatuh Tempo",
      subtitle: "Segera ajukan pengembalian atau perpanjangan",
      timestamp: formatDateTimeUtc(detail.updated_at),
      tone: "danger",
    });
  }

  return entries;
}

/** Returns true if any inspected return item is marked damaged or lost. */
export function hasDamagedOrLostInspection(
  inspections: readonly { condition: BorrowingReturnCondition }[],
): boolean {
  return inspections.some(
    (item) => item.condition === "damaged" || item.condition === "lost",
  );
}

/** Client-side validation for Reject / Cancel reason input. */
export function validateReasonInput(reason: string): string | null {
  const trimmed = reason.trim();
  if (!trimmed) return "Alasan wajib diisi.";
  if (trimmed.length > 500) return "Alasan maksimal 500 karakter.";
  return null;
}

/** Client-side validation for Request Extension input. */
export function validateExtensionInput(
  newDate: string,
  currentExpectedReturnDate: string,
  reason: string,
): { dateError: string | null; reasonError: string | null } {
  const trimmedDate = newDate.trim();
  let dateError: string | null = null;
  if (!trimmedDate) {
    dateError = "Tanggal kembali baru wajib diisi.";
  } else if (!isIsoDateString(trimmedDate)) {
    dateError = "Tanggal harus berformat YYYY-MM-DD yang valid.";
  } else if (
    isIsoDateString(currentExpectedReturnDate) &&
    trimmedDate <= currentExpectedReturnDate
  ) {
    dateError =
      "Tanggal perpanjangan harus lebih lambat dari tanggal rencana kembali saat ini.";
  }

  const reasonError = validateReasonInput(reason);
  return { dateError, reasonError };
}

const BORROWING_ERROR_BY_CODE: Record<string, string> = {
  FORBIDDEN:
    "Anda tidak memiliki izin untuk menjalankan aksi peminjaman ini.",
  BORROWING_FORBIDDEN:
    "Role atau kantor Anda tidak memiliki wewenang untuk aksi ini.",
  BORROWING_APPROVAL_FORBIDDEN:
    "Hanya Office Admin kantor asal, Company Admin, atau Company Owner yang dapat menyetujui atau menolak peminjaman.",
  BORROWING_CONFLICT:
    "Status peminjaman atau ketersediaan aset sudah berubah. Muat ulang halaman untuk melihat kondisi terbaru.",
  BORROWING_ASSET_CONFLICT:
    "Salah satu aset sudah dialokasikan ke permintaan lain. Muat ulang untuk melihat status terbaru.",
  BORROWING_INVALID_TRANSITION:
    "Aksi ini tidak lagi valid untuk status peminjaman saat ini. Muat ulang halaman.",
  ENTITLEMENT_REQUIRED:
    "Fitur peminjaman antarkantor memerlukan paket Pro atau Enterprise.",
  SOFT_LOCK_ACTIVE:
    "Perusahaan sedang dalam status Soft Lock sehingga transaksi baru dibatasi.",
};

/** Maps HTTP 403/409 and borrowing API error codes to friendly Indonesian copy. */
export function borrowingActionErrorText(error: unknown): string {
  if (error && typeof error === "object") {
    const err = error as { status?: number; code?: string; message?: string };
    if (err.code && BORROWING_ERROR_BY_CODE[err.code]) {
      return BORROWING_ERROR_BY_CODE[err.code];
    }
    if (err.status === 403) {
      return (
        err.message?.trim() ||
        "Anda tidak memiliki izin untuk melakukan aksi ini."
      );
    }
    if (err.status === 409) {
      return (
        err.message?.trim() ||
        "Terjadi konflik status atau aset sudah berubah. Muat ulang halaman lalu coba lagi."
      );
    }
    if (err.message?.trim()) {
      return err.message.trim();
    }
  }
  return "Aksi peminjaman gagal diproses. Silakan coba lagi.";
}
