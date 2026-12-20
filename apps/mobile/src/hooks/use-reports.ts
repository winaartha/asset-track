import { useInfiniteQuery, useMutation } from "@tanstack/react-query";

import type { ReportQuery, ReportType } from "@/lib/api";
import {
  buildReportFilterParams,
  REPORTS_PAGE_SIZE,
  type ReportFilters,
} from "@/lib/report-format";
import {
  exportReportFile,
  getReportPreview,
  type ExportReportParams,
} from "@/lib/report-service";

/** Prefix shared by every report preview query. */
export const reportsRootKey = ["reports"] as const;

/** Tenant-, report-type-, and filter-scoped cache key. */
export function reportPreviewKey(
  companyId: string | null,
  reportType: ReportType,
  filters: ReportFilters,
) {
  return [
    ...reportsRootKey,
    companyId ?? "none",
    reportType,
    filters.officeId ?? "",
    filters.categoryId ?? "",
    filters.condition ?? "",
    filters.operationalStatus ?? "",
    filters.borrowingStatus ?? "",
    filters.returnCondition ?? "",
    filters.dateFrom.trim(),
    filters.dateTo.trim(),
    filters.asOfDate.trim(),
  ] as const;
}

/** Paginated JSON preview for any of the 10 report types. */
export function useReportPreview(
  companyId: string | null,
  reportType: ReportType,
  filters: ReportFilters,
  enabled = true,
) {
  return useInfiniteQuery({
    queryKey: reportPreviewKey(companyId, reportType, filters),
    queryFn: ({ pageParam }) => {
      const filterParams = buildReportFilterParams(reportType, filters);
      const query: Omit<ReportQuery, "format"> = {
        ...(filterParams as Omit<ReportQuery, "format">),
        limit: REPORTS_PAGE_SIZE,
        offset: pageParam,
      };
      return getReportPreview(reportType, query);
    },
    initialPageParam: 0,
    getNextPageParam: (lastPage) => {
      const nextOffset = lastPage.offset + lastPage.rows.length;
      if (lastPage.rows.length === 0) return undefined;
      return nextOffset < lastPage.total ? nextOffset : undefined;
    },
    enabled: enabled && Boolean(companyId),
  });
}

/** Trigger an authenticated CSV or PDF report export & share/download. */
export function useExportReport() {
  return useMutation({
    mutationFn: (params: ExportReportParams) => exportReportFile(params),
    // The reports screen composes copy from the export result/filename.
    meta: { toast: { success: false, error: "Laporan gagal diekspor." } },
  });
}
