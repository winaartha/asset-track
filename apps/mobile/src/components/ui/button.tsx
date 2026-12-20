import { Ionicons } from "@expo/vector-icons";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { useTheme } from "@/hooks/use-theme";
import {
  fontFamilies,
  fontSizes,
  minTouchTarget,
  radii,
  spacing,
} from "@/theme/tokens";
import type { IconName } from "./icon-name";

export type ButtonVariant = "primary" | "danger" | "soft" | "outline" | "ghost";
export type ButtonSize = "md" | "sm";

type Props = {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
  /** Leading Ionicons glyph, drawn in the label color. */
  icon?: IconName;
  fullWidth?: boolean;
  accessibilityHint?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
};

/** Shared button with a 44px touch target and five semantic variants. */
export function Button({
  label,
  onPress,
  variant = "primary",
  size = "md",
  disabled = false,
  loading = false,
  icon,
  fullWidth = false,
  accessibilityHint,
  testID,
  style,
}: Props) {
  const { colors } = useTheme();
  const isDisabled = disabled || loading;

  const tone = (() => {
    switch (variant) {
      case "danger":
        return { background: colors.danger, border: colors.danger, text: colors.onDanger };
      case "soft":
        return { background: colors.primarySoft, border: colors.primaryBorder, text: colors.primary };
      case "outline":
        return {
          background: "transparent",
          border: colors.borderStrong,
          text: colors.textPrimary,
        };
      case "ghost":
        return { background: "transparent", border: "transparent", text: colors.primary };
      case "primary":
      default:
        return { background: colors.primary, border: colors.primary, text: colors.onPrimary };
    }
  })();

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={({ pressed }) => [
        styles.base,
        size === "sm" ? styles.sm : styles.md,
        {
          backgroundColor: isDisabled ? colors.surfaceAlt : tone.background,
          borderColor: isDisabled ? colors.border : tone.border,
          opacity: pressed && !isDisabled ? 0.85 : 1,
        },
        fullWidth && styles.fullWidth,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={isDisabled ? colors.textMuted : tone.text} />
      ) : icon ? (
        <Ionicons
          name={icon}
          size={size === "sm" ? 16 : 18}
          color={isDisabled ? colors.textMuted : tone.text}
        />
      ) : null}
      <Text
        style={[
          styles.label,
          { color: isDisabled ? colors.textMuted : tone.text },
          size === "sm" && styles.labelSm,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    borderRadius: radii.sm,
    borderWidth: 1,
  },
  md: {
    minHeight: minTouchTarget,
    paddingHorizontal: spacing.lg + 2,
  },
  sm: {
    minHeight: 36,
    paddingHorizontal: spacing.md,
  },
  fullWidth: {
    alignSelf: "stretch",
  },
  label: {
    fontSize: fontSizes.md,
    fontWeight: "600",
    fontFamily: fontFamilies.bodySemi,
  },
  labelSm: {
    fontSize: fontSizes.bodySm,
  },
});
