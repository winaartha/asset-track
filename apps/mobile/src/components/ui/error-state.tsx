import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { useTheme } from "@/hooks/use-theme";
import { radii, spacing, typography } from "@/theme/tokens";
import { Button } from "./button";

type Props = {
  title?: string;
  message?: string;
  onRetry: () => void;
  retryLabel?: string;
  /** While true the retry button shows a spinner and ignores presses. */
  retrying?: boolean;
  style?: StyleProp<ViewStyle>;
};

/**
 * Error state: friendly message plus a mandatory Retry action, without
 * replacing the whole tab layout (style guide section 7, state 3).
 */
export function ErrorState({
  title = "Gagal Memuat Data",
  message = "Periksa koneksi internet Anda lalu coba muat ulang.",
  onRetry,
  retryLabel = "Coba Lagi",
  retrying = false,
  style,
}: Props) {
  const { colors } = useTheme();

  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="assertive"
      style={[
        styles.container,
        { backgroundColor: colors.dangerBg, borderColor: colors.dangerBorder },
        style,
      ]}
    >
      <Text style={[typography.h3, styles.centered, { color: colors.danger }]}>{title}</Text>
      <Text style={[typography.bodySm, styles.centered, { color: colors.danger }]}>{message}</Text>
      <Button
        label={retryLabel}
        onPress={onRetry}
        variant="danger"
        size="sm"
        loading={retrying}
        style={styles.action}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    gap: spacing.xs,
    padding: spacing.lg,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  centered: {
    textAlign: "center",
  },
  action: {
    marginTop: spacing.sm,
  },
});
