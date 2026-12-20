import { StyleSheet, Text, View } from "react-native";

import { badgeLayout, badgeText, radii, spacing } from "@/theme/tokens";

type Props = {
  label: string;
  color: string;
  bg: string;
  border?: string;
  /** Solid dot used by the physical-condition badge (never the status badge). */
  dot?: boolean;
};

/** Pill for the condition and status badges, which always stay separate. */
export function AssetBadge({ label, color, bg, border, dot = false }: Props) {
  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: bg,
          borderColor: border ?? bg,
        },
      ]}
    >
      {dot ? <View style={[styles.dot, { backgroundColor: color }]} /> : null}
      <Text style={[badgeText, { color }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: spacing.xs,
    ...badgeLayout,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: radii.full,
  },
});
