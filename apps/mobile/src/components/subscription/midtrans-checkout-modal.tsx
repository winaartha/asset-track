import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Badge } from "@/components/subscription/badge";
import { Button } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import type { CheckoutSessionResponse, InvoiceResponse } from "@/lib/api";
import { formatCurrency, invoiceBadge } from "@/lib/subscription-format";
import { radii, spacing, tabularNums, typography } from "@/theme/tokens";

type Props = {
  visible: boolean;
  invoice: InvoiceResponse | null;
  checkout: CheckoutSessionResponse | null;
  planName: string;
  openingBrowser: boolean;
  syncing: boolean;
  onOpenCheckout: () => void;
  onSyncStatus: () => void;
  onClose: () => void;
};

/** Midtrans Sandbox Snap checkout modal: launches in-app browser and syncs payment status. */
export function MidtransCheckoutModal({
  visible,
  invoice,
  checkout,
  planName,
  openingBrowser,
  syncing,
  onOpenCheckout,
  onSyncStatus,
  onClose,
}: Props) {
  const { colors } = useTheme();
  const badge = invoiceBadge(invoice?.status ?? "pending");
  const busy = openingBrowser || syncing;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={busy ? undefined : onClose}
    >
      <View style={[styles.overlay, { backgroundColor: colors.overlay }]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={busy ? undefined : onClose}
          accessibilityRole="button"
          accessibilityLabel="Tutup pembayaran Midtrans"
        />

        <View
          testID="midtrans-checkout-modal"
          accessibilityViewIsModal
          style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            <Text style={[typography.h2, { color: colors.textPrimary }]}>
              Pembayaran Midtrans Sandbox
            </Text>
            <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
              Selesaikan simulasi pembayaran melalui Midtrans Snap, lalu periksa status untuk
              mengaktifkan paket baru.
            </Text>

            <View
              style={[
                styles.invoice,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
              ]}
            >
              <View style={styles.row}>
                <Text style={[typography.bodySm, { color: colors.textSecondary }]}>Paket</Text>
                <Text style={[typography.bodySm, { color: colors.textPrimary }]}>{planName}</Text>
              </View>
              <View style={styles.row}>
                <Text style={[typography.bodySm, { color: colors.textSecondary }]}>Tagihan</Text>
                <Text style={[typography.h2, tabularNums, { color: colors.textPrimary }]}>
                  {invoice ? formatCurrency(invoice.amount, invoice.currency) : "-"}
                </Text>
              </View>
              <View style={styles.row}>
                <Text style={[typography.bodySm, { color: colors.textSecondary }]}>Status</Text>
                <Badge label={badge.label} color={badge.color} bg={badge.bg} border={badge.border} />
              </View>
              {checkout?.external_reference ? (
                <Text style={[typography.mono, { color: colors.textMuted }]} numberOfLines={1}>
                  {checkout.external_reference}
                </Text>
              ) : null}
            </View>

            <View style={styles.steps}>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                1. Ketuk Buka Pembayaran Midtrans untuk memilih metode (VA, QRIS, GoPay, atau Kartu
                Kredit Sandbox).
              </Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                2. Jika memakai VA atau QRIS, selesaikan simulasi di simulator.sandbox.midtrans.com.
              </Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                3. Setelah selesai, kembali ke aplikasi dan ketuk Periksa Status Pembayaran.
              </Text>
            </View>

            <View style={styles.actions}>
              <Button
                label="Buka Pembayaran Midtrans"
                onPress={onOpenCheckout}
                loading={openingBrowser}
                disabled={syncing || !checkout?.checkout_url}
                fullWidth
                accessibilityHint="Membuka halaman Midtrans Snap Sandbox di browser dalam aplikasi"
              />
              <Button
                label="Periksa Status Pembayaran"
                onPress={onSyncStatus}
                variant="outline"
                loading={syncing}
                disabled={openingBrowser || !invoice}
                fullWidth
                accessibilityHint="Memeriksa status transaksi terbaru dari Midtrans dan memperbarui paket"
              />
              <Button
                label="Tutup"
                onPress={onClose}
                variant="ghost"
                disabled={busy}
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
  steps: {
    gap: spacing.xs,
  },
  actions: {
    gap: spacing.sm,
  },
});
