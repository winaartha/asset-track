import { Pressable, StyleSheet, Text, View } from "react-native";

import { AssetBadge } from "@/components/assets/asset-badge";
import { OfficeRoute } from "@/components/borrowings/office-route";
import { useTheme } from "@/hooks/use-theme";
import type { BorrowingSummaryResponse } from "@/lib/api";
import {
  borrowingDateRangeLabel,
  borrowingItemCountLabel,
  borrowingRouteLabel,
  borrowingStatusToken,
} from "@/lib/borrowing-format";
import { badgeLayout, badgeText, radii, spacing, tabularNums, typography } from "@/theme/tokens";

type Props = {
  borrowing: BorrowingSummaryResponse;
  onPress?: () => void;
};

/** Borrowing List card. */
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

      <OfficeRoute
        source={borrowing.source_office_name}
        target={borrowing.target_office_name}
        numberOfLines={2}
        style={[styles.route, { color: colors.textPrimary }]}
      />

      <View style={styles.metaRow}>
        <View
          style={[
            styles.metaPill,
            { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
          ]}
        >
          <Text
            style={[
              badgeText,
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
    fontSize: typography.h3.fontSize,
    lineHeight: typography.h3.lineHeight,
    fontWeight: typography.h3.fontWeight,
    fontFamily: typography.h3.fontFamily,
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
    paddingVertical: badgeLayout.paddingVertical,
  },
  dates: {
    flexShrink: 1,
  },
});
