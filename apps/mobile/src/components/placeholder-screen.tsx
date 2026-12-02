import { StyleSheet, Text, View } from "react-native";

import { palette, spacing } from "@/constants/theme";

type Props = {
  title: string;
  description: string;
};

/**
 * Minimal placeholder screen used while the real screens are built in module
 * 02+. Keeps the route groups navigable without inventing UI early.
 */
export function PlaceholderScreen({ title, description }: Props) {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.description}>{description}</Text>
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
    backgroundColor: palette.background,
  },
  title: {
    fontSize: 20,
    fontWeight: "600",
    color: palette.text,
    textAlign: "center",
  },
  description: {
    fontSize: 14,
    color: palette.textMuted,
    textAlign: "center",
  },
});
