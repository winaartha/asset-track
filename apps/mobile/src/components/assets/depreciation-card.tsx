import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { FormMessage } from "@/components/auth/form-message";
import { useTheme } from "@/hooks/use-theme";
import type { AssetDepreciationResponse } from "@/lib/api";
import { depreciationSummary } from "@/lib/asset-detail";
import {
  radii,
  spacing,
  tabularNums,
  typography,
} from "@/theme/tokens";

type Props = {
  /**
   * Embedded depreciation snapshot from `AssetDetailResponse.depreciation`
   * (module 06, task 3.3; shared with module 07 Dev 3).
   */
  depreciation: AssetDepreciationResponse;
  style?: StyleProp<ViewStyle>;
};

/**
 * Reusable DepreciationCard: straight-line snapshot embedded on Asset Detail.
 * Pure formatting lives in `depreciationSummary()` so the card stays declarative
 * and the slot is ready for module 07's depreciation screens.
 */
export function DepreciationCard({ depreciation, style }: Props) {
  const { colors } = useTheme();
  const summary = depreciationSummary(depreciation);

  return (
    <View
      accessible
      accessibilityLabel={`Penyusutan aset. Metode ${summary.methodLabel}. Nilai buku saat ini ${summary.bookValue}.`}
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
        style,
      ]}
    >
      <View style={styles.header}>
        <Text style={[typography.h3, { color: colors.textPrimary }]}>
          Penyusutan
        </Text>
        <View
          style={[
            styles.methodPill,
            {
              backgroundColor: colors.primarySoft,
              borderColor: colors.primaryBorder,
            },
          ]}
        >
          <Text style={[typography.caption, { color: colors.primary }]}>
            {summary.methodLabel}
          </Text>
        </View>
      </View>

      {!summary.isDepreciable ? (
        <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
          Aset ini tidak disusutkan. Nilai buku mengikuti harga perolehan bila
          tersedia.
        </Text>
      ) : null}

      <View style={styles.rows}>
        {summary.rows.map((row) => (
          <View key={row.label} style={styles.row}>
            <Text
              style={[typography.bodySm, { color: colors.textSecondary }]}
            >
              {row.label}
            </Text>
            <Text
              style={[
                typography.bodySm,
                row.tabular && tabularNums,
                styles.rowValue,
                { color: colors.textPrimary },
              ]}
            >
              {row.value}
            </Text>
          </View>
        ))}
      </View>

      <View
        style={[
          styles.bookValueBox,
          {
            backgroundColor: colors.surfaceAlt,
            borderColor: colors.border,
          },
        ]}
      >
        <View style={styles.bookValueCopy}>
          <Text style={[typography.caption, { color: colors.textMuted }]}>
            Nilai Buku Saat Ini
          </Text>
          {summary.asOfLabel ? (
            <Text style={[typography.caption, { color: colors.textMuted }]}>
              {summary.asOfLabel}
            </Text>
          ) : null}
        </View>
        <Text
          style={[
            typography.h2,
            tabularNums,
            { color: colors.primary },
          ]}
        >
          {summary.bookValue}
        </Text>
      </View>

      {summary.stopNote ? (
        <FormMessage tone="info" message={summary.stopNote} />
      ) : null}

      {summary.disclaimer ? (
        <Text style={[typography.caption, { color: colors.textMuted }]}>
          {summary.disclaimer}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  methodPill: {
    borderRadius: radii.full,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  rows: {
    gap: spacing.sm,
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  rowValue: {
    flexShrink: 0,
    textAlign: "right",
  },
  bookValueBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.sm,
    borderWidth: 1,
  },
  bookValueCopy: {
    flex: 1,
    gap: 2,
  },
});
