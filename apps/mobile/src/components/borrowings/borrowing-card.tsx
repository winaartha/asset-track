import { Pressable, StyleSheet, Text, View } from "react-native";

import { AssetBadge } from "@/components/assets/asset-badge";
import { useTheme } from "@/hooks/use-theme";
import type { BorrowingSummaryResponse } from "@/lib/api";
import {
  borrowingCardAccessibilityLabel,
  borrowingItemCountLabel,
  borrowingPeriodLabel,
  borrowingRouteLabel,
  borrowingStatusBadgeFor,
} from "@/lib/borrowing-format";
import {
  fontFamilies,
  radii,
  spacing,
  tabularNums,
  typography,
} from "@/theme/tokens";

type Props = {
  borrowing: BorrowingSummaryResponse;
  onPress: () => void;
};

/**
 * Borrowing list card (module 08, task 3.1): request code in JetBrains Mono,
 * owner → borrower office route, tabular period and item count, plus the
 * transaction status badge from `borrowingStatusBadge`.
 */
export function BorrowingCard({ borrowing, onPress }: Props) {
  const { colors } = useTheme();
  const status = borrowingStatusBadgeFor(borrowing.status);
  const requester = borrowing.requested_by_name?.trim();

  return (
    <Pressable
      onPress={onPress}
      accessible
      accessibilityRole="button"
      accessibilityHint="Membuka detail peminjaman"
      accessibilityLabel={borrowingCardAccessibilityLabel(borrowing)}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          opacity: pressed ? 0.86 : 1,
        },
      ]}
    >
      <View style={styles.topRow}>
        <Text
          numberOfLines={1}
          style={[typography.mono, styles.code, { color: colors.textMuted }]}
        >
          {borrowing.request_code}
        </Text>
        <AssetBadge
          label={status.label}
          color={status.color}
          bg={status.bg}
          border={status.border}
        />
      </View>

      <Text
        numberOfLines={2}
        style={[styles.route, { color: colors.textPrimary }]}
      >
        {borrowingRouteLabel(borrowing)}
      </Text>

      <View style={styles.metaRow}>
        <Text
          style={[
            typography.caption,
            tabularNums,
            { color: colors.textSecondary },
          ]}
        >
          {borrowingItemCountLabel(borrowing)}
        </Text>
        <Text style={[typography.caption, { color: colors.textMuted }]}>•</Text>
        <Text
          numberOfLines={1}
          style={[
            typography.caption,
            tabularNums,
            styles.period,
            { color: colors.textSecondary },
          ]}
        >
          {borrowingPeriodLabel(borrowing)}
        </Text>
      </View>

      {requester ? (
        <Text
          numberOfLines={1}
          style={[typography.caption, { color: colors.textMuted }]}
        >
          Diajukan oleh {requester}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.xs,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: 14,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  code: {
    flexShrink: 1,
  },
  route: {
    fontSize: 14.5,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fontFamilies.bodyBold,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing.xs,
  },
  period: {
    flexShrink: 1,
  },
});
