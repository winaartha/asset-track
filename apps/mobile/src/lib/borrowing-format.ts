/**
 * Pure display, filter, permission, and workflow helpers for the borrowing
 * screens (module 08, tasks 3.1–3.3).
 *
 * Everything here is framework-free so status badges, tab → query mapping,
 * the paid-tier lock, role/office action visibility, and return-inspection
 * payloads can be unit tested in Node. The backend stays the source of truth:
 * these rules only hide actions that the API would reject anyway.
 */

import {
  assetConditionBadge,
  borrowingStatusBadge,
  type BadgeToken,
  type BorrowingStatusKey,
} from "../theme/tokens.ts";
import { formatActivityTime, type ConfirmCopy } from "./asset-detail.ts";
import { parseAssetQrPayload } from "./qr-scan.ts";
import type { Role } from "./session.ts";
import { formatDate, formatDateRange } from "./subscription-format.ts";

export type { BorrowingStatusKey };

export type BorrowingItemStatusKey =
  | "pending"
  | "approved"
  | "ready_for_handover"
  | "borrowed"
  | "return_requested"
  | "returned_good"
  | "returned_damaged"
  | "lost"
  | "rejected"
  | "cancelled"
  | "expired";

export type ReturnConditionKey = "good" | "damaged" | "lost";

const FALLBACK_BADGE = {
  color: "#64748B",
  bg: "#F1F5F9",
} as const;

// ---------------------------------------------------------------------------
// Status badges
// ---------------------------------------------------------------------------

/**
 * Header status badge (`borrowing_requests.status`, style guide Bagian 03).
 */
export function borrowingStatusBadgeFor(status: string): BadgeToken {
  return (
    borrowingStatusBadge[status as BorrowingStatusKey] ?? {
      label: status || "—",
      ...FALLBACK_BADGE,
    }
  );
}

/**
 * Line-item badges. Statuses shared with the header reuse its token; the
 * return outcomes reuse the physical-condition palette so "returned damaged"
 * reads the same as a damaged asset elsewhere in the app.
 */
const ITEM_STATUS_BADGE: Record<BorrowingItemStatusKey, BadgeToken> = {
  pending: { ...borrowingStatusBadge.pending_approval, label: "Pending" },
  approved: borrowingStatusBadge.approved,
  ready_for_handover: borrowingStatusBadge.ready_for_handover,
  borrowed: borrowingStatusBadge.borrowed,
  return_requested: borrowingStatusBadge.return_requested,
  returned_good: {
    ...borrowingStatusBadge.completed,
    label: "Returned · Good",
  },
  returned_damaged: {
    ...assetConditionBadge.damaged,
    label: "Returned · Damaged",
  },
  lost: { ...borrowingStatusBadge.overdue, label: "Lost" },
  rejected: borrowingStatusBadge.rejected,
  cancelled: borrowingStatusBadge.cancelled,
  expired: borrowingStatusBadge.expired,
};

export function borrowingItemStatusBadge(status: string): BadgeToken {
  return (
    ITEM_STATUS_BADGE[status as BorrowingItemStatusKey] ?? {
      label: status || "—",
      ...FALLBACK_BADGE,
    }
  );
}

// ---------------------------------------------------------------------------
// List tabs and filters (task 3.1)
// ---------------------------------------------------------------------------

export type BorrowingTabKey = "incoming" | "outgoing" | "active" | "history";

export const BORROWING_TABS: readonly {
  key: BorrowingTabKey;
  label: string;
}[] = [
  { key: "incoming", label: "Masuk" },
  { key: "outgoing", label: "Keluar" },
  { key: "active", label: "Aktif" },
  { key: "history", label: "Riwayat" },
];

/**
 * Loans that still hold assets (approved through awaiting return).
 */
export const ACTIVE_BORROWING_STATUSES = [
  "borrowed",
  "overdue",
  "partially_returned",
  "return_requested",
  "ready_for_handover",
  "approved",
] as const satisfies readonly BorrowingStatusKey[];

