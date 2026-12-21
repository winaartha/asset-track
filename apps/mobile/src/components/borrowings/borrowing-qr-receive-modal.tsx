import { Ionicons } from "@expo/vector-icons";
import {
  CameraView,
  useCameraPermissions,
  type BarcodeScanningResult,
} from "expo-camera";
import { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { Button, EntitlementLockBanner, TextField } from "@/components/ui";
import { useBottomInset } from "@/hooks/use-bottom-inset";
import { useTheme } from "@/hooks/use-theme";
import type { BorrowingItemResponse } from "@/lib/api";
import { parseAssetQrPayload } from "@/lib/qr-scan";
import {
  fontFamilies,
  fontSizes,
  radii,
  spacing,
  tabularNums,
  typography,
} from "@/theme/tokens";

type Props = {
  visible: boolean;
  items: readonly BorrowingItemResponse[];
  loading: boolean;
  onConfirm: (payload: { notes?: string; scanned_asset_ids?: string[] }) => void;
  onClose: () => void;
};

/** Confirm Receive modal. QR scanning reuses `parseAssetQrPayload`; confirming without a scan is allowed. */
export function BorrowingQrReceiveModal({
  visible,
  items,
  loading,
  onConfirm,
  onClose,
}: Props) {
  const { colors } = useTheme();
  const bottomInset = useBottomInset();
  const [permission, requestPermission] = useCameraPermissions();
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannedIds, setScannedIds] = useState<string[]>([]);
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const lastScanAt = useRef(0);

  const expectedItems = items.filter(
    (item) => item.status === "ready_for_handover",
  );
  const expectedAssetIds = new Set(expectedItems.map((item) => item.asset_id));

  const handleClose = () => {
    if (loading) return;
    setScannerOpen(false);
    setScanMessage(null);
    onClose();
  };

  const handleBarcode = useCallback(
    ({ data }: BarcodeScanningResult) => {
      const now = Date.now();
      if (now - lastScanAt.current < 1200) return;
      lastScanAt.current = now;

      const assetId = parseAssetQrPayload(data);
      if (!assetId) {
        setScanMessage("QR tidak dikenali sebagai label aset AssetTrack.");
        return;
      }
      if (!expectedAssetIds.has(assetId)) {
        setScanMessage(
          "Aset ini tidak ada di daftar serah terima permintaan ini.",
        );
        return;
      }

      setScannedIds((current) => {
        if (current.includes(assetId)) {
          setScanMessage("Aset ini sudah terpindai.");
          return current;
        }
        const matched = expectedItems.find((i) => i.asset_id === assetId);
        setScanMessage(
          `Terverifikasi: ${matched?.asset_name ?? matched?.asset_code ?? assetId}`,
        );
        return [...current, assetId];
      });
    },
    [expectedAssetIds, expectedItems],
  );

  const handleSubmit = () => {
    const trimmed = notes.trim();
    onConfirm({
      notes: trimmed || undefined,
      scanned_asset_ids: scannedIds.length > 0 ? scannedIds : undefined,
    });
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={handleClose}
    >
      <View style={[styles.overlay, { backgroundColor: colors.overlay }]}>
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              paddingBottom: bottomInset,
            },
          ]}
        >
          <View style={styles.sheetHeader}>
            <Text style={[typography.h2, { color: colors.textPrimary }]}>
              Konfirmasi Penerimaan Aset
            </Text>
            <Text
              style={[
                typography.caption,
                tabularNums,
                { color: colors.primary },
              ]}
            >
              Terverifikasi QR: {scannedIds.length}/{expectedItems.length}
            </Text>
          </View>

          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
              Pindai QR aset untuk verifikasi serah terima, atau langsung konfirmasi penerimaan.
            </Text>

            {scannerOpen ? (
              <View style={styles.scannerWrap}>
                {!permission ? (
                  <ActivityIndicator color={colors.primary} />
                ) : !permission.granted ? (
                  <EntitlementLockBanner
                    tone="permission"
                    icon="camera-outline"
                    title="Izin Kamera Diperlukan"
                    message={
                      permission.canAskAgain
                        ? "Izinkan kamera untuk memindai QR aset saat penerimaan."
                        : "Aktifkan izin kamera di Pengaturan perangkat."
                    }
                    actionLabel={
                      permission.canAskAgain ? "Izinkan Kamera" : "Buka Pengaturan"
                    }
                    onAction={() => {
                      if (permission.canAskAgain) void requestPermission();
                      else void Linking.openSettings();
                    }}
                  />
                ) : (
                  <View style={styles.cameraBox}>
                    <CameraView
                      style={StyleSheet.absoluteFill}
                      facing="back"
                      active={visible && scannerOpen}
                      barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
                      onBarcodeScanned={handleBarcode}
                    />
                    <View style={styles.cameraHint} pointerEvents="none">
                      <Text style={styles.cameraHintText}>
                        Arahkan kamera ke label QR aset
                      </Text>
                    </View>
                  </View>
                )}

                {scanMessage ? (
                  <Text
                    style={[typography.caption, { color: colors.info }]}
                    accessibilityLiveRegion="polite"
                  >
                    {scanMessage}
                  </Text>
                ) : null}

                <Button
                  label="Tutup Kamera QR"
                  variant="outline"
                  size="sm"
                  onPress={() => setScannerOpen(false)}
                />
              </View>
            ) : (
              <Button
                label="Pindai QR Aset (Opsional)"
                variant="outline"
                size="sm"
                onPress={() => {
                  setScanMessage(null);
                  setScannerOpen(true);
                }}
              />
            )}

            <View style={styles.itemList}>
              {expectedItems.map((item) => {
                const verified = scannedIds.includes(item.asset_id);
                return (
                  <View
                    key={item.id}
                    style={[
                      styles.itemRow,
                      {
                        backgroundColor: verified
                          ? colors.successBg
                          : colors.surfaceAlt,
                        borderColor: verified
                          ? colors.successBorder
                          : colors.border,
                      },
                    ]}
                  >
                    <View style={styles.itemCopy}>
                      <Text
                        style={[styles.itemName, { color: colors.textPrimary }]}
                      >
                        {item.asset_name}
                      </Text>
                      <Text
                        style={[typography.mono, { color: colors.textMuted }]}
                      >
                        {item.asset_code}
                      </Text>
                    </View>
                    <Text
                      style={[
                        typography.caption,
                        {
                          color: verified ? colors.success : colors.textMuted,
                        },
                      ]}
                    >
                      {verified ? (
                        <>
                          <Ionicons name="checkmark-circle" size={12} color={colors.success} /> QR cocok
                        </>
                      ) : (
                        "Belum dipindai"
                      )}
                    </Text>
                  </View>
                );
              })}
            </View>

            <TextField
              label="Catatan Penerimaan (Opsional)"
              value={notes}
              onChangeText={setNotes}
              placeholder="Contoh: Diterima lengkap bersama charger"
              multiline
              numberOfLines={2}
              textAlignVertical="top"
            />
          </ScrollView>

          <View style={styles.actions}>
            <Pressable
              onPress={handleClose}
              disabled={loading}
              style={styles.cancelWrap}
            >
              <Button
                label="Batal"
                variant="outline"
                size="sm"
                disabled={loading}
                onPress={handleClose}
              />
            </Pressable>
            <Button
              label="Konfirmasi Terima"
              size="sm"
              loading={loading}
              onPress={handleSubmit}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
  },
  sheet: {
    maxHeight: "88%",
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.lg,
    gap: spacing.md,
  },
  sheetHeader: {
    gap: 2,
  },
  body: {
    maxHeight: 440,
  },
  bodyContent: {
    gap: spacing.md,
    paddingBottom: spacing.sm,
  },
  scannerWrap: {
    gap: spacing.sm,
  },
  cameraBox: {
    height: 210,
    borderRadius: radii.md,
    overflow: "hidden",
    backgroundColor: "#0F172A",
    justifyContent: "flex-end",
  },
  cameraHint: {
    backgroundColor: "rgba(15, 23, 42, 0.65)",
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  cameraHintText: {
    ...typography.caption,
    color: "#F8FAFC",
    textAlign: "center",
  },
  itemList: {
    gap: spacing.xs,
  },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    borderRadius: radii.sm,
    borderWidth: 1,
    padding: spacing.sm,
  },
  itemCopy: {
    flex: 1,
    minWidth: 0,
  },
  itemName: {
    fontSize: fontSizes.bodySmPlus,
    fontWeight: "600",
    fontFamily: fontFamilies.bodySemi,
  },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: spacing.sm,
  },
  cancelWrap: {
    alignSelf: "center",
  },
});
