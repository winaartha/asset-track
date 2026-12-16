import { StyleSheet, Text, View } from "react-native";

import { useTheme } from "@/hooks/use-theme";
import {
  quotaLabel,
  quotaPercent,
  quotaResourceLabel,
  quotaTone,
  type QuotaLike,
} from "@/lib/subscription-format";
import { radii, spacing, tabularNums, typography } from "@/theme/tokens";

type Props = {
  quota: QuotaLike;
};

/**
 * Quota meter card (style guide section 06): label, `used / limit` with
 * tabular digits, and a progress bar whose tone warns before the limit.
 */
export function QuotaMeter({ quota }: Props) {
  const { colors } = useTheme();
  const percent = quotaPercent(quota);
  const tone = quotaTone(quota);
  const fill =
    tone === "danger" ? colors.danger : tone === "warning" ? colors.warning : colors.success;

  return (
    <View
      style={styles.quota}
      accessibilityRole="progressbar"
      accessibilityLabel={`Kuota ${quotaResourceLabel(quota.resource)}`}
      accessibilityValue={{ min: 0, max: 100, now: percent, text: quotaLabel(quota) }}
    >
      <View style={styles.head}>
        <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
          Kuota {quotaResourceLabel(quota.resource)}
        </Text>
        <Text style={[typography.bodySm, tabularNums, { color: colors.textPrimary }]}>
          {quotaLabel(quota)}
        </Text>
      </View>
      <View style={[styles.track, { backgroundColor: colors.surfaceAlt }]}>
        <View style={[styles.fill, { width: `${percent}%`, backgroundColor: fill }]} />
      </View>
      {quota.exceeded ? (
        <Text style={[typography.caption, { color: colors.danger }]}>
          Melebihi kuota paket. Pembuatan data baru dibatasi.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  quota: {
    gap: spacing.xs,
  },
  head: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  track: {
    height: 8,
    borderRadius: radii.full,
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    borderRadius: radii.full,
  },
});