/**
 * Final states shown in the Riwayat tab.
 */
export const HISTORY_BORROWING_STATUSES = [
  "completed",
  "rejected",
  "cancelled",
  "expired",
] as const satisfies readonly BorrowingStatusKey[];

export type BorrowingStatusFilter = "all" | BorrowingStatusKey;

/**
 * Status chips per tab. `GET /borrowings` accepts a single `status`, so the
 * Aktif/Riwayat tabs pick one status at a time (server-side pagination stays
 * exact) while Masuk/Keluar also offer "Semua".
 */
export function borrowingStatusFilters(
  tab: BorrowingTabKey,
): readonly BorrowingStatusFilter[] {
  switch (tab) {
    case "active":
      return ACTIVE_BORROWING_STATUSES;
    case "history":
      return HISTORY_BORROWING_STATUSES;
    default:
      return [
        "all",
        "pending_approval",
        ...ACTIVE_BORROWING_STATUSES,
        ...HISTORY_BORROWING_STATUSES,
      ];
  }
}

export function defaultBorrowingStatusFilter(
  tab: BorrowingTabKey,
): BorrowingStatusFilter {
  return borrowingStatusFilters(tab)[0] ?? "all";
}

export function borrowingStatusFilterLabel(
  filter: BorrowingStatusFilter,
): string {
  return filter === "all" ? "Semua" : borrowingStatusBadgeFor(filter).label;
}

export type BorrowingListFilters = {
  tab: BorrowingTabKey;
  status: BorrowingStatusFilter;
  search: string;
};

export function initialBorrowingFilters(
  tab: BorrowingTabKey = "incoming",
): BorrowingListFilters {
  return { tab, status: defaultBorrowingStatusFilter(tab), search: "" };
}

/**
 * Structural subset of the generated `BorrowingListQuery` DTO.
 */
export type BorrowingListQueryParams = {
  limit: number;
  offset: number;
  direction: "incoming" | "outgoing" | "all";
  status?: BorrowingStatusKey;
  q?: string;
};

/**
 * Maps UI tab/filter state to `GET /api/v1/borrowings` query params.
 */
export function borrowingListQuery(
  filters: BorrowingListFilters,
  offset: number,
  limit: number,
): BorrowingListQueryParams {
  const direction =
    filters.tab === "incoming" || filters.tab === "outgoing"
      ? filters.tab
      : "all";
  const query: BorrowingListQueryParams = { limit, offset, direction };
  if (filters.status !== "all") query.status = filters.status;
  const search = filters.search.trim();
  if (search) query.q = search;
  return query;
}

// ---------------------------------------------------------------------------
// Card / header copy
// ---------------------------------------------------------------------------

export type BorrowingSummaryLike = {
  request_code: string;
  source_office_name: string;
  target_office_name: string;
  requested_start_date: string;
  expected_return_date: string;
  item_count: number;
  active_item_count: number;
  status: string;
};

/**
 * `Kantor Bali → Kantor Jakarta` (asset owner → borrower).
 */
export function borrowingRouteLabel(
  summary: Pick<
    BorrowingSummaryLike,
    "source_office_name" | "target_office_name"
  >,
): string {
  const source = summary.source_office_name.trim() || "—";
  const target = summary.target_office_name.trim() || "—";
  return `${source} → ${target}`;
}

export function borrowingPeriodLabel(
  summary: Pick<
    BorrowingSummaryLike,
    "requested_start_date" | "expected_return_date"
  >,
): string {
  return formatDateRange(
    summary.requested_start_date,
    summary.expected_return_date,
  );
}

/**
 * `3 aset` or `3 aset · 1 belum kembali` while a loan is partially returned.
 */
