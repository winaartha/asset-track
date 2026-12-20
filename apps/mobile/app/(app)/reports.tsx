import { router } from "expo-router";
import { useMemo, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";

import { type FilterChipOption } from "@/components/assets/filter-chip-row";
import { FormMessage } from "@/components/auth/form-message";
import {
  ReportExportCard,
  ReportFilterCard,
  ReportTypePicker,
} from "@/components/reports/report-controls";
import { ReportPreviewSection } from "@/components/reports/report-preview-section";
import {
  EmptyState,
  EntitlementLockBanner,
  ErrorState,
  LoadingState,
} from "@/components/ui";
import { useAssetCategories, useAssetOffices } from "@/hooks/use-assets";
import { useExportReport, useReportPreview } from "@/hooks/use-reports";
import { useSubscriptionState } from "@/hooks/use-subscription";
import { useTheme } from "@/hooks/use-theme";
import type { ReportType } from "@/lib/api";
import { ApiError } from "@/lib/api-error";
import { getErrorMessage } from "@/lib/error-message";
import {
  canManageCompany,
  canManageSubscription,
  canViewReports,
} from "@/lib/menu-access";
import {
  countActiveReportFilters,
  EMPTY_REPORT_FILTERS,
  friendlyReportErrorMessage,
  getReportCatalogEntry,
  isReportExportLocked,
  isReportPreviewLocked,
  reportDisclaimerText,
  validateReportDateFilters,
  type ReportExportFormat,
  type ReportFilters,
} from "@/lib/report-format";
import { useSession } from "@/store/auth";
import { toast } from "@/store/toast";
import { spacing } from "@/theme/tokens";


/** Reports. Export uses `expo-file-system` + `expo-sharing` on native and a Blob download on web. */
export default function ReportsScreen() {
  const session = useSession();
  const { colors } = useTheme();

  const [reportType, setReportType] = useState<ReportType>("all_assets");
  const [filters, setFilters] = useState<ReportFilters>(EMPTY_REPORT_FILTERS);
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [activeExportFormat, setActiveExportFormat] =
    useState<ReportExportFormat | null>(null);
  const [exportForbidden, setExportForbidden] = useState(false);

  const role = session?.role ?? "inventory_manager";
  const allowed = canViewReports(role);
  const isCompanyRole = canManageCompany(role);
  const isOwner = canManageSubscription(role);

  const subscriptionQuery = useSubscriptionState(
    session?.companyId ?? null,
    allowed && isOwner,
  );
  const officesQuery = useAssetOffices(
    session?.companyId ?? null,
    allowed && isCompanyRole,
  );
  const categoriesQuery = useAssetCategories(
    allowed ? (session?.companyId ?? null) : null,
  );

  const planCode = subscriptionQuery.data?.plan?.code ?? null;
  const fullReports = subscriptionQuery.data?.plan?.full_reports ?? null;
  const exportReports = subscriptionQuery.data?.plan?.export_reports ?? null;
  const softLocked = subscriptionQuery.data?.soft_locked ?? false;

  const selectedEntry = getReportCatalogEntry(reportType);
  const dateValidation = useMemo(
    () => validateReportDateFilters(filters),
    [filters],
  );
  const previewLockedByPlan = isReportPreviewLocked(
    reportType,
    planCode,
    fullReports,
  );
  const exportLockedByPlan = isReportExportLocked(
    planCode,
    exportReports,
    softLocked,
  );

  const previewQuery = useReportPreview(
    session?.companyId ?? null,
    reportType,
    filters,
    allowed && !previewLockedByPlan && dateValidation.valid,
  );

  const exportMutation = useExportReport();

  const officeOptions = useMemo<FilterChipOption<string>[]>(() => {
    return [
      { value: "", label: "Semua Kantor" },
      ...(officesQuery.data ?? []).map((office) => ({
        value: office.id,
        label: office.name,
      })),
    ];
  }, [officesQuery.data]);

  const categoryOptions = useMemo<FilterChipOption<string>[]>(() => {
    return [
      { value: "", label: "Semua Kategori" },
      ...(categoriesQuery.data ?? []).map((cat) => ({
        value: cat.id,
        label: cat.name,
      })),
    ];
  }, [categoriesQuery.data]);

  if (!session) return null;

  if (!allowed) {
    return (
      <View
        style={[styles.blockedScreen, { backgroundColor: colors.background }]}
      >
        <EntitlementLockBanner
          tone="permission"
          title="Akses Laporan Terkunci"
          message="Hanya Company Owner, Company Admin, dan Office Admin yang dapat mengakses modul Laporan."
        />
      </View>
    );
  }

  const activeFilterCount = countActiveReportFilters(reportType, filters);
  const firstPage = previewQuery.data?.pages[0];
  const allRows = previewQuery.data?.pages.flatMap((page) => page.rows) ?? [];
  const totalRows = firstPage?.total ?? 0;
  const columns = firstPage?.columns ?? [];
  const summary = firstPage?.summary ?? [];
  const disclaimer = reportDisclaimerText(reportType, firstPage?.disclaimer);

  const previewForbidden =
    previewQuery.isError &&
    previewQuery.error instanceof ApiError &&
    previewQuery.error.status === 403;

  const handleSelectReport = (nextType: ReportType) => {
    setReportType(nextType);
    setExportForbidden(false);
  };

  const handleResetFilters = () => {
    setFilters(EMPTY_REPORT_FILTERS);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        previewLockedByPlan || !dateValidation.valid
          ? Promise.resolve()
          : previewQuery.refetch(),
        isOwner ? subscriptionQuery.refetch() : Promise.resolve(),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  const handleExport = async (format: ReportExportFormat) => {
    if (!dateValidation.valid) return;

    setActiveExportFormat(format);
    setExportForbidden(false);

    try {
      const result = await exportMutation.mutateAsync({
        reportType,
        format,
        filters,
        reportLabel: selectedEntry.label,
      });
      toast.success(
        result.shared
          ? `Laporan ${format.toUpperCase()} siap dibagikan (${result.fileName}).`
          : `Laporan ${format.toUpperCase()} berhasil diunduh (${result.fileName}).`,
      );
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 403) {
        setExportForbidden(true);
      }
    } finally {
      setActiveExportFormat(null);
    }
  };

  const upgradeAction = isOwner
    ? {
        actionLabel: "Lihat Paket Langganan",
        onAction: () => router.push("/(app)/subscription"),
      }
    : {};

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void handleRefresh()}
          tintColor={colors.primary}
        />
      }
    >
      <ReportTypePicker
        reportType={reportType}
        planCode={planCode}
        fullReports={fullReports}
        onSelect={handleSelectReport}
      />

      <ReportExportCard
        entry={selectedEntry}
        activeExportFormat={activeExportFormat}
        locked={exportLockedByPlan || previewLockedByPlan}
        onExport={(format) => void handleExport(format)}
      />

      {exportLockedByPlan || exportForbidden ? (
        <EntitlementLockBanner
          title={
            softLocked
              ? "Ekspor Dibatasi (Soft Lock)"
              : "Ekspor CSV & PDF Khusus Paket Berbayar"
          }
          message={
            softLocked
              ? "Pemakaian melebihi kuota paket. Kurangi pemakaian atau upgrade paket untuk mengekspor laporan lagi."
              : friendlyReportErrorMessage(403)
          }
          {...upgradeAction}
        />
      ) : null}

      <ReportFilterCard
        entry={selectedEntry}
        filters={filters}
        setFilters={setFilters}
        expanded={filtersExpanded}
        onToggle={() => setFiltersExpanded((prev) => !prev)}
        activeFilterCount={activeFilterCount}
        onReset={handleResetFilters}
        showOfficeFilter={isCompanyRole}
        officeOptions={officeOptions}
        categoryOptions={categoryOptions}
        dateErrors={dateValidation.errors}
      />

      {previewLockedByPlan || previewForbidden ? (
        <EntitlementLockBanner
          title={`${selectedEntry.label} Terkunci`}
          message={friendlyReportErrorMessage(403)}
          {...upgradeAction}
        />
      ) : !dateValidation.valid ? (
        <FormMessage message="Perbaiki format filter tanggal (YYYY-MM-DD) untuk memuat pratinjau laporan." />
      ) : previewQuery.isLoading ? (
        <LoadingState rows={4} label={`Memuat ${selectedEntry.label}`} />
      ) : previewQuery.isError ? (
        <ErrorState
          title="Pratinjau laporan gagal dimuat"
          message={getErrorMessage(
            previewQuery.error,
            "Tidak dapat memuat data laporan saat ini.",
          )}
          onRetry={() => void previewQuery.refetch()}
          retrying={previewQuery.isFetching}
        />
      ) : allRows.length === 0 ? (
        <EmptyState
          title="Tidak Ada Data yang Cocok"
          description="Belum ada baris laporan untuk kombinasi filter saat ini. Coba ubah atau reset filter."
          actionLabel={activeFilterCount > 0 ? "Reset Filter" : undefined}
          onAction={activeFilterCount > 0 ? handleResetFilters : undefined}
        />
      ) : (
        <ReportPreviewSection
          summary={summary}
          columns={columns}
          rows={allRows}
          total={totalRows}
          disclaimer={disclaimer}
          hasNextPage={Boolean(previewQuery.hasNextPage)}
          isFetchingNextPage={previewQuery.isFetchingNextPage}
          onLoadMore={() => void previewQuery.fetchNextPage()}
        />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  blockedScreen: {
    flex: 1,
    padding: spacing.lg,
  },
  content: {
    gap: spacing.lg,
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
});
