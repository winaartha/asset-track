/**
 * Pure display, tab-filter, and entitlement helpers for Borrowing List &
 * History (module 08, task 3.1).
 *
 * Framework-free (no React Native imports) so status badge resolution,
 * tab filtering, date/route labels, and Free Tier / Soft Lock checks are
 * unit tested directly in Node.
 */

import {
  borrowingStatusBadge,
  type BadgeToken,
  type BorrowingStatusKey,
} from "../theme/tokens.ts";
import { formatDateRange } from "./subscription-format.ts";

export type BorrowingTabKey = "incoming" | "outgoing" | "active" | "history";

export type BorrowingTabOption = {
  value: BorrowingTabKey;
  label: string;
};

/** Four Borrowing List tabs required by module 08 task 3.1. */
export const BORROWING_TAB_OPTIONS: readonly BorrowingTabOption[] = [
  { value: "incoming", label: "Masuk" },
  { value: "outgoing", label: "Keluar" },
  { value: "active", label: "Aktif" },
  { value: "history", label: "Riwayat" },
] as const;

export const BORROWING_STATUS_KEYS = [
  "pending_approval",
  "approved",
  "ready_for_handover",
  "borrowed",
  "partially_returned",
  "return_requested",
  "overdue",
  "completed",
  "rejected",
  "cancelled",
  "expired",
] as const satisfies readonly BorrowingStatusKey[];

export const BORROWING_ACTIVE_STATUSES: readonly BorrowingStatusKey[] = [
  "pending_approval",
  "approved",
  "ready_for_handover",
  "borrowed",
  "partially_returned",
  "return_requested",
  "overdue",
];

export const BORROWING_HISTORY_STATUSES: readonly BorrowingStatusKey[] = [
  "completed",
  "rejected",
  "cancelled",
  "expired",
];

const ACTIVE_STATUS_SET = new Set<string>(BORROWING_ACTIVE_STATUSES);
const HISTORY_STATUS_SET = new Set<string>(BORROWING_HISTORY_STATUSES);

const FALLBACK_BADGE = {
  color: "#64748B",
  bg: "#F1F5F9",
  border: "#CBD5E1",
} as const;

/** Resolves a borrowing header status to its style-guide badge token. */
export function borrowingStatusToken(status: string): BadgeToken {
  return (
    borrowingStatusBadge[status as BorrowingStatusKey] ?? {
      label: status || "—",
      ...FALLBACK_BADGE,
    }
  );
}

export type BorrowingDirectionParam = "incoming" | "outgoing" | "all";

/**
 * Maps the active UI tab to the server `direction` query parameter.
 * `Masuk`/`Keluar` filter on the server; `Aktif`/`Riwayat` read `all` and
 * filter by lifecycle group client-side.
 */
export function borrowingDirectionForTab(
  tab: BorrowingTabKey,
): BorrowingDirectionParam {
  if (tab === "incoming") return "incoming";
  if (tab === "outgoing") return "outgoing";
  return "all";
}

/** Client-side status filter applied to `Aktif` and `Riwayat` tabs. */
export function matchesBorrowingTab(
  status: string,
  tab: BorrowingTabKey,
): boolean {
  if (tab === "active") return ACTIVE_STATUS_SET.has(status);
  if (tab === "history") return HISTORY_STATUS_SET.has(status);
  return true;
}

/** Structural subset of `BorrowingListQuery` produced for `GET /borrowings`. */
export type BorrowingListQueryParams = {
  limit: number;
  offset: number;
  direction: BorrowingDirectionParam;
  q?: string;
};

export function borrowingListQuery(
  tab: BorrowingTabKey,
  search: string,
  offset: number,
  limit: number,
): BorrowingListQueryParams {
  const query: BorrowingListQueryParams = {
    limit,
    offset,
    direction: borrowingDirectionForTab(tab),
  };
  const trimmed = search.trim();
  if (trimmed) query.q = trimmed;
  return query;
}

/** Source and target office names with safe em-dash fallbacks. */
export function borrowingRouteParts(
  sourceOfficeName: string | null | undefined,
  targetOfficeName: string | null | undefined,
): { source: string; target: string } {
  return {
    source: sourceOfficeName?.trim() || "—",
    target: targetOfficeName?.trim() || "—",
  };
}

