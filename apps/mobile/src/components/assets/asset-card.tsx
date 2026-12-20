import { Ionicons } from "@expo/vector-icons";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";

import { useTheme } from "@/hooks/use-theme";
import type { AssetSummaryResponse } from "@/lib/api";
import {
  assetMetaLine,
  bookValueLabel,
  conditionBadge,
  operationalStatusBadge,
  ownershipParts,
  ownershipSummary,
} from "@/lib/asset-format";
import {
  fontFamilies,
  fontSizes,
  radii,
  spacing,
  tabularNums,
  typography,
} from "@/theme/tokens";

import { AssetBadge } from "./asset-badge";

type Props = {
  asset: AssetSummaryResponse;
  /** Opens Asset Detail; when omitted the card stays read-only. */
  onPress?: () => void;
};

/** Asset List card. Ownership and physical location are shown as separate fields. */
export function AssetCard({ asset, onPress }: Props) {
  const { colors } = useTheme();
  const condition = conditionBadge(asset.condition);
  const status = operationalStatusBadge(asset.operational_status);
  const ownership = ownershipParts(asset);
  const bookValue = bookValueLabel(asset);
  const hasValue = bookValue !== "—";

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessible
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityHint={onPress ? "Membuka detail aset" : undefined}
      accessibilityLabel={`${asset.asset_name}. Kode ${asset.asset_code}, kategori ${asset.category_name}. Nilai buku ${bookValue}. Kondisi ${condition.label}. Status ${status.label}. ${ownershipSummary(asset)}.`}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          opacity: pressed && onPress ? 0.86 : 1,
        },
      ]}
    >
      <View
        style={[
          styles.thumb,
          { backgroundColor: colors.primarySoft, borderColor: colors.border },
        ]}
      >
        {asset.primary_photo_url ? (
          <Image
            source={{ uri: asset.primary_photo_url }}
            style={styles.photo}
            resizeMode="cover"
            accessibilityIgnoresInvertColors
          />
        ) : (
          <Ionicons name="cube-outline" size={24} color={colors.textMuted} />
        )}
      </View>

      <View style={styles.body}>
        <View style={styles.topRow}>
          <View style={styles.titleWrap}>
            <Text
              numberOfLines={2}
              style={[styles.name, { color: colors.textPrimary }]}
            >
              {asset.asset_name}
            </Text>
            <Text
              numberOfLines={1}
              style={[typography.mono, { color: colors.textMuted }]}
            >
              {assetMetaLine(asset)}
            </Text>
          </View>
          <Text
            numberOfLines={1}
            style={[
              styles.bookValue,
              tabularNums,
              { color: hasValue ? colors.primary : colors.textMuted },
            ]}
          >
            {bookValue}
          </Text>
        </View>

        <View style={styles.badgeRow}>
          <AssetBadge
            label={condition.label}
            color={condition.color}
            bg={condition.bg}
            border={condition.border}
            dot
          />
          <AssetBadge
            label={status.label}
            color={status.color}
            bg={status.bg}
            border={status.border}
          />
        </View>

        <Text
          numberOfLines={2}
          style={[styles.ownership, { color: colors.textMuted }]}
        >
          Milik:{" "}
          <Text style={[styles.officeName, { color: colors.textSecondary }]}>
            {ownership.homeOffice}
          </Text>{" "}
          <Ionicons name="arrow-forward" size={12} color={colors.textMuted} /> Lokasi saat ini:{" "}
          <Text style={[styles.officeName, { color: colors.textSecondary }]}>
            {ownership.currentOffice}
          </Text>
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: 14,
  },
  thumb: {
    width: 58,
    height: 58,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderRadius: radii.sm,
    borderWidth: 1,
  },
  photo: {
    width: "100%",
    height: "100%",
  },
  body: {
    flex: 1,
    minWidth: 0,
    gap: spacing.xs,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
  },
  titleWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  name: {
    fontSize: typography.h3.fontSize,
    lineHeight: typography.h3.lineHeight,
    fontWeight: typography.h3.fontWeight,
    fontFamily: typography.h3.fontFamily,
  },
  bookValue: {
    flexShrink: 0,
    fontSize: fontSizes.bodySm,
    lineHeight: 18,
    fontWeight: "700",
    fontFamily: fontFamilies.bodyBold,
  },
  badgeRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing.xs + 2,
    marginTop: 2,
  },
  ownership: {
    marginTop: 2,
    fontSize: fontSizes.sm,
    lineHeight: 17,
    fontWeight: "500",
    fontFamily: fontFamilies.bodyMedium,
  },
  officeName: {
    fontWeight: "600",
    fontFamily: fontFamilies.bodySemi,
  },
});