export function borrowingItemCountLabel(
  summary: Pick<
    BorrowingSummaryLike,
    "item_count" | "active_item_count" | "status"
  >,
): string {
  const base = `${summary.item_count} aset`;
  const stillOut =
    summary.status === "partially_returned" &&
    summary.active_item_count > 0 &&
    summary.active_item_count < summary.item_count;
  return stillOut
    ? `${base} · ${summary.active_item_count} belum kembali`
    : base;
}

/**
 * Screen-reader label for one list card.
 */
export function borrowingCardAccessibilityLabel(
  summary: BorrowingSummaryLike,
): string {
  return `Permintaan ${summary.request_code}. ${borrowingRouteLabel(summary)}. ${borrowingItemCountLabel(summary)}. Periode ${borrowingPeriodLabel(summary)}. Status ${borrowingStatusBadgeFor(summary.status).label}.`;
}

// ---------------------------------------------------------------------------
// Paid-tier / Soft Lock gate
// ---------------------------------------------------------------------------

export type BorrowingLockSourceLike = {
  soft_locked: boolean;
  plan?: { name?: string; inter_office_borrowing?: boolean } | null;
};

export type BorrowingLockState = {
  locked: boolean;
  reason: "plan" | "soft_locked" | null;
  title: string;
  message: string;
};

const UNLOCKED: BorrowingLockState = {
  locked: false,
  reason: null,
  title: "",
  message: "",
};

/**
 * Creating a request needs a paid plan and no Soft Lock. Reading existing
 * loans and finishing active returns stay allowed in both states (BR-10), so
 * the lock only disables the create CTA. The API enforces the same rule.
 */
export function borrowingLockFromSubscription(
  source: BorrowingLockSourceLike | null | undefined,
): BorrowingLockState {
  if (!source) return UNLOCKED;

  if (source.plan && source.plan.inter_office_borrowing === false) {
    return {
      locked: true,
      reason: "plan",
      title: "Fitur Peminjaman Terkunci",
      message:
        "Peminjaman antarkantor tersedia mulai paket Pro. Riwayat peminjaman yang sudah ada tetap dapat dibaca.",
    };
  }

  if (source.soft_locked) {
    return {
      locked: true,
      reason: "soft_locked",
      title: "Soft Lock Aktif",
      message:
        "Perusahaan melebihi kuota paket aktif. Pengajuan peminjaman baru dibatasi, tetapi pengembalian pinjaman yang sedang berjalan tetap dapat diproses.",
    };
  }

  return UNLOCKED;
}

// ---------------------------------------------------------------------------
// Role / office scope (tasks 3.2–3.3)
// ---------------------------------------------------------------------------

export type BorrowingActor = {
  role: Role;
  officeId: string | null;
};

const COMPANY_WIDE_ROLES: readonly Role[] = ["company_owner", "company_admin"];
const BORROWING_MEMBER_ROLES: readonly Role[] = [
  "company_owner",
  "company_admin",
  "office_admin",
  "inventory_manager",
];

/**
 * Mirrors the API's `BorrowingApprover` dependency (no Inventory Manager).
 */
const BORROWING_APPROVER_ROLES: readonly Role[] = [
  "company_owner",
  "company_admin",
  "office_admin",
];

export function canUseBorrowings(role: Role): boolean {
  return BORROWING_MEMBER_ROLES.includes(role);
}

export function isCompanyWideBorrowingRole(role: Role): boolean {
  return COMPANY_WIDE_ROLES.includes(role);
}

export function canApproveBorrowings(role: Role): boolean {
  return BORROWING_APPROVER_ROLES.includes(role);
}

/**
 * Which side of the transaction the actor acts for. Company Owner/Admin may
 * act for both offices (override); office-scoped roles only for their office.
 */
