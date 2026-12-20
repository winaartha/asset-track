import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { useTheme } from "@/hooks/use-theme";
import { radii, spacing, typography } from "@/theme/tokens";
import { Button } from "./button";
import type { IconName } from "./icon-name";

type Props = {
  title: string;
  description?: string;
  icon?: IconName;
  actionLabel?: string;
  onAction?: () => void;
  style?: StyleProp<ViewStyle>;
};

/** Empty state: icon, title, short explanation, and one optional action. */
export function EmptyState({
  title,
  description,
  icon = "cube-outline",
  actionLabel,
  onAction,
  style,
}: Props) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.container,
        { backgroundColor: colors.surface, borderColor: colors.borderStrong },
        style,
      ]}
    >
      <View style={styles.icon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Ionicons name={icon} size={32} color={colors.textMuted} />
      </View>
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
  centered: {
    textAlign: "center",
  },
  action: {
    marginTop: spacing.sm,
  },
});
