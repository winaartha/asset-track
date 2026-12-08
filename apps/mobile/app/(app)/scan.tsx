import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { fontFamilies, radii, spacing, typography } from "@/theme/tokens";

/**
 * QR scanner presentation (style guide section 08). The camera pipeline will
 * be wired in module `06-asset-management-and-qr`; this shell shows the
 * overlay, reticle, and deep-link contract the reader will emit.
 */
export default function ScanScreen() {
  return (
    <View style={styles.container}>
      <View style={styles.viewport}>
        <Text style={styles.title}>Arahkan Kamera ke Label QR Aset</Text>

        <View style={styles.reticle}>
          <View style={[styles.corner, styles.topLeft]} />
          <View style={[styles.corner, styles.topRight]} />
          <View style={[styles.corner, styles.bottomLeft]} />
          <View style={[styles.corner, styles.bottomRight]} />
          <Text style={styles.scheme}>{"assettrack://assets/<uuid>"}</Text>
        </View>

        <View style={styles.pill}>
          <Text style={styles.pillText}>Otomatis mencocokkan aset perusahaan Anda</Text>
        </View>
      </View>

      <Text style={styles.note}>
        Pemindai kamera aktif pada modul 06-asset-management-and-qr. Demo ini menampilkan
        overlay dan kontrak deep link yang akan dipakai.
      </Text>

      <Pressable
        onPress={() => router.back()}
        accessibilityRole="button"
        accessibilityLabel="Tutup pemindai QR"
        style={({ pressed }) => [styles.close, { opacity: pressed ? 0.8 : 1 }]}
      >
        <Text style={styles.closeText}>Tutup</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#0F172A",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xl,
    padding: spacing.xl,
  },
  viewport: {
    width: "100%",
    maxWidth: 360,
    alignItems: "center",
    gap: spacing.xl,
    paddingVertical: spacing.xxl,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: "#1E293B",
  },
  title: {
    ...typography.bodySm,
    color: "#F8FAFC",
    textAlign: "center",
  },
  reticle: {
    width: 220,
    height: 220,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: "rgba(147, 197, 253, 0.45)",
  },
  corner: {
    position: "absolute",
    width: 34,
    height: 34,
    borderColor: "#60A5FA",
  },
  topLeft: {
    top: -1,
    left: -1,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderTopLeftRadius: radii.xs,
  },
  topRight: {
    top: -1,
    right: -1,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderTopRightRadius: radii.xs,
  },
  bottomLeft: {
    bottom: -1,
    left: -1,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderBottomLeftRadius: radii.xs,
  },
  bottomRight: {
    bottom: -1,
    right: -1,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderBottomRightRadius: radii.xs,
  },
  scheme: {
    ...typography.mono,
    fontSize: 11,
    color: "#93C5FD",
  },
  pill: {
    backgroundColor: "rgba(255, 255, 255, 0.12)",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs + 2,
    borderRadius: radii.full,
  },
  pillText: {
    ...typography.caption,
    color: "#E2E8F0",
    textAlign: "center",
  },
  note: {
    ...typography.bodySm,
    color: "#94A3B8",
    textAlign: "center",
    maxWidth: 360,
  },
  close: {
    minHeight: 44,
    minWidth: 120,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: "rgba(226, 232, 240, 0.4)",
    paddingHorizontal: spacing.xl,
  },
  closeText: {
    ...typography.bodySm,
    color: "#E2E8F0",
    fontFamily: fontFamilies.bodySemi,
  },
});
