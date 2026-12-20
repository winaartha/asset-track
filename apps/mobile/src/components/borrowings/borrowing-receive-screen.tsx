import {
  CameraView,
  useCameraPermissions,
  type BarcodeScanningResult,
} from "expo-camera";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { FormMessage } from "@/components/auth/form-message";
import {
  BorrowingPermissionState,
  BorrowingStateScreen,
} from "@/components/borrowings/borrowing-state-screen";
import {
  Button,
  ConfirmDialog,
  EntitlementLockBanner,
  ErrorState,
  LoadingState,
} from "@/components/ui";
import {
  useBorrowingDetail,
  useBorrowingWorkflow,
} from "@/hooks/use-borrowings";
import { useTheme } from "@/hooks/use-theme";
import type { BorrowingDetailResponse } from "@/lib/api";
import { ApiError } from "@/lib/api-error";
import {
  availableBorrowingActions,
  borrowingErrorText,
  classifyReceiveScan,
  confirmReceiveCopy,
  handoverItems,
  scannedAssetId,
} from "@/lib/borrowing-format";
import { getErrorMessage } from "@/lib/error-message";
import type { Session } from "@/lib/session";
import { useSession } from "@/store/auth";
import {
  fontFamilies,
  radii,
  spacing,
  tabularNums,
  typography,
} from "@/theme/tokens";

/**
 * Same always-dark scanner palette as the module 06 QR scanner.
 */
const OVERLAY = {
  scrim: "rgba(15, 23, 42, 0.45)",
  text: "#F8FAFC",
  accent: "#3B82F6",
  dashed: "rgba(148, 163, 184, 0.45)",
  pill: "rgba(255, 255, 255, 0.12)",
} as const;

const RETICLE_SIZE = 200;
type ScanFeedback = { tone: "success" | "info" | "error"; message: string };

/**
 * Confirm Receive via QR (module 08, task 3.3).
 *
 * The borrower office scans each asset label; every scan is matched on the
 * device against the items awaiting handover (no API call per scan). Once
 * done, `confirm-receive` is sent with `scanned_asset_ids` so the API can
 * record which assets were physically verified.
 */
export function BorrowingReceiveScreen({
  borrowingId,
}: {
  borrowingId?: string;
}) {
  const session = useSession();
  if (!session) return null;

  if (!session.companyId || !borrowingId) {
    return (
      <BorrowingPermissionState
        title="Peminjaman Tidak Ditemukan"
        message="Pemindai penerimaan membutuhkan peminjaman yang valid."
      />
    );
  }

  return <ReceiveLoader session={session} borrowingId={borrowingId} />;
}

function ReceiveLoader({
  session,
  borrowingId,
}: {
  session: Session;
  borrowingId: string;
}) {
  const detailQuery = useBorrowingDetail(session.companyId, borrowingId);

  if (detailQuery.isPending) {
    return (
      <BorrowingStateScreen>
        <LoadingState rows={4} label="Memuat data serah terima" />
      </BorrowingStateScreen>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <BorrowingStateScreen>
        <ErrorState
          title="Gagal Memuat Peminjaman"
          message={getErrorMessage(
            detailQuery.error,
            "Detail peminjaman gagal dimuat.",
          )}
          onRetry={() => void detailQuery.refetch()}
          retrying={detailQuery.isRefetching}
        />
      </BorrowingStateScreen>
    );
  }

  const actions = availableBorrowingActions(
    { role: session.role, officeId: session.officeId },
    detailQuery.data,
  );

  if (!actions.confirmReceive) {
    return (
      <BorrowingPermissionState
        title="Penerimaan Tidak Tersedia"
        message="Penerimaan hanya dapat dikonfirmasi oleh kantor peminjam saat aset berstatus Ready for Handover."
      />
    );
  }

  return <ReceiveScanner session={session} detail={detailQuery.data} />;
}