export function borrowingSides(
  actor: BorrowingActor,
  header: { source_office_id: string; target_office_id: string },
): { source: boolean; target: boolean } {
  if (isCompanyWideBorrowingRole(actor.role)) {
    return { source: true, target: true };
  }
  if (!actor.officeId || !canUseBorrowings(actor.role)) {
    return { source: false, target: false };
  }
  return {
    source: header.source_office_id === actor.officeId,
    target: header.target_office_id === actor.officeId,
  };
}

// ---------------------------------------------------------------------------
// Detail timeline (task 3.3)
// ---------------------------------------------------------------------------

export type BorrowingTimelineLike = {
  created_at: string;
  requested_by_name?: string | null;
  approved_at?: string | null;
  approved_by_name?: string | null;
  ready_at?: string | null;
  received_at?: string | null;
  received_by_name?: string | null;
  completed_at?: string | null;
};

export type BorrowingTimelineEntry = {
  label: string;
  timestamp: string;
  actor: string | null;
};

/**
 * Chronological milestones that already happened (UTC timestamps).
 */
export function borrowingTimeline(
  detail: BorrowingTimelineLike,
): BorrowingTimelineEntry[] {
  const steps: [
    string,
    string | null | undefined,
    string | null | undefined,
  ][] = [
    ["Diajukan", detail.created_at, detail.requested_by_name],
    ["Disetujui", detail.approved_at, detail.approved_by_name],
    ["Siap diserahkan", detail.ready_at, null],
    ["Diterima kantor peminjam", detail.received_at, detail.received_by_name],
    ["Selesai", detail.completed_at, null],
  ];
  return steps
    .filter(([, at]) => Boolean(at))
    .map(([label, at, actor]) => ({
      label,
      timestamp: formatActivityTime(at),
      actor: actor?.trim() || null,
    }));
}

// ---------------------------------------------------------------------------
// Workflow actions (task 3.3)
// ---------------------------------------------------------------------------

export type BorrowingItemLike = {
  id: string;
  asset_id: string;
  asset_code: string;
  asset_name: string;
  status: string;
};

export type BorrowingExtensionLike = {
  id: string;
  status: string;
  requested_expected_return_date: string;
};

export type BorrowingDetailLike = {
  status: string;
  source_office_id: string;
  target_office_id: string;
  expected_return_date: string;
  items: readonly BorrowingItemLike[];
  extensions: readonly BorrowingExtensionLike[];
};

export type BorrowingActionSet = {
  approve: boolean;
  reject: boolean;
  cancel: boolean;
  markReady: boolean;
  confirmReceive: boolean;
  requestExtension: boolean;
  decideExtension: boolean;
  requestReturn: boolean;
  confirmReturn: boolean;
};

const CANCELLABLE_STATUSES = [
  "pending_approval",
  "approved",
  "ready_for_handover",
];

const ON_LOAN_STATUSES = [
  "borrowed",
  "overdue",
  "partially_returned",
  "return_requested",
];

const EXTENDABLE_STATUSES = ["borrowed", "overdue", "partially_returned"];

export function pendingExtension<T extends BorrowingExtensionLike>(detail: {
  extensions: readonly T[];
}): T | null {
  return (
    detail.extensions.find((extension) => extension.status === "pending") ??
    null
  );
}

/**
 * Items still at the borrower that can be sent back (full or partial return).
 */
export function returnableItems<T extends BorrowingItemLike>(
  items: readonly T[],
): T[] {
  return items.filter((item) => item.status === "borrowed");
}

/**
 * Items the borrower sent back and the owner office must inspect.
 */
export function inspectableItems<T extends BorrowingItemLike>(
  items: readonly T[],
): T[] {
  return items.filter((item) => item.status === "return_requested");
}

/**
 * Items expected at handover (the receive scanner checks these).
 */
export function handoverItems<T extends BorrowingItemLike>(
  items: readonly T[],
): T[] {
  return items.filter((item) => item.status === "ready_for_handover");
}

/**
 * Actions to render for this actor and status. Anything returned `false` is
 * hidden, so the screen never offers a button the API is certain to reject.
 */
