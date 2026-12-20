import { StyleSheet, Text, View } from "react-native";

import { useTheme } from "@/hooks/use-theme";
import type { AssetDepreciationResponse } from "@/lib/api";
import { depreciationCardModel } from "@/lib/depreciation-format";
import {
  fontFamilies,
  radii,
  spacing,
  tabularNums,
  typography,
} from "@/theme/tokens";

type Props = {
  /**
   * `depreciation` block of `GET /api/v1/assets/{id}`; the API owns every number.
   */
  depreciation: AssetDepreciationResponse;
  /**
   * Optional `operational_status`, so a frozen card can name `Retired` / `Lost`.
   */
  operationalStatus?: string | null;
};

type MetricRowProps = {
  label: string;
  value: string;
};

function MetricRow({ label, value }: MetricRowProps) {
  const { colors } = useTheme();

  return (
    <View style={styles.metricRow}>
      <Text
        style={[
          typography.bodySm,
          styles.metricLabel,
          { color: colors.textSecondary },
        ]}
      >
        {label}
      </Text>
      <Text
        numberOfLines={1}
        style={[styles.metricValue, tabularNums, { color: colors.textPrimary }]}
      >
        {value}
      </Text>
    </View>
  );
}

/**
 * Depreciation Card for Asset Detail (module 07, task 2.1; style guide
 * Bagian 06): `Straight-Line` label in JetBrains Mono, tabular Rupiah figures,
 * the frozen / non-depreciable state, and the official non-accounting
 * disclaimer below a dashed divider.
 *
 * Usage on the Asset Detail screen (module 06, task 3.3):
 * `<DepreciationCard depreciation={asset.depreciation} operationalStatus={asset.operational_status} />`
 */
export function DepreciationCard({
  depreciation,
  operationalStatus = null,
}: Props) {
  const { colors } = useTheme();
  const model = depreciationCardModel(depreciation, operationalStatus);
  const isFrozen = model.state === "frozen";

  return (
    <View
      accessible
      accessibilityLabel={model.accessibilityLabel}
      style={[
        styles.card,
        { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
      ]}
    >
      <View style={styles.headRow}>
        <Text style={[typography.bodySm, { color: colors.textMuted }]}>
          Nilai Buku Saat Ini
        </Text>
        <Text style={[typography.mono, { color: colors.secondary }]}>
          {model.methodLabel}
        </Text>
      </View>

      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        style={[styles.bookValue, tabularNums, { color: colors.textPrimary }]}
      >
        {model.bookValue}
      </Text>
      <Text
        style={[typography.caption, tabularNums, { color: colors.textMuted }]}
      >
        Per {model.asOfDate}
      </Text>

      {model.stateNote ? (
        <View
          style={[
            styles.stateNote,
            isFrozen
              ? {
                  backgroundColor: colors.warningBg,
                  borderColor: colors.warningBorder,
                }
              : {
                  backgroundColor: colors.neutralBg,
                  borderColor: colors.neutralBorder,
                },
          ]}
        >
          <Text
            style={[
              typography.bodySm,
              { color: isFrozen ? colors.warning : colors.textSecondary },
            ]}
          >
            {model.stateNote}
          </Text>
        </View>
      ) : null}

      <View style={styles.metrics}>
        <MetricRow label="Harga Perolehan" value={model.acquisitionCost} />
        <MetricRow label="Akumulasi Penyusutan" value={model.accumulated} />
        <MetricRow label="Nilai Residu" value={model.residualValue} />
        <MetricRow label="Umur Ekonomis" value={model.usefulLife} />
        <MetricRow label="Mulai Disusutkan" value={model.startDate} />
      </View>

      {/* Full dashed border on a zero-height view: Android ignores a dashed single side. */}
      <View style={[styles.divider, { borderColor: colors.borderStrong }]} />
      <Text style={[styles.disclaimer, { color: colors.textMuted }]}>
        * {model.disclaimer}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.xs,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
  },
  headRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  bookValue: {
    fontSize: 21,
    lineHeight: 28,
    fontWeight: "800",
    fontFamily: fontFamilies.displayExtra,
  },
  stateNote: {
    marginTop: spacing.xs,
    borderRadius: radii.sm,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs + 2,
  },
  metrics: {
    gap: spacing.xs + 2,
    marginTop: spacing.sm,
  },
  metricRow: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  metricLabel: {
    flexShrink: 1,
  },
  metricValue: {
    flexShrink: 0,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
    fontFamily: fontFamilies.bodySemi,
  },
  divider: {
    height: 0,
    marginTop: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderStyle: "dashed",
    borderRadius: 1,
  },
  disclaimer: {
    paddingTop: spacing.xs,
    fontSize: 11,
    lineHeight: 16,
    fontFamily: fontFamilies.body,
  },
});