/** `Kantor Asal → Kantor Peminjam`, for accessibility labels and plain text. */
export function borrowingRouteLabel(
  sourceOfficeName: string | null | undefined,
  targetOfficeName: string | null | undefined,
): string {
  const { source, target } = borrowingRouteParts(sourceOfficeName, targetOfficeName);
  return `${source} → ${target}`;
}

/** Asset count copy rendered in tabular numerals on the request card. */
export function borrowingItemCountLabel(
  itemCount: number,
  activeItemCount?: number | null,
): string {
  const safeTotal = Number.isFinite(itemCount) ? Math.max(0, Math.floor(itemCount)) : 0;
  if (
    activeItemCount != null &&
    Number.isFinite(activeItemCount) &&
    activeItemCount > 0 &&
    activeItemCount < safeTotal
  ) {
    return `${Math.floor(activeItemCount)}/${safeTotal} aset aktif`;
  }
  return `${safeTotal} aset`;
}

/** `12 Mei 2026 – 19 Mei 2026` formatted in UTC via shared date helper. */
export function borrowingDateRangeLabel(
  startDate: string | null | undefined,
  endDate: string | null | undefined,
): string {
  return formatDateRange(startDate, endDate);
}

/** Structural subset of `SubscriptionStateResponse` used by borrowing paywall. */
export type BorrowingLockSourceLike = {
  soft_locked: boolean;
  plan?: {
    code?: string | null;
    name?: string | null;
    inter_office_borrowing?: boolean | null;
  } | null;
};

export type BorrowingLockState = {
  locked: boolean;
  reason: "soft_locked" | "plan_tier" | null;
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
 * Derives whether creating new borrowing requests is locked by Soft Lock or
 * Free Tier. Existing borrowing history always remains readable.
 */
export function borrowingLockFromSubscription(
  source: BorrowingLockSourceLike | null | undefined,
): BorrowingLockState {
  if (!source) return UNLOCKED;

  if (source.soft_locked) {
    return {
      locked: true,
      reason: "soft_locked",
      title: "Soft Lock Aktif",
      message:
        "Perusahaan melebihi kuota paket aktif. Pengajuan peminjaman baru dikunci, tetapi riwayat peminjaman tetap dapat dibaca.",
    };
  }

  const allowed = source.plan?.inter_office_borrowing;
  const planCode = source.plan?.code?.trim().toLowerCase();
  if (allowed === false || (allowed == null && planCode === "free")) {
    return {
      locked: true,
      reason: "plan_tier",
      title: "Fitur Peminjaman Terkunci",
      message:
        "Peminjaman antarkantor tersedia mulai paket Pro. Upgrade paket untuk mengajukan peminjaman baru; riwayat lama tetap dapat dibaca.",
    };
  }

  return UNLOCKED;
}

/** Contextual empty-state copy for each Borrowing List tab. */
export function borrowingEmptyCopy(
  tab: BorrowingTabKey,
  hasSearch: boolean,
): { title: string; description: string } {
  if (hasSearch) {
    return {
      title: "Tidak Ada Permintaan yang Cocok",
      description:
        "Tidak ada permintaan peminjaman yang cocok dengan kata kunci pencarian ini. Reset pencarian untuk melihat data lainnya.",
    };
  }

  switch (tab) {
    case "incoming":
      return {
        title: "Belum Ada Permintaan Masuk",
        description:
          "Permintaan peminjaman aset dari kantor lain yang ditujukan ke kantor Anda akan tampil di sini.",
      };
    case "outgoing":
      return {
        title: "Belum Ada Permintaan Keluar",
        description:
          "Pengajuan peminjaman aset yang dibuat oleh kantor Anda akan tampil di sini.",
      };
    case "active":
      return {
        title: "Tidak Ada Peminjaman Aktif",
        description:
          "Semua permintaan yang masih diproses, sedang dipinjam, atau terlambat akan tampil di tab ini.",
      };
    case "history":
      return {
        title: "Belum Ada Riwayat Peminjaman",
        description:
          "Peminjaman yang telah selesai, ditolak, dibatalkan, atau kedaluwarsa akan tersimpan di riwayat ini.",
      };
  }
}
