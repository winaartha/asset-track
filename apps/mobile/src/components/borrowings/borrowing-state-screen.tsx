import { router } from "expo-router";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { EntitlementLockBanner } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { spacing } from "@/theme/tokens";

/**
 * Padded full-screen container for loading/error/permission states.
 */
export function BorrowingStateScreen({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      {children}
    </View>
  );
}

/**
 * RBAC / missing-context state with a single way back.
 */
export function BorrowingPermissionState({
  title,
  message,
}: {
  title: string;
  message: string;
}) {
  return (
    <BorrowingStateScreen>
      <EntitlementLockBanner
        tone="permission"
        title={title}
        message={message}
        actionLabel="Kembali"
        onAction={() => router.back()}
      />
    </BorrowingStateScreen>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    padding: spacing.lg,
    gap: spacing.md,
  },
});
