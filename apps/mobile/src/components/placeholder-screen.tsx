import { StyleSheet, Text, View } from "react-native";

import { useTheme } from "@/hooks/use-theme";
import { spacing, typography } from "@/theme/tokens";

type Props = {
  title: string;
  description: string;
};

/**
 * Minimal placeholder screen used while the real screens are built in module
 * 02+. Keeps the route groups navigable without inventing UI early.
 */
export function PlaceholderScreen({ title, description }: Props) {
  const { colors } = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Text style={[typography.h2, styles.centered, { color: colors.textPrimary }]}>{title}</Text>
      <Text style={[typography.bodySm, styles.centered, { color: colors.textMuted }]}>
        {description}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    padding: spacing.xl,
  },
  centered: {
    textAlign: "center",
  },
});
