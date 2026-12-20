import { Pressable, StyleSheet, Text, View } from "react-native";

import { useTheme } from "@/hooks/use-theme";
import {
  fontFamilies,
  minTouchTarget,
  radii,
  spacing,
  typography,
} from "@/theme/tokens";

type Props<T extends string> = {
  tabs: readonly { key: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
};

/**
 * Segmented tabs (Masuk / Keluar / Aktif / Riwayat) with the same look and
 * `tablist` semantics as the Asset Detail tabs; selection is conveyed by
 * border + text colour, not colour alone.
 */
export function BorrowingTabBar<T extends string>({
  tabs,
  value,
  onChange,
}: Props<T>) {
  const { colors } = useTheme();

  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.bar,
        { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
      ]}
    >
      {tabs.map((tab) => {
        const selected = tab.key === value;
        return (
          <Pressable
            key={tab.key}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={tab.label}
            onPress={() => onChange(tab.key)}
            style={({ pressed }) => [
              styles.tab,
              {
                backgroundColor: selected ? colors.surface : "transparent",
                borderColor: selected ? colors.primary : "transparent",
                opacity: pressed ? 0.82 : 1,
              },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                typography.bodySm,
                styles.label,
                { color: selected ? colors.primary : colors.textSecondary },
              ]}
            >
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    gap: spacing.xs,
    padding: spacing.xs,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  tab: {
    flex: 1,
    minHeight: minTouchTarget,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.sm,
    borderWidth: 1,
    paddingHorizontal: spacing.xs,
  },
  label: {
    fontFamily: fontFamilies.bodySemi,
    textAlign: "center",
  },
});
