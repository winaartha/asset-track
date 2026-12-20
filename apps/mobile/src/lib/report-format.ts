/**
 * Pure catalog, filter, validation, export URL, and display helpers for the
 * Reports screen (module 09, task 2.2 — PRD §22C).
 *
 * Framework-free (no React Native, no Expo, no API client) so every rule can
 * be unit tested directly in Node.
 */

import type {
  AssetConditionKey,
  AssetStatusKey,
} from "./asset-format.ts";
import { DEPRECIATION_DISCLAIMER_FALLBACK } from "./depreciation-format.ts";
import { buildUrl, type QueryValue } from "./http.ts";
import { formatDate } from "./subscription-format.ts";
import type { BorrowingStatusKey } from "../theme/tokens.ts";

export type ReportTypeKey =
  | "all_assets"
  | "assets_by_office"
  | "asset_conditions"
  | "borrowing_history"
  | "return_history"
  | "physical_movements"
  | "lost_or_damaged"
  | "activity_logs"
  | "depreciation"
  | "book_value";

export type ReportExportFormat = "csv" | "pdf";

export type ReturnConditionKey = "good" | "damaged" | "lost";

export type ReportFilterSupport = {
  office?: boolean;
  category?: boolean;
  condition?: boolean;
  operationalStatus?: boolean;
  borrowingStatus?: boolean;
  returnCondition?: boolean;
  dateRange?: boolean;
  asOfDate?: boolean;
};

export type ReportCatalogEntry = {
  type: ReportTypeKey;
  label: string;
  shortLabel: string;
  description: string;
  /** Basic reports are available in-app on Free Tier; advanced require Paid Tier. */
  tier: "basic" | "advanced";
  filters: ReportFilterSupport;
  includesDepreciationDisclaimer?: boolean;
};

/**
 * The 10 reports defined in PRD §22C.
 * Basic (4): `all_assets`, `assets_by_office`, `asset_conditions`, `activity_logs`.
 * Advanced (6): `borrowing_history`, `return_history`, `physical_movements`,
 * `lost_or_damaged`, `depreciation`, `book_value`.
 */
export const REPORT_CATALOG: readonly ReportCatalogEntry[] = [
  {
    type: "all_assets",
    label: "Laporan Seluruh Aset",
    shortLabel: "Seluruh Aset",
    description: "Daftar lengkap seluruh aset berdasarkan kategori, kondisi, dan status.",
    tier: "basic",
    filters: {
      office: true,
      category: true,
      condition: true,
      operationalStatus: true,
    },
  },
  {
    type: "assets_by_office",
    label: "Laporan Aset per Kantor",
    shortLabel: "Per Kantor",
    description: "Distribusi aset berdasarkan kantor asal/lokasi fisik dan kategori.",
    tier: "basic",
    filters: {
      office: true,
      category: true,
    },
  },
  {
    type: "asset_conditions",
    label: "Laporan Kondisi Aset",
    shortLabel: "Kondisi Aset",
    description: "Ringkasan kondisi fisik aset (Good, Damaged, Under Repair).",
    tier: "basic",
    filters: {
      office: true,
      category: true,
      condition: true,
    },
  },
  {
    type: "borrowing_history",
    label: "Laporan Riwayat Peminjaman",
    shortLabel: "Peminjaman",
    description: "Riwayat transaksi peminjaman antar-kantor beserta status persetujuan.",
    tier: "advanced",
    filters: {
      office: true,
      borrowingStatus: true,
      dateRange: true,
    },
  },
  {
    type: "return_history",
    label: "Laporan Pengembalian Aset",
    shortLabel: "Pengembalian",
    description: "Catatan pengembalian aset pinjaman beserta hasil inspeksi kondisi.",
    tier: "advanced",
    filters: {
      office: true,
      returnCondition: true,
      dateRange: true,
    },
  },
  {
    type: "physical_movements",
    label: "Laporan Perpindahan Lokasi Fisik",
    shortLabel: "Perpindahan",
    description: "Pelacakan perpindahan lokasi fisik aset melalui transaksi peminjaman.",
    tier: "advanced",
    filters: {
      office: true,
      dateRange: true,
    },
  },
  {
    type: "lost_or_damaged",
    label: "Laporan Aset Hilang atau Rusak",
    shortLabel: "Hilang / Rusak",
    description: "Daftar aset berstatus hilang atau rusak untuk tindak lanjut audit.",
    tier: "advanced",
    filters: {
      office: true,
      condition: true,
      operationalStatus: true,
      dateRange: true,
    },
  },
  {
    type: "activity_logs",
    label: "Laporan Riwayat Aktivitas",
    shortLabel: "Aktivitas",
    description: "Audit trail perubahan data, kondisi, dan status operasional aset.",
    tier: "basic",
    filters: {
      office: true,
      dateRange: true,
    },
  },
  {
    type: "depreciation",
    label: "Laporan Penyusutan Aset",
    shortLabel: "Penyusutan",
    description: "Estimasi penyusutan metode Straight-Line per kantor dan kategori.",
    tier: "advanced",
    filters: {
      office: true,
      category: true,
      asOfDate: true,
    },
    includesDepreciationDisclaimer: true,
  },
  {
    type: "book_value",
    label: "Laporan Nilai Buku Aset",
    shortLabel: "Nilai Buku",
    description: "Perbandingan nilai perolehan, akumulasi penyusutan, dan nilai buku saat ini.",
    tier: "advanced",
    filters: {
      office: true,
      category: true,
      asOfDate: true,
    },
    includesDepreciationDisclaimer: true,
  },
] as const;

