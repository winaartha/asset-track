import { Link } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { useTheme } from "@/hooks/use-theme";
import { fontFamilies, spacing, typography } from "@/theme/tokens";

export default function NotFound() {
  const { colors } = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Text style={[typography.h2, { color: colors.textPrimary }]}>Halaman tidak ditemukan</Text>
      <Text style={[typography.bodySm, { color: colors.textMuted, textAlign: "center" }]}>
        Tautan yang kamu buka tidak tersedia.
      </Text>
      <Link href="/" style={[styles.link, { color: colors.primary }]}>
        Kembali ke awal
      </Link>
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
  link: {
    marginTop: spacing.md,
    fontWeight: "600",
    fontFamily: fontFamilies.bodySemi,
  },
});
