import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { useTheme } from "@/hooks/use-theme";
import {
  fontFamilies,
  minTouchTarget,
  radii,
  spacing,
  typography,
} from "@/theme/tokens";

export type FilterChipOption<T extends string> = {
  value: T;
  label: string;
};

type Props<T extends string> = {
  label: string;
  options: readonly FilterChipOption<T>[];
  value: T;
  onChange: (value: T) => void;
};

/**
 * Horizontally scrollable single-choice filter chips for one asset filter
 * dimension. Keeps the four filter rows compact on phones while preserving a
 * 44px touch target and non-colour selected state (border + fill + radio
 * semantics).
 */
export function FilterChipRow<T extends string>({
  label,
  options,
  value,
  onChange,
}: Props<T>) {
  const { colors } = useTheme();

  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: colors.textMuted }]}>{label}</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={styles.scroll}
        contentContainerStyle={styles.options}
      >
        {options.map((option) => {
          const selected = option.value === value;

          return (
            <Pressable
              key={option.value}
              onPress={() => onChange(option.value)}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              accessibilityLabel={`${label}: ${option.label}`}
              style={({ pressed }) => [
                styles.chip,
                {
                  backgroundColor: selected ? colors.primarySoft : colors.surface,
                  borderColor: selected ? colors.primary : colors.borderStrong,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.chipLabel,
                  { color: selected ? colors.primary : colors.textPrimary },
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  label: {
    width: 62,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600",
    fontFamily: fontFamilies.bodySemi,
  },
  scroll: {
    flex: 1,
  },
  options: {
    gap: spacing.sm,
    paddingRight: spacing.xs,
  },
  chip: {
    minHeight: minTouchTarget,
    justifyContent: "center",
    borderRadius: radii.full,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  chipLabel: {
    fontSize: typography.bodySm.fontSize,
    lineHeight: typography.bodySm.lineHeight,
    fontWeight: "600",
    fontFamily: fontFamilies.bodySemi,
  },
});