export const REPORTS_PAGE_SIZE = 20;

export type ReportFilters = {
  officeId: string | null;
  categoryId: string | null;
  condition: AssetConditionKey | null;
  operationalStatus: AssetStatusKey | null;
  borrowingStatus: BorrowingStatusKey | null;
  returnCondition: ReturnConditionKey | null;
  dateFrom: string;
  dateTo: string;
  asOfDate: string;
};

export const EMPTY_REPORT_FILTERS: ReportFilters = {
  officeId: null,
  categoryId: null,
  condition: null,
  operationalStatus: null,
  borrowingStatus: null,
  returnCondition: null,
  dateFrom: "",
  dateTo: "",
  asOfDate: "",
};

export function getReportCatalogEntry(type: ReportTypeKey): ReportCatalogEntry {
  return (
    REPORT_CATALOG.find((entry) => entry.type === type) ?? REPORT_CATALOG[0]
  );
}

/** True for the 6 non-basic reports locked on Free Tier per PRD §22C. */
export function isAdvancedReport(type: ReportTypeKey): boolean {
  return getReportCatalogEntry(type).tier === "advanced";
}

/** True when the active plan locks previewing the selected report type. */
export function isReportPreviewLocked(
  type: ReportTypeKey,
  planCode: string | null | undefined,
  fullReports?: boolean | null,
): boolean {
  if (!isAdvancedReport(type)) return false;
  if (fullReports === false) return true;
  if (fullReports === true) return false;
  return planCode?.toLowerCase() === "free";
}

