import { Pressable, StyleSheet, Text, View } from "react-native";

import { AssetBadge } from "@/components/assets/asset-badge";
import { useTheme } from "@/hooks/use-theme";
import type { BorrowingSummaryResponse } from "@/lib/api";
import {
  borrowingDateRangeLabel,
  borrowingItemCountLabel,
  borrowingRouteLabel,
  borrowingStatusToken,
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
  onPress?: () => void;
};

/**
 * Borrowing List card (module 08, task 3.1): request code, status badge,
 * source → target office route, asset count, and tabular date range.
 */
export function BorrowingCard({ borrowing, onPress }: Props) {
  const { colors } = useTheme();
  const badge = borrowingStatusToken(borrowing.status);
  const routeText = borrowingRouteLabel(
    borrowing.source_office_name,
    borrowing.target_office_name,
  );
  const itemCountText = borrowingItemCountLabel(
    borrowing.item_count,
    borrowing.active_item_count,
  );
  const dateRangeText = borrowingDateRangeLabel(
    borrowing.requested_start_date,
    borrowing.expected_return_date,
  );
  const requester = borrowing.requested_by_name?.trim() || null;

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessible
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityHint={onPress ? "Membuka detail permintaan peminjaman" : undefined}
      accessibilityLabel={`Permintaan ${borrowing.request_code}. Status ${badge.label}. ${routeText}. ${itemCountText}. Rentang tanggal ${dateRangeText}.`}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          opacity: pressed && onPress ? 0.86 : 1,
        },
      ]}
    >
      <View style={styles.topRow}>
        <Text
          numberOfLines={1}
          style={[typography.mono, tabularNums, styles.code, { color: colors.textSecondary }]}
        >
          {borrowing.request_code}
        </Text>
        <AssetBadge
          label={badge.label}
          color={badge.color}
          bg={badge.bg}
          border={badge.border}
        />
      </View>

      <Text
        numberOfLines={2}
        style={[styles.route, { color: colors.textPrimary }]}
      >
        {routeText}
      </Text>

      <View style={styles.metaRow}>
        <View
          style={[
            styles.metaPill,
            { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
          ]}
        >
          <Text
            style={[
              typography.caption,
              tabularNums,
              { color: colors.textPrimary },
            ]}
          >
            {itemCountText}
          </Text>
        </View>
        <Text
          numberOfLines={1}
          style={[
            typography.bodySm,
            tabularNums,
            styles.dates,
            { color: colors.textSecondary },
          ]}
        >
          {dateRangeText}
        </Text>
      </View>

      {requester ? (
        <Text
          numberOfLines={1}
          style={[typography.caption, { color: colors.textMuted }]}
        >
          Pemohon: {requester}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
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
    flex: 1,
    minWidth: 0,
  },
  route: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: "700",
    fontFamily: fontFamilies.bodyBold,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  metaPill: {
    borderRadius: radii.xs,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  dates: {
    flexShrink: 1,
  },
});
