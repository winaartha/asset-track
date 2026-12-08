import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { fontFamilies, radii, spacing, typography } from "@/theme/tokens";

import { TextLink } from "./text-link";

type Props = {
  title: string;
  message: string;
  primaryLabel: string;
  onPrimary: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  tone?: "success" | "info";
};

/**
 * Terminal state for a flow (registration sent, password changed, ...):
 * confirmation copy plus exactly one Primary CTA and one optional text link.
 */
export function AuthResult({
  title,
  message,
  primaryLabel,
  onPrimary,
  secondaryLabel,
  onSecondary,
  tone = "success",
}: Props) {
  const { colors } = useTheme();
  const accent = tone === "info" ? colors.info : colors.success;
  const accentBg = tone === "info" ? colors.infoBg : colors.successBg;
  const accentBorder = tone === "info" ? colors.infoBorder : colors.successBorder;

  return (
    <View style={styles.container}>
      <View
        style={[styles.icon, { backgroundColor: accentBg, borderColor: accentBorder }]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Text style={[styles.iconText, { color: accent }]}>{tone === "info" ? "i" : "✓"}</Text>
      </View>

      <View style={styles.copy}>
        <Text style={[typography.h2, styles.title, { color: colors.textPrimary }]}>{title}</Text>
        <Text style={[typography.bodySm, styles.message, { color: colors.textSecondary }]}>
          {message}
        </Text>
      </View>

      <Button label={primaryLabel} onPress={onPrimary} fullWidth />

      {secondaryLabel && onSecondary ? (
        <View style={styles.secondary}>
          <TextLink label={secondaryLabel} onPress={onSecondary} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    gap: spacing.lg,
  },
  icon: {
    width: 52,
    height: 52,
    borderRadius: radii.full,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  iconText: {
    fontSize: 24,
    fontWeight: "700",
    fontFamily: fontFamilies.display,
  },
  copy: {
    gap: spacing.xs,
    alignItems: "center",
  },
  title: {
    textAlign: "center",
  },
  message: {
    textAlign: "center",
  },
  secondary: {
    alignItems: "center",
  },
});
