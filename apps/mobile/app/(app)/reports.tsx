import { router } from "expo-router";
import { useMemo, useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import {
  FilterChipRow,
  type FilterChipOption,
} from "@/components/assets/filter-chip-row";
import { FormMessage } from "@/components/auth/form-message";
import { ReportPreviewSection } from "@/components/reports/report-preview-section";
import { Badge } from "@/components/subscription/badge";
import {
  Button,
  EmptyState,
  EntitlementLockBanner,
  ErrorState,
  LoadingState,
  TextField,
} from "@/components/ui";
import { useAssetCategories, useAssetOffices } from "@/hooks/use-assets";
import { useExportReport, useReportPreview } from "@/hooks/use-reports";
import { useSubscriptionState } from "@/hooks/use-subscription";
import { useTheme } from "@/hooks/use-theme";
import type { ReportType } from "@/lib/api";
import { ApiError } from "@/lib/api-error";
import {
  ASSET_CONDITION_KEYS,
  ASSET_STATUS_KEYS,
  conditionBadge,
  operationalStatusBadge,
  type AssetConditionKey,
  type AssetStatusKey,
} from "@/lib/asset-format";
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
  REPORT_CATALOG,
  reportDisclaimerText,
  validateReportDateFilters,
  type ReportExportFormat,
  type ReportFilters,
  type ReturnConditionKey,
} from "@/lib/report-format";
import { useSession } from "@/store/auth";
import {
  borrowingStatusBadge,
  fontFamilies,
  minTouchTarget,
  radii,
  spacing,
  typography,
  type BorrowingStatusKey,
} from "@/theme/tokens";

const BORROWING_STATUS_OPTIONS: readonly FilterChipOption<string>[] = [
  { value: "", label: "Semua" },
  ...(Object.keys(borrowingStatusBadge) as BorrowingStatusKey[]).map((key) => ({
    value: key,
    label: borrowingStatusBadge[key].label,
  })),
];

const RETURN_CONDITION_OPTIONS: readonly FilterChipOption<string>[] = [
  { value: "", label: "Semua" },
  { value: "good", label: "Good" },
  { value: "damaged", label: "Damaged" },
  { value: "lost", label: "Lost" },
];

/**
 * Reports screen (module 09, task 2.2 — PRD §22C).
 *
 * Supports all 10 report types, dynamic filter controls, paginated JSON preview
 * with `tabularNums` + depreciation disclaimer, authenticated CSV/PDF export
 * via `expo-file-system` + `expo-sharing` (and web Blob download), and Free
 * Tier paywall banners.
 */
