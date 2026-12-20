import {
  CameraView,
  useCameraPermissions,
  type BarcodeScanningResult,
} from "expo-camera";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { Button, EntitlementLockBanner } from "@/components/ui";
import { useAssetQrLookup } from "@/hooks/use-assets";
import type { AssetDetailResponse } from "@/lib/api";
import {
  NOT_ASSET_QR_FEEDBACK,
  parseAssetQrPayload,
  scanErrorFeedback,
  type ScanFeedback,
} from "@/lib/qr-scan";
import { useSession } from "@/store/auth";
import { fontFamilies, radii, spacing, typography } from "@/theme/tokens";

/**
 * Scanner overlay palette (style guide Bagian 08): always dark, in both themes.
 */
const OVERLAY = {
  scrim: "rgba(15, 23, 42, 0.45)",
  card: "#1E293B",
  text: "#F8FAFC",
  muted: "#CBD5E1",
  accent: "#3B82F6",
  accentSoft: "#93C5FD",
  dashed: "rgba(148, 163, 184, 0.45)",
  pill: "rgba(255, 255, 255, 0.12)",
  danger: "#FCA5A5",
  success: "#86EFAC",
} as const;

const RETICLE_SIZE = 240;

type ScanPhase =
  | { kind: "scanning" }
  | { kind: "looking-up" }
  | { kind: "found"; asset: AssetDetailResponse }
  | { kind: "rejected"; feedback: ScanFeedback };

/**
 * QR Code Scanner (module 06, task 3.4), opened from the tab bar QR FAB.
 *
 * Flow: camera permission → live `expo-camera` QR reading → on-device check
 * that the code is an AssetTrack label → `GET /assets/by-qr/{payload}` in the
 * caller's tenant. A ref-based lock drops the burst of duplicate barcode
 * events the camera emits, so one label triggers exactly one lookup until the
 * user chooses to scan again.
 */
export default function ScanScreen() {
  const session = useSession();
  const [permission, requestPermission] = useCameraPermissions();
  const { mutate: lookupAsset, reset: resetLookup } = useAssetQrLookup(
    session?.companyId ?? null,
  );

  const [phase, setPhase] = useState<ScanPhase>({ kind: "scanning" });
  const [focused, setFocused] = useState(true);
  const scanLock = useRef(false);

  // Release the camera while another screen covers the scanner.
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  const handleBarcode = useCallback(
    ({ data }: BarcodeScanningResult) => {
      // Camera callbacks fire several times per second; state updates are async.
      if (scanLock.current) return;
      scanLock.current = true;

      const payload = parseAssetQrPayload(data);
      if (!payload) {
        setPhase({ kind: "rejected", feedback: NOT_ASSET_QR_FEEDBACK });
        return;
      }

      setPhase({ kind: "looking-up" });
      lookupAsset(payload, {
        onSuccess: (asset) => setPhase({ kind: "found", asset }),
        onError: (error) =>
          setPhase({ kind: "rejected", feedback: scanErrorFeedback(error) }),
      });
    },
    [lookupAsset],
  );

  const scanAgain = useCallback(() => {
    resetLookup();
    scanLock.current = false;
    setPhase({ kind: "scanning" });
  }, [resetLookup]);

  const close = () => router.back();

  if (!permission) {
    return (
      <View style={[styles.container, styles.centered]}>
        <ActivityIndicator
          color={OVERLAY.accentSoft}
          accessibilityLabel="Memeriksa izin kamera"
        />
      </View>
    );
  }

  if (!permission.granted) {
    const canAsk = permission.canAskAgain;
    return (
      <View style={[styles.container, styles.centered, styles.padded]}>
        <EntitlementLockBanner
          tone="permission"
          icon="📷"
          title="Izin Kamera Diperlukan"
          message={
            canAsk
              ? "AssetTrack memakai kamera hanya untuk membaca label QR aset. Gambar tidak disimpan maupun dikirim."
              : "Akses kamera ditolak. Aktifkan izin kamera untuk AssetTrack di Pengaturan perangkat agar dapat memindai label QR aset."
          }
          actionLabel={canAsk ? "Izinkan Kamera" : "Buka Pengaturan"}
          onAction={() => {
            if (canAsk) void requestPermission();
            else void Linking.openSettings();
          }}
          style={styles.permissionBanner}
        />
        <CloseButton onPress={close} />
      </View>
    );
  }

  const scanning = phase.kind === "scanning";

  return (
    <View style={styles.container}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        active={focused}
        barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        onBarcodeScanned={scanning ? handleBarcode : undefined}
        accessibilityLabel="Tampilan kamera pemindai QR"
      />

      <View style={styles.overlay} pointerEvents="box-none">
        <Text style={styles.title} accessibilityRole="header">
          Arahkan Kamera ke Label QR Aset
        </Text>

        <View
          style={styles.reticle}
          accessibilityElementsHidden
          importantForAccessibility="no"
        >
          <View style={[styles.corner, styles.topLeft]} />
          <View style={[styles.corner, styles.topRight]} />
          <View style={[styles.corner, styles.bottomLeft]} />
          <View style={[styles.corner, styles.bottomRight]} />
          <Text style={styles.scheme}>{"assettrack://assets/<uuid>"}</Text>
        </View>

        <StatusPill phase={phase} />

        <View style={styles.bottom}>
          {phase.kind === "rejected" ? (
            <FeedbackCard
              tone="danger"
              title={phase.feedback.title}
              message={phase.feedback.message}
              onScanAgain={scanAgain}
            />
          ) : null}
          {phase.kind === "found" ? (
            <FeedbackCard
              tone="success"
              title="Aset Ditemukan"
              message={`${phase.asset.asset_name} • ${phase.asset.asset_code}`}
              onScanAgain={scanAgain}
            />
          ) : null}
          <CloseButton onPress={close} />
        </View>
      </View>
    </View>
  );
}

