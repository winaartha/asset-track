import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { useTheme } from "@/hooks/use-theme";
import { fontFamilies, fontSizes, radii, spacing } from "@/theme/tokens";

export type FormMessageTone = "error" | "success" | "info";

type Props = {
  message: string;
  tone?: FormMessageTone;
  style?: StyleProp<ViewStyle>;
};

/** Screen-level feedback (e.g. wrong credentials) without replacing the form. */
export function FormMessage({ message, tone = "error", style }: Props) {
  const { colors } = useTheme();

  const palette =
    tone === "success"
      ? { color: colors.success, bg: colors.successBg, border: colors.successBorder }
      : tone === "info"
        ? { color: colors.info, bg: colors.infoBg, border: colors.infoBorder }
        : { color: colors.danger, bg: colors.dangerBg, border: colors.dangerBorder };

  return (
    <View
      accessibilityRole={tone === "error" ? "alert" : "text"}
      accessibilityLiveRegion="polite"
      style={[
        styles.container,
        { backgroundColor: palette.bg, borderColor: palette.border },
        style,
      ]}
    >
      <Text style={[styles.message, { color: palette.color }]}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: radii.sm,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  message: {
    fontSize: fontSizes.bodySm,
    fontWeight: "500",
    lineHeight: 18,
    fontFamily: fontFamilies.bodyMedium,
  },
});
