import { Link } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { palette, spacing } from "@/constants/theme";

export default function NotFound() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Halaman tidak ditemukan</Text>
      <Text style={styles.description}>Tautan yang kamu buka tidak tersedia.</Text>
      <Link href="/" style={styles.link}>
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
    backgroundColor: palette.background,
  },
  title: { fontSize: 18, fontWeight: "600", color: palette.text },
  description: { fontSize: 14, color: palette.textMuted },
  link: { marginTop: spacing.md, color: palette.primary, fontWeight: "600" },
});
