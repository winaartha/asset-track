import { StyleSheet, Text, View } from "react-native";

import { radii, spacing, typography } from "@/theme/tokens";

type Props = {
  label: string;
  color: string;
  bg: string;
  border?: string;
};

/** Tier/lifecycle badge; the border defaults to the fill when the token map has none. */
export function Badge({ label, color, bg, border }: Props) {
  return (
    <View style={[styles.badge, { backgroundColor: bg, borderColor: border ?? bg }]}>
      <Text style={[typography.caption, { color }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    borderRadius: radii.full,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    alignSelf: "flex-start",
  },
});
