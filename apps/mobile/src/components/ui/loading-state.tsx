import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { useTheme } from "@/hooks/use-theme";
import { radii, spacing } from "@/theme/tokens";
import { Skeleton } from "./skeleton";

type Props = {
  /** Number of placeholder rows; each row mirrors the asset-list card shape. */
  rows?: number;
  /** Announced by screen readers while the skeleton is visible. */
  label?: string;
  style?: StyleProp<ViewStyle>;
};

/**
 * Loading state: skeleton rows that keep the final layout stable instead of a
 * full-screen spinner (style guide section 7, state 1).
 */
export function LoadingState({ rows = 3, label = "Memuat data", style }: Props) {
  const { colors } = useTheme();

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityLiveRegion="polite"
      style={[
        styles.container,
        { backgroundColor: colors.surface, borderColor: colors.border },
        style,
      ]}
    >
      {Array.from({ length: rows }, (_, index) => (
        <View key={index} style={styles.row}>
          <Skeleton width={46} height={46} radius={radii.sm} />
          <View style={styles.lines}>
            <Skeleton width="75%" height={14} />
            <Skeleton width="50%" height={10} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  lines: {
    flex: 1,
    gap: spacing.sm,
  },
});
