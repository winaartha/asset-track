import { router } from "expo-router";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";

import { Badge } from "@/components/subscription/badge";
import {
  Button,
  EmptyState,
  EntitlementLockBanner,
  ErrorState,
  LoadingState,
} from "@/components/ui";
import { useInvoiceList } from "@/hooks/use-subscription";
import { useTheme } from "@/hooks/use-theme";
import type { InvoiceResponse } from "@/lib/api";
import { getErrorMessage } from "@/lib/error-message";
import type { Role } from "@/lib/session";
import { formatCurrency, formatDate, invoiceBadge } from "@/lib/subscription-format";
import { useSession } from "@/store/auth";
import { radii, spacing, tabularNums, typography } from "@/theme/tokens";

/** Roles allowed to read invoices (`GET /subscriptions/invoices`). */
const INVOICE_READERS = new Set<Role>(["company_owner", "company_admin"]);

export default function InvoicesScreen() {
  const session = useSession();

  if (!session) return null;

  return <InvoiceHistory companyId={session.companyId} role={session.role} />;
}

function InvoiceHistory({
  companyId,
  role,
}: {
  companyId: string | null;
  role: Role;
}) {
  const { colors } = useTheme();
  const canReadInvoices = Boolean(companyId) && INVOICE_READERS.has(role);
  const invoicesQuery = useInvoiceList(companyId, canReadInvoices);
  const invoices = invoicesQuery.data?.pages.flatMap((page) => page.items) ?? [];

  if (!companyId) {
    return (
      <View style={[styles.fallback, { backgroundColor: colors.background }]}>
        <EntitlementLockBanner
          tone="permission"
          title="Riwayat Invoice Tidak Tersedia"
          message="Akun ini tidak terhubung ke perusahaan mana pun."
          actionLabel="Kembali"
          onAction={() => router.back()}
        />
      </View>
    );
  }

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        canReadInvoices ? (
          <RefreshControl
            refreshing={invoicesQuery.isRefetching && !invoicesQuery.isFetchingNextPage}
            onRefresh={() => void invoicesQuery.refetch()}
            tintColor={colors.primary}
          />
        ) : undefined
      }
    >
      <View style={styles.heading}>
        <Text style={[typography.h1, { color: colors.textPrimary }]}>Riwayat Invoice</Text>
        <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
          Daftar tagihan dan status pembayaran langganan perusahaan.
        </Text>
      </View>

      {!canReadInvoices ? (
        <EntitlementLockBanner
          tone="permission"
          title="Riwayat Invoice Terkunci"
          message="Hanya Company Owner dan Company Admin yang bisa melihat riwayat tagihan."
        />
      ) : invoicesQuery.isPending ? (
        <LoadingState rows={4} label="Memuat riwayat invoice" />
      ) : invoicesQuery.isError && invoices.length === 0 ? (
        <ErrorState
          title="Riwayat invoice gagal dimuat"
          message={getErrorMessage(invoicesQuery.error, "Tagihan belum dapat ditampilkan.")}
          onRetry={() => void invoicesQuery.refetch()}
          retrying={invoicesQuery.isFetching}
        />
      ) : invoices.length === 0 ? (
        <EmptyState
          icon="receipt-outline"
          title="Belum ada invoice"
          description="Invoice muncul setelah Anda checkout upgrade paket."
        />
      ) : (
        <>
          <View
            style={[
              styles.card,
              styles.invoiceList,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            {invoices.map((invoice, index) => (
              <InvoiceRow
                key={invoice.id}
                invoice={invoice}
                isLast={index === invoices.length - 1}
              />
            ))}
          </View>
          {invoicesQuery.hasNextPage ? (
            <Button
              label={invoicesQuery.isFetchingNextPage ? "Memuat…" : "Muat Lebih Banyak"}
              onPress={() => void invoicesQuery.fetchNextPage()}
              variant="outline"
              loading={invoicesQuery.isFetchingNextPage}
              disabled={invoicesQuery.isFetchingNextPage}
            />
          ) : null}
        </>
      )}
    </ScrollView>
  );
}

function InvoiceRow({ invoice, isLast }: { invoice: InvoiceResponse; isLast: boolean }) {
  const { colors } = useTheme();
  const badge = invoiceBadge(invoice.status);

  return (
    <View
      style={[
        styles.invoiceRow,
        !isLast && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
      ]}
    >
      <View style={styles.invoiceCopy}>
        <Text style={[typography.bodySm, { color: colors.textPrimary }]}>
          Paket {invoice.plan_code}
        </Text>
        <Text style={[typography.caption, { color: colors.textMuted }]}>
          {formatDate(invoice.paid_at ?? invoice.created_at)}
          {invoice.external_reference ? ` • ${invoice.external_reference}` : ""}
        </Text>
      </View>
      <View style={styles.invoiceAmount}>
        <Text style={[typography.bodySm, tabularNums, { color: colors.textPrimary }]}>
          {formatCurrency(invoice.amount, invoice.currency)}
        </Text>
        <Badge label={badge.label} color={badge.color} bg={badge.bg} border={badge.border} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: {
    flex: 1,
    padding: spacing.lg,
  },
  content: {
    gap: spacing.lg,
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  heading: {
    gap: spacing.xs,
  },
  card: {
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
  },
  invoiceList: {
    paddingVertical: 0,
  },
  invoiceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  invoiceCopy: {
    flex: 1,
    gap: 2,
  },
  invoiceAmount: {
    alignItems: "flex-end",
    gap: spacing.xs,
  },
});
