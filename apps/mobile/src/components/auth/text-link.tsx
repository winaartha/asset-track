import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from "react-native";

import { useTheme } from "@/hooks/use-theme";
import { fontFamilies, fontSizes, spacing } from "@/theme/tokens";

type Props = {
  label: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
};

/** Inline navigation link; intentionally not a filled button so each screen
 * keeps a single Primary CTA. */
export function TextLink({ label, onPress, style }: Props) {
  const { colors } = useTheme();

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.link, { opacity: pressed ? 0.7 : 1 }, style]}
    >
      <Text style={[styles.label, { color: colors.primary }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: {
    paddingVertical: spacing.xs,
  },
  label: {
    fontSize: fontSizes.bodySm,
    fontWeight: "600",
    fontFamily: fontFamilies.bodySemi,
  },
});