export function availableBorrowingActions(
  actor: BorrowingActor,
  detail: BorrowingDetailLike,
): BorrowingActionSet {
  const sides = borrowingSides(actor, detail);
  const approver = canApproveBorrowings(actor.role);
  const status = detail.status;
  const onLoan = ON_LOAN_STATUSES.includes(status);

  return {
    approve: status === "pending_approval" && sides.source && approver,
    reject: status === "pending_approval" && sides.source && approver,
    cancel: CANCELLABLE_STATUSES.includes(status) && sides.target,
    markReady: status === "approved" && sides.source,
    confirmReceive: status === "ready_for_handover" && sides.target,
    requestExtension:
      EXTENDABLE_STATUSES.includes(status) &&
      sides.target &&
      pendingExtension(detail) === null,
    decideExtension:
      pendingExtension(detail) !== null && sides.source && approver,
    requestReturn:
      onLoan && sides.target && returnableItems(detail.items).length > 0,
    confirmReturn: sides.source && inspectableItems(detail.items).length > 0,
  };
}

export function hasAnyBorrowingAction(actions: BorrowingActionSet): boolean {
  return Object.values(actions).some(Boolean);
}

export type PrimaryBorrowingAction =
  | "approve"
  | "markReady"
  | "confirmReceive"
  | "confirmReturn"
  | "decideExtension"
  | "requestReturn"
  | "requestExtension";

/**
 * Next step in the workflow, highest first; destructive actions never qualify.
 */
const PRIMARY_PRIORITY: readonly PrimaryBorrowingAction[] = [
  "approve",
  "markReady",
  "confirmReceive",
  "confirmReturn",
  "decideExtension",
  "requestReturn",
  "requestExtension",
];

/**
 * The single action rendered as the Primary CTA (style guide: max one per
 * screen). Every other action is outline, and reject/cancel stay danger.
 */
export function primaryBorrowingAction(
  actions: BorrowingActionSet,
): PrimaryBorrowingAction | null {
  return PRIMARY_PRIORITY.find((key) => actions[key]) ?? null;
}

// ---------------------------------------------------------------------------
// Confirmation copy (ConfirmDialog, style guide section 7 state 5)
// ---------------------------------------------------------------------------

type HeaderCopyLike = {
  request_code: string;
  source_office_name: string;
  target_office_name: string;
  item_count: number;
};

export function approveConfirmCopy(detail: HeaderCopyLike): ConfirmCopy {
  return {
    title: "Setujui Peminjaman?",
    message: `${detail.item_count} aset dari ${detail.source_office_name} akan dikunci untuk ${detail.target_office_name}. Permintaan lain yang menunggu aset yang sama akan ditolak otomatis.`,
    confirmLabel: "Ya, Setujui",
    destructive: false,
  };
}

export function markReadyConfirmCopy(detail: HeaderCopyLike): ConfirmCopy {
  return {
    title: "Tandai Siap Diserahkan?",
    message: `Kantor ${detail.target_office_name} akan diberi tahu bahwa ${detail.item_count} aset siap diambil.`,
    confirmLabel: "Ya, Siap Diserahkan",
    destructive: false,
  };
}

export function confirmReceiveCopy(
  detail: HeaderCopyLike,
  scannedCount: number | null,
): ConfirmCopy {
  const scanned =
    scannedCount === null
      ? ""
      : ` ${scannedCount} dari ${detail.item_count} aset sudah dicocokkan lewat scan QR.`;
  return {
    title: "Konfirmasi Penerimaan?",
    message: `Lokasi aset akan berpindah ke ${detail.target_office_name} dan statusnya menjadi Borrowed. Kepemilikan tetap milik ${detail.source_office_name}.${scanned}`,
    confirmLabel: "Ya, Sudah Diterima",
    destructive: false,
  };
}

