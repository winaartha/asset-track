import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { useTheme } from "@/hooks/use-theme";
import { formatUnreadBadge } from "@/lib/notification-display";
import { fontFamilies, fontSizes, radii, tabularNums } from "@/theme/tokens";

type Props = {
  count: number;
  style?: StyleProp<ViewStyle>;
  /** Override the screen-reader label (e.g. "Notifikasi, 3 belum dibaca"). */
  label?: string;
};

/** Unread counter pill. Renders nothing at zero; counts above 99 are capped. */
export function NotificationBadge({ count, style, label }: Props) {
  const { colors } = useTheme();
  if (!Number.isFinite(count) || count <= 0) return null;

  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={label ?? `${count} notifikasi belum dibaca`}
      style={[
        styles.badge,
        { backgroundColor: colors.danger, borderColor: colors.surface },
        style,
      ]}
    >
      <Text style={[styles.text, { color: colors.onDanger }]}>{formatUnreadBadge(count)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    minWidth: 18,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.full,
    borderWidth: 1.5,
    paddingHorizontal: 4,
  },
  text: {
    ...tabularNums,
    fontFamily: fontFamilies.bodyBold,
    fontSize: fontSizes.xxs,
    lineHeight: 13,
    fontWeight: "700",
  },
});
