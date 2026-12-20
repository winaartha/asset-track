import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { useTheme } from "@/hooks/use-theme";
import { radii, spacing, typography } from "@/theme/tokens";
import { Button } from "./button";
import type { IconName } from "./icon-name";

export type LockTone = "entitlement" | "permission";

type Props = {
  title: string;
  message: string;
  /**
   * `entitlement` (plan/soft lock) uses the warning tone and usually shows an
   * upgrade CTA; `permission` (RBAC) uses the neutral tone.
   */
  tone?: LockTone;
  actionLabel?: string;
  onAction?: () => void;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
};

/** Lock banner: explains why a feature is locked and offers the next step. */
export function EntitlementLockBanner({
  title,
  message,
  tone = "entitlement",
  actionLabel,
  onAction,
  icon,
  style,
}: Props) {
  const { colors } = useTheme();

  const tones =
    tone === "permission"
      ? { background: colors.neutralBg, border: colors.neutralBorder, accent: colors.neutral }
      : { background: colors.warningBg, border: colors.warningBorder, accent: colors.warning };

  return (
    <View
      accessibilityLiveRegion="polite"
      style={[
        styles.container,
        { backgroundColor: tones.background, borderColor: tones.border },
        style,
      ]}
    >
      <Ionicons
        name={icon ?? (tone === "permission" ? "lock-closed-outline" : "star")}
        size={22}
        color={tones.accent}
        style={styles.icon}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />

      <View style={styles.content}>
        <Text style={[typography.h3, { color: tones.accent }]}>{title}</Text>
        <Text style={[typography.bodySm, { color: colors.textPrimary }]}>{message}</Text>
        {actionLabel && onAction ? (
          <Button
            label={actionLabel}
            onPress={onAction}
            size="sm"
            style={styles.action}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  icon: {
    marginTop: 1,
  },
  content: {
    flex: 1,
    gap: spacing.xs,
  },
  action: {
    alignSelf: "flex-start",
    marginTop: spacing.sm,
  },
});
