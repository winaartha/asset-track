import { Ionicons } from "@expo/vector-icons";
import type { Dispatch, SetStateAction } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import {
  FilterChipRow,
  type FilterChipOption,
} from "@/components/assets/filter-chip-row";
import { Badge } from "@/components/subscription/badge";
import { Button, TextField } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import type { ReportType } from "@/lib/api";
import {
  ASSET_CONDITION_KEYS,
  ASSET_STATUS_KEYS,
  conditionBadge,
  operationalStatusBadge,
  type AssetConditionKey,
  type AssetStatusKey,
} from "@/lib/asset-format";
import {
  isReportPreviewLocked,
  REPORT_CATALOG,
  type getReportCatalogEntry,
  type ReportExportFormat,
  type ReportFilters,
  type ReturnConditionKey,
  type validateReportDateFilters,
} from "@/lib/report-format";
import {
  borrowingStatusBadge,
  fontFamilies,
  fontSizes,
  minTouchTarget,
  radii,
  spacing,
  type BorrowingStatusKey,
  typography,
  compactControlHeight,
  compactHitSlop,
} from "@/theme/tokens";

type ReportCatalogEntry = ReturnType<typeof getReportCatalogEntry>;
type DateFilterErrors = ReturnType<typeof validateReportDateFilters>["errors"];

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

const CONDITION_OPTIONS: readonly FilterChipOption<string>[] = [
  { value: "", label: "Semua" },
  ...ASSET_CONDITION_KEYS.map((key) => ({
    value: key,
    label: conditionBadge(key).label,
  })),
];

const STATUS_OPTIONS: readonly FilterChipOption<string>[] = [
  { value: "", label: "Semua" },
  ...ASSET_STATUS_KEYS.map((key) => ({
    value: key,
    label: operationalStatusBadge(key).label,
  })),
];