export default function ReportsScreen() {
  const session = useSession();
  const { colors } = useTheme();

  const [reportType, setReportType] = useState<ReportType>("all_assets");
  const [filters, setFilters] = useState<ReportFilters>(EMPTY_REPORT_FILTERS);
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [activeExportFormat, setActiveExportFormat] =
    useState<ReportExportFormat | null>(null);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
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

  const conditionOptions = useMemo<FilterChipOption<string>[]>(() => {
    return [
      { value: "", label: "Semua" },
      ...ASSET_CONDITION_KEYS.map((key) => ({
        value: key,
        label: conditionBadge(key).label,
      })),
    ];
  }, []);

  const statusOptions = useMemo<FilterChipOption<string>[]>(() => {
    return [
      { value: "", label: "Semua" },
      ...ASSET_STATUS_KEYS.map((key) => ({
        value: key,
        label: operationalStatusBadge(key).label,
      })),
    ];
  }, []);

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
    setExportSuccess(null);
    setExportError(null);
    setExportForbidden(false);
  };

  const handleResetFilters = () => {
    setFilters(EMPTY_REPORT_FILTERS);
    setExportSuccess(null);
    setExportError(null);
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
    if (!dateValidation.valid) {
      setExportError("Perbaiki format tanggal filter terlebih dahulu.");
      return;
    }

    setActiveExportFormat(format);
    setExportSuccess(null);
    setExportError(null);
    setExportForbidden(false);

    try {
      const result = await exportMutation.mutateAsync({
        reportType,
        format,
        filters,
        reportLabel: selectedEntry.label,
      });
      setExportSuccess(
        result.shared
          ? `Laporan ${format.toUpperCase()} siap dibagikan (${result.fileName}).`
          : `Laporan ${format.toUpperCase()} berhasil diunduh (${result.fileName}).`,
      );
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 403) {
        setExportForbidden(true);
        setExportError(null);
      } else {
        setExportError(
          getErrorMessage(
            cause,
            `Ekspor ${format.toUpperCase()} gagal diproses.`,
          ),
        );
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
      {/* 10-report selector */}
      <View style={styles.section}>
        <Text style={[typography.h3, { color: colors.textPrimary }]}>
          Pilih Jenis Laporan (10)
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.reportPickerRow}
        >
          {REPORT_CATALOG.map((item) => {
            const selected = item.type === reportType;
            const locked = isReportPreviewLocked(
              item.type,
              planCode,
              fullReports,
            );
            return (
              <Pressable
                key={item.type}
                onPress={() => handleSelectReport(item.type)}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                accessibilityLabel={`${item.label}${locked ? ", khusus paket berbayar" : ""}`}
                style={({ pressed }) => [
                  styles.reportChip,
                  {
                    backgroundColor: selected
                      ? colors.primarySoft
                      : colors.surface,
                    borderColor: selected
                      ? colors.primary
                      : colors.borderStrong,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.reportChipLabel,
                    { color: selected ? colors.primary : colors.textPrimary },
                  ]}
                >
                  {locked ? `⭐ ${item.shortLabel}` : item.shortLabel}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Active report description + Export CSV/PDF actions */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.cardHeader}>
          <View style={styles.flexTitle}>
            <Text style={[typography.h2, { color: colors.textPrimary }]}>
              {selectedEntry.label}
            </Text>
            <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
              {selectedEntry.description}
            </Text>
          </View>
          <Badge
            label={selectedEntry.tier === "advanced" ? "Paid Tier" : "Dasar"}
            color={
              selectedEntry.tier === "advanced"
                ? colors.primary
                : colors.success
            }
            bg={
              selectedEntry.tier === "advanced"
                ? colors.primarySoft
                : colors.successBg
            }
            border={
              selectedEntry.tier === "advanced"
                ? colors.primaryBorder
                : colors.successBorder
            }
          />
        </View>

        <View style={styles.exportRow}>
          <Button
            label="Export CSV"
            variant="outline"
            size="sm"
            loading={activeExportFormat === "csv"}
            disabled={
              activeExportFormat !== null ||
              exportLockedByPlan ||
              previewLockedByPlan
            }
            onPress={() => void handleExport("csv")}
            style={styles.flexButton}
          />
          <Button
            label="Export PDF"
            variant="primary"
            size="sm"
            loading={activeExportFormat === "pdf"}
            disabled={
              activeExportFormat !== null ||
              exportLockedByPlan ||
              previewLockedByPlan
            }
            onPress={() => void handleExport("pdf")}
            style={styles.flexButton}
          />
        </View>

        {exportSuccess ? (
          <FormMessage tone="success" message={exportSuccess} />
        ) : null}
        {exportError ? <FormMessage message={exportError} /> : null}
      </View>

      {/* Paywall banner for Free Tier export or 403 export */}
      {exportLockedByPlan || exportForbidden ? (
        <EntitlementLockBanner
          title={
            softLocked
              ? "Ekspor Dibatasi (Soft Lock)"
              : "Ekspor CSV & PDF Khusus Paket Berbayar"
          }
          message={
            softLocked
              ? "Soft Lock aktif karena pemakaian melebihi kuota paket. Sesuaikan pemakaian atau upgrade paket untuk kembali mengekspor laporan."
              : friendlyReportErrorMessage(403)
          }
          {...upgradeAction}
        />
      ) : null}

      {/* Filter card */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.cardHeader}>
          <Pressable
            onPress={() => setFiltersExpanded((prev) => !prev)}
            accessibilityRole="button"
            style={styles.filterToggle}
          >
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              Filter Parameter
              {activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
            </Text>
            <Text style={[typography.bodySm, { color: colors.primary }]}>
              {filtersExpanded ? "Sembunyikan" : "Atur Filter"}
            </Text>
          </Pressable>
          {activeFilterCount > 0 ? (
            <Pressable
              onPress={handleResetFilters}
              accessibilityRole="button"
              style={styles.resetButton}
            >
              <Text style={[typography.caption, { color: colors.danger }]}>
                Reset
              </Text>
            </Pressable>
          ) : null}
        </View>

        {filtersExpanded ? (
          <View style={styles.filterBody}>
            {selectedEntry.filters.office && isCompanyRole ? (
              <FilterChipRow
                label="Kantor"
                options={officeOptions}
                value={filters.officeId ?? ""}
                onChange={(val) =>
                  setFilters((prev) => ({
                    ...prev,
                    officeId: val || null,
                  }))
                }
              />
            ) : null}

            {selectedEntry.filters.category ? (
              <FilterChipRow
                label="Kategori"
                options={categoryOptions}
                value={filters.categoryId ?? ""}
                onChange={(val) =>
                  setFilters((prev) => ({
                    ...prev,
                    categoryId: val || null,
                  }))
                }
              />
            ) : null}

            {selectedEntry.filters.condition ? (
              <FilterChipRow
                label="Kondisi"
                options={conditionOptions}
                value={filters.condition ?? ""}
                onChange={(val) =>
                  setFilters((prev) => ({
                    ...prev,
                    condition: (val || null) as AssetConditionKey | null,
                  }))
                }
              />
            ) : null}

            {selectedEntry.filters.operationalStatus ? (
              <FilterChipRow
                label="Status"
                options={statusOptions}
                value={filters.operationalStatus ?? ""}
                onChange={(val) =>
                  setFilters((prev) => ({
                    ...prev,
                    operationalStatus: (val || null) as AssetStatusKey | null,
                  }))
                }
              />
            ) : null}

            {selectedEntry.filters.borrowingStatus ? (
              <FilterChipRow
                label="Pinjam"
                options={BORROWING_STATUS_OPTIONS}
                value={filters.borrowingStatus ?? ""}
                onChange={(val) =>
                  setFilters((prev) => ({
                    ...prev,
                    borrowingStatus: (val || null) as BorrowingStatusKey | null,
                  }))
                }
              />
            ) : null}

            {selectedEntry.filters.returnCondition ? (
              <FilterChipRow
                label="Kembali"
                options={RETURN_CONDITION_OPTIONS}
                value={filters.returnCondition ?? ""}
                onChange={(val) =>
                  setFilters((prev) => ({
                    ...prev,
                    returnCondition: (val || null) as ReturnConditionKey | null,
                  }))
                }
              />
            ) : null}

            {selectedEntry.filters.dateRange ? (
              <View style={styles.dateRow}>
                <View style={styles.dateCol}>
                  <TextField
                    label="Dari Tanggal"
                    placeholder="YYYY-MM-DD"
                    value={filters.dateFrom}
                    onChangeText={(text) =>
                      setFilters((prev) => ({ ...prev, dateFrom: text }))
                    }
                    error={dateValidation.errors.dateFrom}
                    autoCapitalize="none"
                  />
                </View>
                <View style={styles.dateCol}>
                  <TextField
                    label="Sampai Tanggal"
                    placeholder="YYYY-MM-DD"
                    value={filters.dateTo}
                    onChangeText={(text) =>
                      setFilters((prev) => ({ ...prev, dateTo: text }))
                    }
                    error={dateValidation.errors.dateTo}
                    autoCapitalize="none"
                  />
                </View>
              </View>
            ) : null}

            {selectedEntry.filters.asOfDate ? (
              <TextField
                label="Tanggal Evaluasi (as_of_date)"
                placeholder="YYYY-MM-DD (kosongkan untuk hari ini)"
                value={filters.asOfDate}
                onChangeText={(text) =>
                  setFilters((prev) => ({ ...prev, asOfDate: text }))
                }
                error={dateValidation.errors.asOfDate}
                autoCapitalize="none"
              />
            ) : null}
          </View>
        ) : null}
      </View>

      {/* Report preview body */}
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
  section: {
    gap: spacing.sm,
  },
  reportPickerRow: {
    gap: spacing.sm,
    paddingRight: spacing.xs,
  },
  reportChip: {
    minHeight: minTouchTarget,
    justifyContent: "center",
    borderRadius: radii.full,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  reportChipLabel: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
    fontFamily: fontFamilies.bodySemi,
  },
  card: {
    gap: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.lg,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  flexTitle: {
    flex: 1,
    gap: spacing.xs,
  },
  exportRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  flexButton: {
    flex: 1,
  },
  filterToggle: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: minTouchTarget,
  },
  resetButton: {
    minHeight: minTouchTarget,
    justifyContent: "center",
    paddingHorizontal: spacing.sm,
  },
  filterBody: {
    gap: spacing.md,
  },
  dateRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  dateCol: {
    flex: 1,
  },
});
