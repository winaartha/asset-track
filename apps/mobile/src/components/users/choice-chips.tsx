import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { useTheme } from "@/hooks/use-theme";
import {
  compactControlHeight,
  compactHitSlop,
  fontFamilies,
  fontSizes,
  radii,
  spacing,
  typography,
} from "@/theme/tokens";

export type ChoiceIconName = ComponentProps<typeof Ionicons>["name"];

export type ChoiceOption<T extends string> = {
  value: T;
  label: string;
  description?: string;
  disabled?: boolean;
  /** Optional leading vector icon (e.g. theme modes in Profile). */
  icon?: ChoiceIconName;
};

type Props<T extends string> = {
  options: readonly ChoiceOption<T>[];
  value: T | null;
  onChange: (value: T) => void;
  label?: string;
  error?: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** Single-choice chips with 44px targets; selection uses color and border, not color alone. */
export function ChoiceChips<T extends string>({
  options,
  value,
  onChange,
  label,
  error,
  disabled = false,
  style,
}: Props<T>) {
  const { colors } = useTheme();

  return (
    <View style={[styles.container, style]}>
      {label ? (
        <Text style={[styles.label, { color: colors.textPrimary }]}>{label}</Text>
      ) : null}

      <View style={styles.options}>
        {options.map((option) => {
          const selected = option.value === value;
          const isDisabled = disabled || option.disabled;

          return (
            <Pressable
              key={option.value}
              hitSlop={compactHitSlop}
              onPress={() => onChange(option.value)}
              disabled={isDisabled}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected, disabled: isDisabled }}
              accessibilityLabel={option.label}
              style={({ pressed }) => [
                styles.option,
                {
                  backgroundColor: selected ? colors.primarySoft : colors.surface,
                  borderColor: selected ? colors.primary : colors.borderStrong,
                  opacity: isDisabled ? 0.5 : pressed ? 0.85 : 1,
                },
              ]}
            >
              <View style={styles.optionRow}>
                {option.icon ? (
                  <Ionicons
                    name={option.icon}
                    size={16}
                    color={selected ? colors.primary : colors.textSecondary}
                  />
                ) : null}
                <Text
                  style={[
                    styles.optionLabel,
                    { color: selected ? colors.primary : colors.textPrimary },
                  ]}
                >
                  {option.label}
                </Text>
              </View>
              {option.description ? (
                <Text style={[styles.optionHint, { color: colors.textMuted }]}>
                  {option.description}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>

      {error ? (
        <Text accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.xs,
  },
  label: {
    fontSize: fontSizes.bodySm,
    fontWeight: "600",
    fontFamily: fontFamilies.bodySemi,
  },
  options: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  option: {
    minHeight: compactControlHeight,
    justifyContent: "center",
    borderRadius: radii.sm,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  optionLabel: {
    fontSize: typography.bodySm.fontSize,
    lineHeight: typography.bodySm.lineHeight,
    fontWeight: typography.bodySm.fontWeight,
    fontFamily: typography.bodySm.fontFamily,
  },
  optionHint: {
    fontSize: typography.caption.fontSize,
    lineHeight: typography.caption.lineHeight,
    fontFamily: fontFamilies.bodyMedium,
  },
  error: {
    fontSize: fontSizes.sm,
    fontWeight: "500",
    fontFamily: fontFamilies.bodyMedium,
  },
});
