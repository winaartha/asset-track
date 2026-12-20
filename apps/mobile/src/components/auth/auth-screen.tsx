import type { ReactNode } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useTheme } from "@/hooks/use-theme";
import { radii, spacing, typography } from "@/theme/tokens";

type Props = {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
};

/**
 * Shared shell for the four `(auth)` screens: safe area, keyboard handling,
 * centered card, and a single-column max width so the web build stays readable.
 */
export function AuthScreen({ title, subtitle, children, footer }: Props) {
  const { colors, isDark } = useTheme();

  return (
    <SafeAreaView
      edges={["top", "bottom"]}
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.content}>
            <View style={styles.brand}>
              <View
                style={[
                  styles.logoPlate,
                  isDark && styles.logoPlateDark,
                  { borderColor: colors.border },
                ]}
              >
                <Image
                  source={require("../../../assets/images/logo_with_name.png")}
                  style={styles.logo}
                  resizeMode="contain"
                  accessibilityRole="image"
                  accessibilityLabel="Logo AssetTrack"
                />
              </View>
              <Text style={[typography.caption, styles.brandTagline, { color: colors.textMuted }]}>
                FIXED ASSET MANAGEMENT
              </Text>
            </View>

            <View
              style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              <View style={styles.heading}>
                <Text style={[typography.h1, { color: colors.textPrimary }]}>{title}</Text>
                {subtitle ? (
                  <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
                    {subtitle}
                  </Text>
                ) : null}
              </View>
              <View style={styles.body}>{children}</View>
            </View>

            {footer ? <View style={styles.footer}>{footer}</View> : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scroll: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
  },
  content: {
    width: "100%",
    maxWidth: 440,
    alignSelf: "center",
    gap: spacing.xl,
  },
  brand: {
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  logoPlate: {
    width: 132,
    height: 124,
    borderRadius: radii.lg,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xs,
  },
  logoPlateDark: {
    backgroundColor: "#FFFFFF",
  },
  logo: {
    width: "100%",
    height: "100%",
  },
  brandTagline: {
    letterSpacing: 0.8,
  },
  card: {
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.xl,
    gap: spacing.lg,
  },
  heading: {
    gap: spacing.xs,
  },
  body: {
    gap: spacing.lg,
  },
  footer: {
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.xs,
  },
});
