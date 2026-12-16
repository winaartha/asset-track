import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Badge } from "@/components/subscription/badge";
import { Button } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import type { InvoiceResponse } from "@/lib/api";
import { formatCurrency, invoiceBadge } from "@/lib/subscription-format";
import { radii, spacing, tabularNums, typography } from "@/theme/tokens";

type Props = {
  visible: boolean;
  invoice: InvoiceResponse | null;
  planName: string;
  /** A callback simulation is in flight: both outcomes are disabled. */
  loading: boolean;
  error: string | null;
  onSimulateSuccess: () => void;
  onSimulateFailure: () => void;
  onClose: () => void;
};

/**
 * Checkout Simulator (module 04, task 3.2).
 *
 * The pending invoice is the only thing a real provider would return, so the
 * modal shows its amount/status and lets the owner fire the success or failed
 * callback. Exactly one primary CTA ("Simulasikan Bayar Sukses"); the failure
 * path is an outline button and closing is ghost.
 */
export function CheckoutSimulatorModal({
  visible,
  invoice,
  planName,
  loading,
  error,
  onSimulateSuccess,
  onSimulateFailure,
  onClose,
}: Props) {
  const { colors } = useTheme();
  const badge = invoiceBadge(invoice?.status ?? "pending");

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={[styles.overlay, { backgroundColor: colors.overlay }]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={loading ? undefined : onClose}
          accessibilityRole="button"
          accessibilityLabel="Tutup checkout simulator"
        />

        <View
          testID="checkout-simulator"
          accessibilityViewIsModal
          style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            <Text style={[typography.h2, { color: colors.textPrimary }]}>Checkout Simulator</Text>
            <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
              Simulasi pembayaran memakai state machine billing yang sama dengan webhook
              gateway nyata, jadi hasilnya identik dengan pembayaran sungguhan.
            </Text>

            <View
              style={[styles.invoice, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}
            >
              <View style={styles.row}>
                <Text style={[typography.bodySm, { color: colors.textSecondary }]}>Paket</Text>
                <Text style={[typography.bodySm, { color: colors.textPrimary }]}>{planName}</Text>
              </View>
              <View style={styles.row}>
                <Text style={[typography.bodySm, { color: colors.textSecondary }]}>Tagihan</Text>
                <Text style={[typography.h2, tabularNums, { color: colors.textPrimary }]}>
                  {invoice ? formatCurrency(invoice.amount, invoice.currency) : "—"}
                </Text>
              </View>
              <View style={styles.row}>
                <Text style={[typography.bodySm, { color: colors.textSecondary }]}>Status</Text>
                <Badge label={badge.label} color={badge.color} bg={badge.bg} border={badge.border} />
              </View>
              {invoice?.external_reference ? (
                <Text style={[typography.mono, { color: colors.textMuted }]} numberOfLines={1}>
                  {invoice.external_reference}
                </Text>
              ) : null}
            </View>

            {error ? (
              <Text
                accessibilityRole="alert"
                accessibilityLiveRegion="assertive"
                style={[typography.bodySm, { color: colors.danger }]}
              >
                {error}
              </Text>
            ) : null}

            <View style={styles.actions}>
              <Button
                label="Simulasikan Bayar Sukses"
                onPress={onSimulateSuccess}
                loading={loading}
                fullWidth
                accessibilityHint="Menandai invoice lunas dan mengaktifkan paket baru"
              />
              <Button
                label="Simulasikan Bayar Gagal"
                onPress={onSimulateFailure}
                variant="outline"
                disabled={loading}
                fullWidth
                accessibilityHint="Menandai invoice gagal tanpa mengubah paket aktif"
              />
              <Button
                label="Tutup"
                onPress={onClose}
                variant="ghost"
                disabled={loading}
                fullWidth
              />
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
  },
  card: {
    width: "100%",
    maxWidth: 480,
    maxHeight: "90%",
    borderRadius: radii.lg,
    borderWidth: 1,
    overflow: "hidden",
  },
  content: {
    gap: spacing.md,
    padding: spacing.lg,
  },
  invoice: {
    gap: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  actions: {
    gap: spacing.sm,
  },
});