export function decideExtensionConfirmCopy(
  approve: boolean,
  requestedDate: string,
): ConfirmCopy {
  const date = formatDate(requestedDate);
  return approve
    ? {
        title: "Setujui Perpanjangan?",
        message: `Tanggal kembali akan diperbarui menjadi ${date}.`,
        confirmLabel: "Ya, Setujui",
        destructive: false,
      }
    : {
        title: "Tolak Perpanjangan?",
        message: `Permintaan perpanjangan sampai ${date} akan ditolak. Tanggal kembali tidak berubah.`,
        confirmLabel: "Ya, Tolak",
        destructive: true,
      };
}

// ---------------------------------------------------------------------------
// Return inspection (task 3.3)
// ---------------------------------------------------------------------------

export const RETURN_CONDITION_KEYS = [
  "good",
  "damaged",
  "lost",
] as const satisfies readonly ReturnConditionKey[];

const RETURN_CONDITION_LABELS: Record<ReturnConditionKey, string> = {
  good: "Baik",
  damaged: "Rusak",
  lost: "Hilang",
};

export function returnConditionLabel(condition: ReturnConditionKey): string {
  return RETURN_CONDITION_LABELS[condition];
}

export type InspectionDraft = Record<
  string,
  { condition: ReturnConditionKey | null; notes: string }
>;

export type InspectionPayload = {
  items: {
    borrowing_item_id: string;
    condition: ReturnConditionKey;
    notes?: string;
  }[];
};

export type InspectionBuildResult =
  | { ok: true; body: InspectionPayload; damaged: number; lost: number }
  | { ok: false; message: string };

export const INSPECTION_NOTES_MAX_LENGTH = 500;

/**
 * Builds the `confirm-return` body from the inspection modal. Every inspected
 * item needs a condition; notes are optional but required in practice for
 * damaged/lost items so the owner office records what happened.
 */
export function buildReturnInspection(
  itemIds: readonly string[],
  draft: InspectionDraft,
): InspectionBuildResult {
  if (itemIds.length === 0) {
    return { ok: false, message: "Tidak ada aset yang menunggu pemeriksaan." };
  }

  const items: InspectionPayload["items"] = [];
  let damaged = 0;
  let lost = 0;

  for (const id of itemIds) {
    const entry = draft[id];
    if (!entry?.condition) {
      return {
        ok: false,
        message: "Pilih kondisi untuk setiap aset yang dikembalikan.",
      };
    }
    const notes = entry.notes.trim();
    if (notes.length > INSPECTION_NOTES_MAX_LENGTH) {
      return {
        ok: false,
        message: `Catatan pemeriksaan maksimal ${INSPECTION_NOTES_MAX_LENGTH} karakter.`,
      };
    }
    if (entry.condition !== "good" && !notes) {
      return {
        ok: false,
        message: "Tambahkan catatan untuk aset yang rusak atau hilang.",
      };
    }
    if (entry.condition === "damaged") damaged += 1;
    if (entry.condition === "lost") lost += 1;
    items.push(
      notes
        ? { borrowing_item_id: id, condition: entry.condition, notes }
        : { borrowing_item_id: id, condition: entry.condition },
    );
  }

  return { ok: true, body: { items }, damaged, lost };
}

/**
 * Damaged/lost outcomes change asset status and depreciation, so confirm them.
 */
export function inspectionConfirmCopy(
  damaged: number,
  lost: number,
): ConfirmCopy | null {
  if (damaged === 0 && lost === 0) return null;
  const parts: string[] = [];
  if (damaged > 0)
    parts.push(`${damaged} aset rusak akan berstatus Under Maintenance`);
  if (lost > 0)
    parts.push(
      `${lost} aset hilang akan berstatus Lost dan penyusutannya dihentikan`,
    );
  return {
    title: "Konfirmasi Kondisi Rusak/Hilang?",
    message: `${parts.join("; ")}. Keputusan ini tercatat di riwayat aset.`,
    confirmLabel: "Ya, Simpan Pemeriksaan",
    destructive: true,
  };
}

