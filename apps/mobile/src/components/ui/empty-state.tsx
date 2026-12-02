import type { ReactNode } from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { useTheme } from "@/hooks/use-theme";
import { radii, spacing, typography } from "@/theme/tokens";
import { Button } from "./button";

type Props = {
  title: string;
  description?: string;
  /** Defaults to a package glyph; pass an icon component when available. */
  icon?: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  style?: StyleProp<ViewStyle>;
};

/**
 * Empty state: icon, informative title, short explanation and one optional
 * call to action (style guide section 7, state 2).
 */
export function EmptyState({
  title,
  description,
  icon,
  actionLabel,
  onAction,
  style,
}: Props) {
  const { colors } = useTheme();
  const renderedIcon =
    icon === undefined ? (
      <Text style={styles.emoji}>📦</Text>
    ) : typeof icon === "string" ? (
      <Text style={styles.emoji}>{icon}</Text>
    ) : (
      icon
    );

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: colors.surface, borderColor: colors.borderStrong },
        style,
      ]}
    >
      <View style={styles.icon}>{renderedIcon}</View>
      <Text style={[typography.h3, styles.centered, { color: colors.textPrimary }]}>{title}</Text>
      {description ? (
        <Text style={[typography.bodySm, styles.centered, { color: colors.textMuted }]}>
          {description}
        </Text>
      ) : null}
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} size="sm" style={styles.action} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.xl,
    borderRadius: radii.md,
    borderWidth: 1,
    borderStyle: "dashed",
  },
  icon: {
    marginBottom: spacing.xs,
  },
  emoji: {
    fontSize: 28,
    lineHeight: 34,
  },
  centered: {
    textAlign: "center",
  },
  action: {
    marginTop: spacing.sm,
  },
});