export function ReportTypePicker({
  reportType,
  planCode,
  fullReports,
  onSelect,
}: {
  reportType: ReportType;
  planCode: string | null;
  fullReports: boolean | null;
  onSelect: (type: ReportType) => void;
}) {
  const { colors } = useTheme();
  return (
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
          const locked = isReportPreviewLocked(item.type, planCode, fullReports);
          return (
            <Pressable
              key={item.type}
              hitSlop={compactHitSlop}
              onPress={() => onSelect(item.type)}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              accessibilityLabel={`${item.label}${locked ? ", khusus paket berbayar" : ""}`}
              style={({ pressed }) => [
                styles.reportChip,
                {
                  backgroundColor: selected ? colors.primarySoft : colors.surface,
                  borderColor: selected ? colors.primary : colors.borderStrong,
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
                {locked ? (
                  <>
                    <Ionicons name="lock-closed" size={12} color={colors.warning} />{" "}
                  </>
                ) : null}
                {item.shortLabel}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

export function ReportExportCard({
  entry,
  activeExportFormat,
  locked,
  onExport,
}: {
  entry: ReportCatalogEntry;
  activeExportFormat: ReportExportFormat | null;
  locked: boolean;
  onExport: (format: ReportExportFormat) => void;
}) {
  const { colors } = useTheme();
  const advanced = entry.tier === "advanced";
  const disabled = activeExportFormat !== null || locked;

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={styles.cardHeader}>
        <View style={styles.flexTitle}>
          <Text style={[typography.h2, { color: colors.textPrimary }]}>
            {entry.label}
          </Text>
          <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
            {entry.description}
          </Text>
        </View>
        <Badge
          label={advanced ? "Paid Tier" : "Dasar"}
          color={advanced ? colors.primary : colors.success}
          bg={advanced ? colors.primarySoft : colors.successBg}
          border={advanced ? colors.primaryBorder : colors.successBorder}
        />
      </View>

      <View style={styles.exportRow}>
        <Button
          label="Export CSV"
          variant="outline"
          size="sm"
          loading={activeExportFormat === "csv"}
          disabled={disabled}
          onPress={() => onExport("csv")}
          style={styles.flexButton}
        />
        <Button
          label="Export PDF"
          variant="primary"
          size="sm"
          loading={activeExportFormat === "pdf"}
          disabled={disabled}
          onPress={() => onExport("pdf")}
          style={styles.flexButton}
        />
      </View>
    </View>
  );
}

type FilterCardProps = {
  entry: ReportCatalogEntry;
  filters: ReportFilters;
  setFilters: Dispatch<SetStateAction<ReportFilters>>;
  expanded: boolean;
  onToggle: () => void;
  activeFilterCount: number;
  onReset: () => void;
  showOfficeFilter: boolean;
  officeOptions: readonly FilterChipOption<string>[];
  categoryOptions: readonly FilterChipOption<string>[];
  dateErrors: DateFilterErrors;
};

/** Shows only the filters the selected report supports. */
export function ReportFilterCard({
  entry,
  filters,
  setFilters,
  expanded,
  onToggle,
  activeFilterCount,
  onReset,
  showOfficeFilter,
  officeOptions,
  categoryOptions,
  dateErrors,
}: FilterCardProps) {
  const { colors } = useTheme();

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={styles.cardHeader}>
        <Pressable
          onPress={onToggle}
          accessibilityRole="button"
          style={styles.filterToggle}
        >
          <Text style={[typography.h3, { color: colors.textPrimary }]}>
            Filter Parameter
            {activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
          </Text>
          <Text style={[typography.bodySm, { color: colors.primary }]}>
            {expanded ? "Sembunyikan" : "Atur Filter"}
          </Text>
        </Pressable>
        {activeFilterCount > 0 ? (
          <Pressable
            onPress={onReset}
            accessibilityRole="button"
            style={styles.resetButton}
          >
            <Text style={[typography.caption, { color: colors.danger }]}>
              Reset
            </Text>
          </Pressable>
        ) : null}
      </View>

      {expanded ? (
        <View style={styles.filterBody}>
          {entry.filters.office && showOfficeFilter ? (
            <FilterChipRow
              label="Kantor"
              options={officeOptions}
              value={filters.officeId ?? ""}
              onChange={(val) =>
                setFilters((prev) => ({ ...prev, officeId: val || null }))
              }
            />
          ) : null}

          {entry.filters.category ? (
            <FilterChipRow
              label="Kategori"
              options={categoryOptions}
              value={filters.categoryId ?? ""}
              onChange={(val) =>
                setFilters((prev) => ({ ...prev, categoryId: val || null }))
              }
            />
          ) : null}

          {entry.filters.condition ? (
            <FilterChipRow
              label="Kondisi"
              options={CONDITION_OPTIONS}
              value={filters.condition ?? ""}
              onChange={(val) =>
                setFilters((prev) => ({
                  ...prev,
                  condition: (val || null) as AssetConditionKey | null,
                }))
              }
            />
          ) : null}

          {entry.filters.operationalStatus ? (
            <FilterChipRow
              label="Status"
              options={STATUS_OPTIONS}
              value={filters.operationalStatus ?? ""}
              onChange={(val) =>
                setFilters((prev) => ({
                  ...prev,
                  operationalStatus: (val || null) as AssetStatusKey | null,
                }))
              }
            />
          ) : null}

          {entry.filters.borrowingStatus ? (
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

          {entry.filters.returnCondition ? (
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

          {entry.filters.dateRange ? (
            <View style={styles.dateRow}>
              <View style={styles.dateCol}>
                <TextField
                  label="Dari Tanggal"
                  placeholder="YYYY-MM-DD"
                  value={filters.dateFrom}
                  onChangeText={(text) =>
                    setFilters((prev) => ({ ...prev, dateFrom: text }))
                  }
                  error={dateErrors.dateFrom}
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
                  error={dateErrors.dateTo}
                  autoCapitalize="none"
                />
              </View>
            </View>
          ) : null}

          {entry.filters.asOfDate ? (
            <TextField
              label="Tanggal Evaluasi (as_of_date)"
              placeholder="YYYY-MM-DD (kosongkan untuk hari ini)"
              value={filters.asOfDate}
              onChangeText={(text) =>
                setFilters((prev) => ({ ...prev, asOfDate: text }))
              }
              error={dateErrors.asOfDate}
              autoCapitalize="none"
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: spacing.sm,
  },
  reportPickerRow: {
    gap: spacing.sm,
    paddingRight: spacing.xs,
  },
  reportChip: {
    minHeight: compactControlHeight,
    justifyContent: "center",
    borderRadius: radii.full,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  reportChipLabel: {
    fontSize: fontSizes.bodySm,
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