// ---------------------------------------------------------------------------
// Receive scanner (task 3.3, "Confirm Receive dengan opsi scan QR")
// ---------------------------------------------------------------------------

const ASSET_QR_PREFIX = "assettrack://assets/";

/**
 * Asset id from a scanned label, using the scanner's strict on-device check
 * (`assettrack://assets/<uuid>` only). Matching against the handover items is
 * local; the API re-validates `scanned_asset_ids` on confirm.
 */
export function scannedAssetId(raw: string): string | null {
  const payload = parseAssetQrPayload(raw);
  return payload ? payload.slice(ASSET_QR_PREFIX.length) : null;
}

export type ReceiveScanOutcome = "matched" | "duplicate" | "unexpected";

/**
 * Classifies one scanned asset id against the items awaiting handover.
 */
export function classifyReceiveScan(
  expectedAssetIds: readonly string[],
  scannedAssetIds: readonly string[],
  assetId: string,
): ReceiveScanOutcome {
  const id = assetId.toLowerCase();
  if (!expectedAssetIds.some((expected) => expected.toLowerCase() === id)) {
    return "unexpected";
  }
  return scannedAssetIds.some((scanned) => scanned.toLowerCase() === id)
    ? "duplicate"
    : "matched";
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

/**
 * Typed Expo Router target for Borrowing Detail (`borrowings/[id]/index.tsx`).
 */
export function borrowingDetailTarget(borrowingId: string): {
  pathname: "/(app)/borrowings/[id]/index";
  params: { id: string };
} {
  return {
    pathname: "/(app)/borrowings/[id]/index",
    params: { id: borrowingId.trim() },
  };
}

/**
 * Typed target for the QR receive scanner (`borrowings/[id]/receive.tsx`).
 */
export function borrowingReceiveTarget(borrowingId: string): {
  pathname: "/(app)/borrowings/[id]/receive";
  params: { id: string };
} {
  return {
    pathname: "/(app)/borrowings/[id]/receive",
    params: { id: borrowingId.trim() },
  };
}

// ---------------------------------------------------------------------------
// Dates and errors
// ---------------------------------------------------------------------------

/**
 * Device-local calendar day as `YYYY-MM-DD` (the borrower's "today").
 */
export function todayIsoDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const BORROWING_ERROR_CODES: Record<string, string> = {
  NOT_IMPLEMENTED:
    "Layanan peminjaman belum tersedia di server. Coba lagi setelah backend modul 08 aktif.",
  SUBSCRIPTION_SOFT_LOCKED:
    "Perusahaan sedang Soft Lock. Pengajuan peminjaman baru dibatasi sampai pemakaian kembali di bawah kuota.",
  QUOTA_EXCEEDED_SOFT_LOCK:
    "Perusahaan sedang Soft Lock. Pengajuan peminjaman baru dibatasi sampai pemakaian kembali di bawah kuota.",
  FEATURE_NOT_AVAILABLE: "Peminjaman antarkantor tersedia mulai paket Pro.",
};

/**
 * Friendly copy for borrowing errors. Codes win; otherwise `403`/`409`
 * explain the two common race/permission cases. Returns `null` so callers can
 * fall back to the server message.
 */
export function borrowingErrorText(
  error: { status?: number; code?: string | null } | null | undefined,
): string | null {
  if (!error) return null;
  const mapped = error.code ? BORROWING_ERROR_CODES[error.code] : undefined;
  if (mapped) return mapped;
  if (error.status === 409) {
    return "Status peminjaman sudah berubah. Muat ulang halaman untuk melihat status terbaru.";
  }
  if (error.status === 403) {
    return "Akun Anda tidak memiliki wewenang untuk aksi ini pada peminjaman tersebut.";
  }
  return null;
}
