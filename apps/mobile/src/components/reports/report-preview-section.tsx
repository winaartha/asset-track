import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import type { ReportColumn, ReportSummaryMetric } from "@/lib/api";
import { formatReportCellValue } from "@/lib/report-format";
import {
  fontFamilies,
  radii,
  spacing,
  tabularNums,
  typography,
} from "@/theme/tokens";

type Props = {
  summary: readonly ReportSummaryMetric[];
  columns: readonly ReportColumn[];
  rows: readonly Record<string, unknown>[];
  total: number;
  disclaimer: string | null;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  onLoadMore: () => void;
};

/**
 * Renders report summary KPIs, official depreciation disclaimer (if applicable),
 * and structured row cards with `tabularNums` on right-aligned numeric columns.
 */
export function ReportPreviewSection({
  summary,
  columns,
  rows,
  total,
  disclaimer,
  hasNextPage,
  isFetchingNextPage,
  onLoadMore,
}: Props) {
  const { colors } = useTheme();

  return (
    <View style={styles.container}>
      {summary.length > 0 ? (
        <View style={styles.summaryGrid}>
          {summary.map((metric, index) => (
            <View
              key={`${metric.label}-${index}`}
              style={[
                styles.summaryCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                {metric.label}
              </Text>
              <Text
                style={[
                  styles.summaryValue,
                  tabularNums,
                  { color: colors.textPrimary },
                ]}
              >
                {metric.value}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {disclaimer ? (
        <View
          style={[
            styles.disclaimerBox,
            {
              backgroundColor: colors.surfaceAlt,
              borderColor: colors.border,
            },
          ]}
        >
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            * {disclaimer}
          </Text>
        </View>
      ) : null}

      <View style={styles.listHead}>
        <Text style={[typography.h3, { color: colors.textPrimary }]}>
          Pratinjau Data
        </Text>
        <Text
          style={[typography.caption, tabularNums, { color: colors.textMuted }]}
        >
          Menampilkan {rows.length} dari {total} baris
        </Text>
      </View>

      <View style={styles.rowList}>
        {rows.map((row, rowIndex) => {
          const primaryColumn = columns[0];
          const secondaryColumns = columns.slice(1);
          const primaryValue = primaryColumn
            ? formatReportCellValue(row[primaryColumn.key])
            : `Baris ${rowIndex + 1}`;

          return (
            <View
              key={`row-${rowIndex}`}
              style={[
                styles.rowCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              {primaryColumn ? (
                <View style={styles.rowHeader}>
                  <Text
                    style={[typography.caption, { color: colors.textMuted }]}
                  >
                    {primaryColumn.label}
                  </Text>
                  <Text
                    style={[
                      typography.h3,
                      primaryColumn.align === "right" ? tabularNums : undefined,
                      { color: colors.textPrimary },
                    ]}
                  >
                    {primaryValue}
                  </Text>
                </View>
              ) : null}

              {secondaryColumns.length > 0 ? (
                <View
                  style={[
                    styles.detailGrid,
                    { borderTopColor: colors.border },
                  ]}
                >
                  {secondaryColumns.map((col) => (
                    <View key={col.key} style={styles.detailRow}>
                      <Text
                        style={[
                          typography.caption,
                          styles.detailLabel,
                          { color: colors.textMuted },
                        ]}
                      >
                        {col.label}
                      </Text>
                      <Text
                        style={[
                          typography.bodySm,
                          styles.detailValue,
                          col.align === "right" ? tabularNums : undefined,
                          { color: colors.textPrimary },
                        ]}
                      >
                        {formatReportCellValue(row[col.key])}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          );
        })}
      </View>

      {hasNextPage ? (
        <Button
          label={
            isFetchingNextPage ? "Memuat baris berikutnya…" : "Muat Lebih Banyak"
          }
          variant="outline"
          size="sm"
          loading={isFetchingNextPage}
          disabled={isFetchingNextPage}
          onPress={onLoadMore}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
  },
  summaryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  summaryCard: {
    flexBasis: "47%",
    flexGrow: 1,
    gap: spacing.xs,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
  },
  summaryValue: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: "700",
    fontFamily: fontFamilies.display,
  },
  disclaimerBox: {
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
  },
  listHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  rowList: {
    gap: spacing.sm,
  },
  rowCard: {
    gap: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
  },
  rowHeader: {
    gap: 2,
  },
  detailGrid: {
    gap: spacing.xs,
    borderTopWidth: 1,
    paddingTop: spacing.sm,
  },
  detailRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  detailLabel: {
    flexShrink: 0,
  },
  detailValue: {
    flex: 1,
    textAlign: "right",
  },
});
