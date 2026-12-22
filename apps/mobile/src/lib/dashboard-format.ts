/**
 * Pure display & role-scope helpers for the Home Dashboard (module 09, task 2.1).
 *
 * Framework-free (no React Native, no Expo, no API client) so every metric
 * derivation, quota conversion, distribution bar calculation, and role rule can
 * be unit tested in Node.
 */

import {
  accumulatedLabel,
  DEPRECIATION_DISCLAIMER_FALLBACK,
  disclaimerText,
  moneyLabel,
} from "./depreciation-format.ts";
import type { Role } from "./session.ts";
import { formatDate, type QuotaLike } from "./subscription-format.ts";

export type DashboardScope = "company" | "office";

export type DashboardCountBucketLike = {
  key: string;
  label: string;
  count: number;
};

export type CompanyOfficeBreakdownLike = {
  office_id: string;
  office_name: string;
  office_code: string;
  asset_count: number;
  borrowed_out_count: number;
  borrowed_in_count: number;
  total_book_value: string;
};

export type DashboardQuotaSummaryLike = {
  plan_code: string;
  plan_name: string;
  soft_locked: boolean;
  offices_used: number;
  offices_limit: number | null;
  offices_unlimited: boolean;
  assets_used: number;
  assets_limit: number | null;
  assets_unlimited: boolean;
  users_used: number;
  users_limit: number | null;
  users_unlimited: boolean;
};

export type OfficeDashboardLike = {
  office_id: string;
  office_name: string;
  office_code: string;
  total_assets: number;
  status_counts: readonly DashboardCountBucketLike[];
  condition_counts: readonly DashboardCountBucketLike[];
  pending_incoming_borrowings: number;
  pending_outgoing_borrowings: number;
  pending_return_requests: number;
  overdue_borrowings: number;
  active_borrowed_in: number;
  active_borrowed_out: number;
  total_book_value: string;
};

export type CompanyDashboardLike = {
  company_id: string;
  company_name: string;
  total_offices: number;
  total_assets: number;
  status_counts: readonly DashboardCountBucketLike[];
  condition_counts: readonly DashboardCountBucketLike[];
  pending_approvals: number;
  overdue_borrowings: number;
  active_borrowings: number;
  total_acquisition_cost: string;
  total_accumulated_depreciation: string;
  total_book_value: string;
  disclaimer: string;
  offices: readonly CompanyOfficeBreakdownLike[];
  quota: DashboardQuotaSummaryLike;
};

export type OfficeDistributionRow = {
  officeId: string;
  officeName: string;
  officeCode: string;
  assetCount: number;
  sharePercent: number;
  barWidthPercent: number;
  bookValueLabel: string;
  borrowedOutCount: number;
  borrowedInCount: number;
};

export type PendingBorrowingBannerModel = {
  totalAttention: number;
  pendingCount: number;
  overdueCount: number;
  badgeLabel: string;
  badgeTone: "warning" | "danger" | "success";
  title: string;
  description: string;
};

const COMPANY_DASHBOARD_ROLES: readonly Role[] = [
  "company_owner",
  "company_admin",
];

/** Company-level roles can toggle between Company Dashboard and Office Dashboard. */
export function canViewCompanyDashboard(role: Role): boolean {
  return COMPANY_DASHBOARD_ROLES.includes(role);
}

/** Default tab shown when opening Home. */
export function defaultDashboardScope(role: Role): DashboardScope {
  return canViewCompanyDashboard(role) ? "company" : "office";
}

/** Look up a named bucket count safely (returns 0 when missing). */
export function bucketCount(
  buckets: readonly DashboardCountBucketLike[] | null | undefined,
  key: string,
): number {
  if (!buckets) return 0;
  const match = buckets.find((bucket) => bucket.key === key);
  return match ? Math.max(0, match.count) : 0;
}

function toQuotaLike(
  resource: "offices" | "assets" | "users",
  used: number,
  limit: number | null,
  unlimited: boolean,
): QuotaLike {
  const safeUsed = Math.max(0, used);
  const remaining =
    unlimited || limit === null ? null : Math.max(0, limit - safeUsed);
  const exceeded = !unlimited && limit !== null && safeUsed > limit;
  return {
    resource,
    used: safeUsed,
    limit,
    remaining,
    unlimited,
    exceeded,
  };
}