function StatusPill({ phase }: { phase: ScanPhase }) {
  const lookingUp = phase.kind === "looking-up";
  const label = lookingUp
    ? "Mencocokkan aset perusahaan Anda…"
    : "Otomatis mencocokkan aset perusahaan Anda";

  return (
    <View style={styles.pill} accessibilityLiveRegion="polite">
      {lookingUp ? (
        <ActivityIndicator size="small" color={OVERLAY.text} />
      ) : null}
      <Text style={styles.pillText}>{label}</Text>
    </View>
  );
}

type FeedbackCardProps = {
  tone: "danger" | "success";
  title: string;
  message: string;
  onScanAgain: () => void;
};

function FeedbackCard({
  tone,
  title,
  message,
  onScanAgain,
}: FeedbackCardProps) {
  return (
    <View style={styles.card} accessibilityLiveRegion="assertive">
      <Text
        style={[
          styles.cardTitle,
          { color: tone === "danger" ? OVERLAY.danger : OVERLAY.success },
        ]}
      >
        {title}
      </Text>
      <Text style={styles.cardMessage}>{message}</Text>
      <Button label="Pindai Lagi" size="sm" onPress={onScanAgain} />
    </View>
  );
}

function CloseButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Tutup pemindai QR"
      style={({ pressed }) => [styles.close, { opacity: pressed ? 0.8 : 1 }]}
    >
      <Text style={styles.closeText}>Tutup</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#0F172A",
  },
  centered: {
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xl,
  },
  padded: {
    padding: spacing.xl,
  },
  permissionBanner: {
    alignSelf: "stretch",
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xl,
    padding: spacing.xl,
    backgroundColor: OVERLAY.scrim,
  },
  title: {
    ...typography.bodySm,
    fontFamily: fontFamilies.bodySemi,
    color: OVERLAY.text,
    textAlign: "center",
  },
  reticle: {
    width: RETICLE_SIZE,
    height: RETICLE_SIZE,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.lg,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: OVERLAY.dashed,
  },
  corner: {
    position: "absolute",
    width: 40,
    height: 40,
    borderColor: OVERLAY.accent,
  },
  topLeft: {
    top: -2,
    left: -2,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderTopLeftRadius: radii.lg,
  },
  topRight: {
    top: -2,
    right: -2,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderTopRightRadius: radii.lg,
  },
  bottomLeft: {
    bottom: -2,
    left: -2,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderBottomLeftRadius: radii.lg,
  },
  bottomRight: {
    bottom: -2,
    right: -2,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderBottomRightRadius: radii.lg,
  },
  scheme: {
    ...typography.mono,
    fontSize: 11,
    color: OVERLAY.accentSoft,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: OVERLAY.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs + 2,
    borderRadius: radii.full,
  },
  pillText: {
    ...typography.caption,
    color: OVERLAY.text,
    textAlign: "center",
  },
  bottom: {
    position: "absolute",
    left: spacing.xl,
    right: spacing.xl,
    bottom: spacing.xxl,
    alignItems: "center",
    gap: spacing.md,
  },
  card: {
    alignSelf: "stretch",
    gap: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: OVERLAY.card,
    padding: spacing.lg,
  },
  cardTitle: {
    ...typography.h3,
  },
  cardMessage: {
    ...typography.bodySm,
    color: OVERLAY.muted,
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