function ReceiveScanner({
  session,
  detail,
}: {
  session: Session;
  detail: BorrowingDetailResponse;
}) {
  const { colors } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const workflow = useBorrowingWorkflow(session.companyId, detail.id);

  const expected = useMemo(() => handoverItems(detail.items), [detail.items]);
  const expectedIds = useMemo(
    () => expected.map((item) => item.asset_id),
    [expected],
  );

  const [scannedIds, setScannedIds] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<ScanFeedback | null>(null);
  const [focused, setFocused] = useState(true);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Camera callbacks fire several times per second for one label; only a
  // different code (or the same one after a pause) is processed again.
  const lastScan = useRef<{ data: string; at: number } | null>(null);

  // Mirrors `scannedIds` synchronously for the burst of camera callbacks.
  const scannedRef = useRef<string[]>([]);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  const handleBarcode = useCallback(
    ({ data }: BarcodeScanningResult) => {
      const now = Date.now();
      const last = lastScan.current;

      if (last && last.data === data && now - last.at < 2500) return;
      lastScan.current = { data, at: now };

      const assetId = scannedAssetId(data);
      if (!assetId) {
        setFeedback({
          tone: "error",
          message: "Kode ini bukan label QR aset AssetTrack.",
        });
        return;
      }

      const current = scannedRef.current;
      const outcome = classifyReceiveScan(expectedIds, current, assetId);
      const name =
        expected.find((entry) => entry.asset_id.toLowerCase() === assetId)
          ?.asset_name ?? "Aset";

      if (outcome === "unexpected") {
        setFeedback({
          tone: "error",
          message: "Aset ini tidak termasuk dalam peminjaman ini.",
        });
        return;
      }

      if (outcome === "duplicate") {
        setFeedback({ tone: "info", message: `${name} sudah dipindai.` });
        return;
      }

      const next = [...current, assetId];
      scannedRef.current = next;
      setScannedIds(next);
      setFeedback({ tone: "success", message: `${name} cocok.` });
    },
    [expected, expectedIds],
  );

  const scannedSet = useMemo(() => new Set(scannedIds), [scannedIds]);
  const allScanned =
    scannedIds.length === expected.length && expected.length > 0;
  const copy = confirmReceiveCopy(detail, scannedIds.length);

  const confirm = async () => {
    setSubmitError(null);

    try {
      await workflow.confirmReceive.mutateAsync({
        scanned_asset_ids: scannedIds,
      });

      setConfirmOpen(false);
      router.back();
    } catch (error) {
      setConfirmOpen(false);
      const mapped =
        error instanceof ApiError ? borrowingErrorText(error) : null;
      setSubmitError(
        mapped ??
          getErrorMessage(error, "Konfirmasi penerimaan gagal diproses."),
      );
    }
  };

  if (!permission) {
    return (
      <View style={[styles.camera, styles.centered]}>
        <ActivityIndicator
          color={OVERLAY.text}
          accessibilityLabel="Memeriksa izin kamera"
        />
      </View>
    );
  }

  if (!permission.granted) {
    const canAsk = permission.canAskAgain;
    return (
      <BorrowingStateScreen>
        <EntitlementLockBanner
          tone="permission"
          icon="📷"
          title="Izin Kamera Diperlukan"
          message={
            canAsk
              ? "Kamera hanya dipakai untuk membaca label QR aset saat serah terima. Gambar tidak disimpan maupun dikirim."
              : "Akses kamera ditolak. Aktifkan izin kamera di Pengaturan, atau kembali dan pilih Terima Tanpa Scan."
          }
          actionLabel={canAsk ? "Izinkan Kamera" : "Buka Pengaturan"}
          onAction={() => {
            if (canAsk) void requestPermission();
            else void Linking.openSettings();
          }}
        />
        <Button
          label="Kembali"
          variant="outline"
          onPress={() => router.back()}
        />
      </BorrowingStateScreen>
    );
  }

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={styles.camera}>
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          active={focused && !confirmOpen}
          barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
          onBarcodeScanned={allScanned ? undefined : handleBarcode}
          accessibilityLabel="Tampilan kamera pemindai serah terima"
        />
        <View style={styles.overlay} pointerEvents="none">
          <View style={styles.reticle} />
          <View style={styles.pill} accessibilityLiveRegion="polite">
            <Text style={[styles.pillText, tabularNums]}>
              {scannedIds.length}/{expected.length} aset cocok
            </Text>
          </View>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.panel}>
        {feedback ? (
          <FormMessage tone={feedback.tone} message={feedback.message} />
        ) : (
          <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
            Pindai label QR setiap aset yang diterima dari{" "}
            {detail.source_office_name}.
          </Text>
        )}

        <View style={styles.list}>
          {expected.map((item) => {
            const done = scannedSet.has(item.asset_id.toLowerCase());
            return (
              <View
                key={item.id}
                style={[
                  styles.row,
                  {
                    borderColor: done ? colors.success : colors.border,
                    backgroundColor: done ? colors.successBg : colors.surface,
                  },
                ]}
                accessibilityLabel={`${item.asset_name}, ${done ? "sudah dipindai" : "belum dipindai"}`}
              >
                <Text
                  style={[
                    styles.mark,
                    { color: done ? colors.success : colors.textMuted },
                  ]}
                >
                  {done ? "✓" : "○"}
                </Text>
                <View style={styles.rowBody}>
                  <Text
                    style={[
                      typography.bodySm,
                      styles.strong,
                      { color: colors.textPrimary },
                    ]}
                  >
                    {item.asset_name}
                  </Text>
                  <Text style={[typography.mono, { color: colors.textMuted }]}>
                    {item.asset_code}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>

        {submitError ? <FormMessage message={submitError} /> : null}

        <Button
          label={`Konfirmasi Penerimaan (${scannedIds.length}/${expected.length})`}
          onPress={() => setConfirmOpen(true)}
          disabled={scannedIds.length === 0}
          loading={workflow.confirmReceive.isPending}
          fullWidth
        />
      </ScrollView>

      <ConfirmDialog
        visible={confirmOpen}
        title={copy.title}
        message={copy.message}
        confirmLabel={copy.confirmLabel}
        destructive={copy.destructive}
        loading={workflow.confirmReceive.isPending}
        onConfirm={() => void confirm()}
        onCancel={() => setConfirmOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  camera: {
    height: 280,
    backgroundColor: "#0F172A",
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
    backgroundColor: OVERLAY.scrim,
  },
  reticle: {
    width: RETICLE_SIZE,
    height: RETICLE_SIZE * 0.7,
    borderRadius: radii.lg,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: OVERLAY.dashed,
  },
  pill: {
    backgroundColor: OVERLAY.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs + 2,
    borderRadius: radii.full,
  },
  pillText: {
    ...typography.caption,
    color: OVERLAY.text,
  },
  panel: {
    gap: spacing.md,
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  list: {
    gap: spacing.sm,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.sm,
    borderWidth: 1,
  },
  mark: {
    width: 20,
    textAlign: "center",
    fontSize: 16,
    fontFamily: fontFamilies.bodyBold,
  },
  rowBody: {
    flex: 1,
    gap: 2,
  },
  strong: {
    fontFamily: fontFamilies.bodySemi,
  },
});