/**
 * Converts `DashboardQuotaSummary` into the `QuotaLike[]` shape consumed by
 * the shared `<QuotaMeter />` component from module 04.
 */
export function dashboardQuotaItems(
  quota: DashboardQuotaSummaryLike,
): QuotaLike[] {
  return [
    toQuotaLike(
      "offices",
      quota.offices_used,
      quota.offices_limit,
      quota.offices_unlimited,
    ),
    toQuotaLike(
      "assets",
      quota.assets_used,
      quota.assets_limit,
      quota.assets_unlimited,
    ),
    toQuotaLike(
      "users",
      quota.users_used,
      quota.users_limit,
      quota.users_unlimited,
    ),
  ];
}

/**
 * Sorts offices by asset count descending and derives percentage widths for the
 * horizontal distribution bars on Company Dashboard.
 */
export function officeDistributionRows(
  offices: readonly CompanyOfficeBreakdownLike[],
  totalAssets: number,
): OfficeDistributionRow[] {
  if (offices.length === 0) return [];
  const sorted = [...offices].sort((a, b) => b.asset_count - a.asset_count);
  const maxCount = Math.max(...sorted.map((o) => Math.max(0, o.asset_count)), 0);
  const denominator = totalAssets > 0 ? totalAssets : 0;

  return sorted.map((office) => {
    const count = Math.max(0, office.asset_count);
    const sharePercent =
      denominator > 0 ? Math.min(100, Math.round((count / denominator) * 100)) : 0;
    const barWidthPercent =
      maxCount > 0 && count > 0
        ? Math.max(6, Math.round((count / maxCount) * 100))
        : 0;
    return {
      officeId: office.office_id,
      officeName: office.office_name.trim() || "Kantor",
      officeCode: office.office_code.trim() || "—",
      assetCount: count,
      sharePercent,
      barWidthPercent,
      bookValueLabel: moneyLabel(office.total_book_value),
      borrowedOutCount: Math.max(0, office.borrowed_out_count),
      borrowedInCount: Math.max(0, office.borrowed_in_count),
    };
  });
}

/** Summary model for the pending borrowing/approval card on Company Dashboard. */
export function companyPendingBorrowingModel(
  dashboard: Pick<
    CompanyDashboardLike,
    "pending_approvals" | "overdue_borrowings" | "active_borrowings"
  >,
): PendingBorrowingBannerModel {
  const pending = Math.max(0, dashboard.pending_approvals);
  const overdue = Math.max(0, dashboard.overdue_borrowings);
  const active = Math.max(0, dashboard.active_borrowings);
  const totalAttention = pending + overdue;

  if (totalAttention === 0) {
    return {
      totalAttention: 0,
      pendingCount: 0,
      overdueCount: 0,
      badgeLabel: "Aman",
      badgeTone: "success",
      title: "Tidak Ada Permintaan Tertunda",
      description:
        active > 0
          ? `${active} peminjaman aktif berjalan sesuai jadwal.`
          : "Seluruh permintaan peminjaman sudah ditindaklanjuti.",
    };
  }

  const parts: string[] = [];
  if (pending > 0) parts.push(`${pending} permintaan menunggu persetujuan`);
  if (overdue > 0) parts.push(`${overdue} peminjaman melewati jatuh tempo`);
  if (active > 0) parts.push(`${active} sedang aktif`);

  return {
    totalAttention,
    pendingCount: pending,
    overdueCount: overdue,
    badgeLabel: pending > 0 ? "Pending" : "Overdue",
    badgeTone: overdue > 0 && pending === 0 ? "danger" : "warning",
    title: `Butuh Persetujuan (${pending})`,
    description: parts.join(" • "),
  };
}