/** True when the active plan locks CSV/PDF export (Paid Tier only). */
export function isReportExportLocked(
  planCode: string | null | undefined,
  exportReports?: boolean | null,
  softLocked = false,
): boolean {
  if (softLocked) return true;
  if (exportReports === false) return true;
  if (exportReports === true) return false;
  return planCode?.toLowerCase() === "free";
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const [yearStr, monthStr, dayStr] = value.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export type ReportDateValidation = {
  valid: boolean;
  errors: {
    dateFrom?: string;
    dateTo?: string;
    asOfDate?: string;
  };
};

/** Validates optional YYYY-MM-DD inputs and ensures `dateFrom <= dateTo`. */
export function validateReportDateFilters(
  filters: Pick<ReportFilters, "dateFrom" | "dateTo" | "asOfDate">,
): ReportDateValidation {
  const errors: ReportDateValidation["errors"] = {};
  const from = filters.dateFrom.trim();
  const to = filters.dateTo.trim();
  const asOf = filters.asOfDate.trim();

  if (from && !isValidIsoDate(from)) {
    errors.dateFrom = "Gunakan format YYYY-MM-DD (contoh: 2026-01-31).";
  }
  if (to && !isValidIsoDate(to)) {
    errors.dateTo = "Gunakan format YYYY-MM-DD (contoh: 2026-12-31).";
  }
  if (from && to && !errors.dateFrom && !errors.dateTo && from > to) {
    errors.dateTo = "Tanggal akhir tidak boleh sebelum tanggal mulai.";
  }
  if (asOf && !isValidIsoDate(asOf)) {
    errors.asOfDate = "Gunakan format YYYY-MM-DD (contoh: 2026-06-30).";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/** Builds query parameters containing only filters supported by `reportType`. */
export function buildReportFilterParams(
  reportType: ReportTypeKey,
  filters: ReportFilters,
): Record<string, QueryValue> {
  const supported = getReportCatalogEntry(reportType).filters;
  const query: Record<string, QueryValue> = {};

  if (supported.office && filters.officeId) {
    query.office_id = filters.officeId;
  }
  if (supported.category && filters.categoryId) {
    query.category_id = filters.categoryId;
  }
  if (supported.condition && filters.condition) {
    query.condition = filters.condition;
  }
  if (supported.operationalStatus && filters.operationalStatus) {
    query.operational_status = filters.operationalStatus;
  }
  if (supported.borrowingStatus && filters.borrowingStatus) {
    query.borrowing_status = filters.borrowingStatus;
  }
  if (supported.returnCondition && filters.returnCondition) {
    query.return_condition = filters.returnCondition;
  }
  if (supported.dateRange) {
    const from = filters.dateFrom.trim();
    const to = filters.dateTo.trim();
    if (from && isValidIsoDate(from)) query.date_from = from;
    if (to && isValidIsoDate(to)) query.date_to = to;
  }
  if (supported.asOfDate) {
    const asOf = filters.asOfDate.trim();
    if (asOf && isValidIsoDate(asOf)) query.as_of_date = asOf;
  }

  return query;
}

/** Count of active filters relevant to the currently selected report type. */
export function countActiveReportFilters(
  reportType: ReportTypeKey,
  filters: ReportFilters,
): number {
  return Object.keys(buildReportFilterParams(reportType, filters)).length;
}

/** Authenticated download URL for `GET /api/v1/reports/{report_type}?format=csv|pdf`. */
export function buildReportExportUrl(
  baseUrl: string,
  apiPrefix: string,
  reportType: ReportTypeKey,
  format: ReportExportFormat,
  filters: ReportFilters,
): string {
  const filterParams = buildReportFilterParams(reportType, filters);
  return buildUrl(
    baseUrl,
    apiPrefix,
    `/reports/${encodeURIComponent(reportType)}`,
    {
      format,
      ...filterParams,
    },
  );
}

/** Deterministic export filename, e.g. `assettrack-all-assets-2026-12-20.pdf`. */
export function reportExportFileName(
  reportType: ReportTypeKey,
  format: ReportExportFormat,
  now: Date = new Date(),
): string {
  const slug = reportType.replace(/_/g, "-");
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(now.getUTCDate()).padStart(2, "0");
  return `assettrack-${slug}-${yyyy}-${mm}-${dd}.${format}`;
}

export function reportExportMimeType(format: ReportExportFormat): {
  mimeType: string;
  uti: string;
} {
  if (format === "pdf") {
    return { mimeType: "application/pdf", uti: "com.adobe.pdf" };
  }
  return {
    mimeType: "text/csv",
    uti: "public.comma-separated-values-text",
  };
}

/** Safe string display for dynamic JSON preview cells. */
export function formatReportCellValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "boolean") return value ? "Ya" : "Tidak";
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "—";
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return "—";
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(trimmed)) {
      return formatDate(trimmed);
    }
    return trimmed;
  }
  return String(value);
}

/** Resolve report disclaimer when backend provides one or report is financial. */
export function reportDisclaimerText(
  reportType: ReportTypeKey,
  apiDisclaimer?: string | null,
): string | null {
  if (apiDisclaimer && apiDisclaimer.trim()) return apiDisclaimer.trim();
  if (getReportCatalogEntry(reportType).includesDepreciationDisclaimer) {
    return DEPRECIATION_DISCLAIMER_FALLBACK;
  }
  return null;
}

/** Friendly Indonesian error copy, highlighting 403 paywall restrictions. */
export function friendlyReportErrorMessage(
  status: number | null | undefined,
  apiMessage?: string | null,
): string {
  if (status === 403) {
    return "Laporan lanjutan dan ekspor CSV/PDF hanya tersedia pada paket Pro dan Enterprise. Upgrade paket langganan untuk membuka akses penuh.";
  }
  if (apiMessage && apiMessage.trim()) return apiMessage.trim();
  return "Laporan tidak dapat diproses saat ini. Silakan coba lagi.";
}