/** Summary model for the pending borrowing/return card on Office Dashboard. */
export function officePendingBorrowingModel(
  dashboard: Pick<
    OfficeDashboardLike,
    | "pending_incoming_borrowings"
    | "pending_outgoing_borrowings"
    | "pending_return_requests"
    | "overdue_borrowings"
  >,
): PendingBorrowingBannerModel {
  const incoming = Math.max(0, dashboard.pending_incoming_borrowings);
  const outgoing = Math.max(0, dashboard.pending_outgoing_borrowings);
  const returns = Math.max(0, dashboard.pending_return_requests);
  const overdue = Math.max(0, dashboard.overdue_borrowings);
  const pendingCount = incoming + returns;
  const totalAttention = pendingCount + overdue;

  if (totalAttention === 0 && outgoing === 0) {
    return {
      totalAttention: 0,
      pendingCount: 0,
      overdueCount: 0,
      badgeLabel: "Aman",
      badgeTone: "success",
      title: "Tidak Ada Permintaan Tertunda",
      description:
        "Tidak ada persetujuan peminjaman atau konfirmasi pengembalian yang menunggu di kantor ini.",
    };
  }

  const parts: string[] = [];
  if (incoming > 0) parts.push(`${incoming} permintaan masuk`);
  if (returns > 0) parts.push(`${returns} pengembalian perlu konfirmasi`);
  if (outgoing > 0) parts.push(`${outgoing} pengajuan keluar menunggu`);
  if (overdue > 0) parts.push(`${overdue} terlambat dikembalikan`);

  return {
    totalAttention,
    pendingCount,
    overdueCount: overdue,
    badgeLabel: overdue > 0 && pendingCount === 0 ? "Overdue" : "Pending",
    badgeTone: overdue > 0 && pendingCount === 0 ? "danger" : "warning",
    title:
      pendingCount > 0
        ? `Butuh Persetujuan (${pendingCount})`
        : overdue > 0
          ? `Terlambat Dikembalikan (${overdue})`
          : `Pengajuan Keluar (${outgoing})`,
    description: parts.join(" • "),
  };
}

/** Formatted book value trio + official depreciation disclaimer. */
export function companyBookValueModel(
  dashboard: Pick<
    CompanyDashboardLike,
    | "total_acquisition_cost"
    | "total_accumulated_depreciation"
    | "total_book_value"
    | "disclaimer"
  >,
): {
  bookValue: string;
  acquisitionCost: string;
  accumulatedDepreciation: string;
  disclaimer: string;
} {
  return {
    bookValue: moneyLabel(dashboard.total_book_value),
    acquisitionCost: moneyLabel(dashboard.total_acquisition_cost),
    accumulatedDepreciation: accumulatedLabel(
      dashboard.total_accumulated_depreciation,
    ),
    disclaimer: disclaimerText(dashboard.disclaimer),
  };
}

/** Formatted office book value + official disclaimer fallback. */
export function officeBookValueModel(
  dashboard: Pick<OfficeDashboardLike, "total_book_value">,
): { bookValue: string; disclaimer: string } {
  return {
    bookValue: moneyLabel(dashboard.total_book_value),
    disclaimer: DEPRECIATION_DISCLAIMER_FALLBACK,
  };
}

const ACTIVITY_ACTION_LABELS: Record<string, string> = {
  created: "Aset Dibuat",
  updated: "Aset Diperbarui",
  archived: "Aset Diarsipkan",
  condition_changed: "Kondisi Berubah",
  status_changed: "Status Berubah",
  photo_uploaded: "Foto Diunggah",
  photo_deleted: "Foto Dihapus",
  borrowed: "Dipinjam",
  returned: "Dikembalikan",
  location_moved: "Lokasi Berpindah",
  maintenance: "Pemeliharaan",
};

/** Human-readable Indonesian label for an activity log action code. */
export function activityActionLabel(action: string): string {
  const normalized = action.trim().toLowerCase();
  if (!normalized) return "Aktivitas";
  const mapped = ACTIVITY_ACTION_LABELS[normalized];
  if (mapped) return mapped;
  return normalized
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(" ");
}

/** Default number of activity items shown before expanding "Lihat selengkapnya". */
export const RECENT_ACTIVITIES_PREVIEW_LIMIT = 4;

/** Slice recent dashboard activities to the preview limit unless expanded. */
export function visibleRecentActivities<T>(
  activities: readonly T[],
  expanded: boolean,
  previewLimit: number = RECENT_ACTIVITIES_PREVIEW_LIMIT,
): {
  items: readonly T[];
  hasMore: boolean;
  remainingCount: number;
} {
  const limit = Math.max(1, Math.trunc(previewLimit));
  const hasMore = activities.length > limit;
  const remainingCount = hasMore ? activities.length - limit : 0;
  return {
    items: expanded || !hasMore ? activities : activities.slice(0, limit),
    hasMore,
    remainingCount,
  };
}

/** Short date label for activity timestamps on the Office Dashboard. */
export function activityDateLabel(iso: string | null | undefined): string {
  return formatDate(iso);
}
