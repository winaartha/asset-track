import { router } from "expo-router";
import { useState, type ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { CheckoutSimulatorModal } from "@/components/subscription/checkout-simulator-modal";
import { Badge } from "@/components/subscription/badge";
import { QuotaMeter } from "@/components/subscription/quota-meter";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  EntitlementLockBanner,
  ErrorState,
  LoadingState,
} from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import {
  useCancelSubscription,
  useCheckout,
  useInvoiceList,
  useScheduleDowngrade,
  useSimulateCallback,
  useSubscriptionPlans,
  useSubscriptionState,
} from "@/hooks/use-subscription";
import type { InvoiceResponse, PlanResponse } from "@/lib/api";
import { getErrorMessage } from "@/lib/error-message";
import { canManageSubscription } from "@/lib/menu-access";
import type { Role } from "@/lib/session";
import {
  formatCurrency,
  formatDate,
  formatDateRange,
  invoiceBadge,
  nextPlanCode,
  periodSummary,
  planFeatures,
  planRelationship,
  statusBadge,
  tierBadge,
} from "@/lib/subscription-format";
import { useSession } from "@/store/auth";
import { radii, spacing, tabularNums, typography } from "@/theme/tokens";

/** Roles allowed to read invoices (`GET /subscriptions/invoices`). */
const INVOICE_READERS = new Set(["company_owner", "company_admin"]);

type PendingConfirm =
  | { kind: "downgrade"; planCode: string; planName: string }
  | { kind: "cancel" }
  | null;

/**
 * Subscription Management (module 04, task 3.2).
 *
 * Shows the active tier, quota meters, a three-tier comparison, the checkout
 * simulator, and the paginated invoice history. Owner-only mutations sit behind
 * `ConfirmDialog`; the backend still enforces every rule, so other roles get a
 * read-only screen with an explanation instead of hidden buttons.
 */
export default function SubscriptionScreen() {
  const session = useSession();

  if (!session) return null;

  return <SubscriptionManagement companyId={session.companyId} role={session.role} />;
}

function SubscriptionManagement({
  companyId,
  role,
}: {
  companyId: string | null;
  role: Role;
}) {
  const { colors } = useTheme();
  const hasCompanyScope = Boolean(companyId);
  const canManage = canManageSubscription(role);
  const canReadInvoices = INVOICE_READERS.has(role);

  const [actionError, setActionError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<PendingConfirm>(null);
  const [simulatorOpen, setSimulatorOpen] = useState(false);
  const [simulatorInvoice, setSimulatorInvoice] = useState<InvoiceResponse | null>(null);
  const [simulatorPlanName, setSimulatorPlanName] = useState("");

  const stateQuery = useSubscriptionState(companyId, hasCompanyScope);
  const plansQuery = useSubscriptionPlans(hasCompanyScope);
  const invoicesQuery = useInvoiceList(companyId, hasCompanyScope && canReadInvoices);

  const checkoutMutation = useCheckout();
  const simulateMutation = useSimulateCallback();
  const downgradeMutation = useScheduleDowngrade();
  const cancelMutation = useCancelSubscription();

  const state = stateQuery.data;
  const plans = plansQuery.data ?? [];
  const invoices = invoicesQuery.data?.pages.flatMap((page) => page.items) ?? [];

  const resetMessages = () => {
    setActionError(null);
    setSuccessMessage(null);
  };

  const handleUpgrade = (plan: PlanResponse) => {
    resetMessages();
    checkoutMutation.mutate(
      { plan_code: plan.code as "free" | "pro" | "enterprise" },
      {
        onSuccess: (result) => {
          setSimulatorInvoice(result.invoice);
          setSimulatorPlanName(plan.name);
          setSimulatorOpen(true);
        },
        onError: (error) => setActionError(getErrorMessage(error, "Checkout gagal dibuat.")),
      },
    );
  };

  const handleSimulate = (outcome: "success" | "failed") => {
    if (!simulatorInvoice) return;
    resetMessages();
    simulateMutation.mutate(
      { invoice_id: simulatorInvoice.id, outcome },
      {
        onSuccess: (result) => {
          setSimulatorOpen(false);
          setSimulatorInvoice(null);
          setSuccessMessage(
            result.applied
              ? outcome === "success"
                ? `Pembayaran paket ${simulatorPlanName} berhasil disimulasikan.`
                : "Pembayaran gagal disimulasikan. Paket aktif tidak berubah."
              : "Invoice ini sudah diproses sebelumnya.",
          );
        },
        onError: (error) =>
          setActionError(getErrorMessage(error, "Simulasi pembayaran gagal diproses.")),
      },
    );
  };

  const closeSimulator = () => {
    if (simulateMutation.isPending) return;
    setSimulatorOpen(false);
    setSimulatorInvoice(null);
  };

  const handleConfirm = () => {
    if (!confirm) return;
    resetMessages();

    if (confirm.kind === "cancel") {
      cancelMutation.mutate(undefined, {
        onSuccess: () => {
          setConfirm(null);
          setSuccessMessage("Perpanjangan dibatalkan. Paket tetap aktif sampai akhir periode.");
        },
        onError: (error) => setActionError(getErrorMessage(error, "Pembatalan gagal diproses.")),
      });
      return;
    }

    downgradeMutation.mutate(
      { plan_code: confirm.planCode as "free" | "pro" | "enterprise" },
      {
        onSuccess: () => {
          setConfirm(null);
          setSuccessMessage(
            `Downgrade ke ${confirm.planName} dijadwalkan pada akhir periode berjalan.`,
          );
        },
        onError: (error) => setActionError(getErrorMessage(error, "Downgrade gagal dijadwalkan.")),
      },
    );
  };

  let content: ReactNode;

  if (!hasCompanyScope) {
    content = (
      <EntitlementLockBanner
        tone="permission"
        title="Langganan Tidak Tersedia"
        message="Akun ini tidak terhubung ke perusahaan mana pun."
        actionLabel="Kembali"
        onAction={() => router.back()}
      />
    );
  } else if (stateQuery.isPending) {
    content = <LoadingState rows={4} label="Memuat status langganan" />;
  } else if (stateQuery.isError || !state) {
    content = (
      <ErrorState
        title="Status langganan gagal dimuat"
        message={getErrorMessage(
          stateQuery.error,
          "Paket aktif dan pemakaian kuota belum dapat ditampilkan.",
        )}
        onRetry={() => {
          void stateQuery.refetch();
          if (canReadInvoices) void invoicesQuery.refetch();
        }}
        retrying={stateQuery.isFetching || invoicesQuery.isFetching}
      />
    );
  } else {
    const tier = tierBadge(state.plan.code);
    const status = statusBadge(state.status, state.soft_locked);
    const primaryTarget = nextPlanCode(state.plan.code);
    const confirmLoading = cancelMutation.isPending || downgradeMutation.isPending;

    const confirmProps =
      confirm?.kind === "cancel"
        ? {
            title: "Batalkan Perpanjangan?",
            message:
              "Paket tetap aktif sampai akhir periode berjalan, lalu turun ke Free. Data yang melebihi kuota Free tidak dihapus, tetapi Soft Lock akan aktif.",
            confirmLabel: "Ya, Batalkan",
          }
        : confirm?.kind === "downgrade"
          ? {
              title: `Turunkan ke ${confirm.planName}?`,
              message:
                "Downgrade dijadwalkan pada akhir periode berjalan. Data yang melebihi kuota paket baru tetap tersimpan, tetapi pembuatan data baru dibatasi sampai kuota terpenuhi.",
              confirmLabel: "Ya, Jadwalkan",
            }
          : null;

    content = (
      <>
        <View
          style={[
            styles.card,
            styles.heroCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.heroHead}>
            <View style={styles.heroCopy}>
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                PAKET AKTIF
              </Text>
              <Text style={[typography.h1, { color: colors.textPrimary }]}>{state.plan.name}</Text>
              <Text style={[typography.h3, tabularNums, { color: colors.textSecondary }]}>
                {formatCurrency(state.plan.price_monthly, state.plan.currency)} / bulan
              </Text>
            </View>
            <View style={styles.badges}>
              <Badge label={tier.label} color={tier.color} bg={tier.bg} border={tier.border} />
              <Badge
                label={status.label}
                color={status.color}
                bg={status.bg}
                border={status.border}
              />
            </View>
          </View>

          <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
            {formatDateRange(state.current_period_start, state.current_period_end)}
          </Text>
          <Text style={[typography.bodySm, { color: colors.textPrimary }]}>
            {periodSummary(state, state.plan.name)}
          </Text>
        </View>

        {state.soft_locked ? (
          <EntitlementLockBanner
            title="Soft Lock Aktif"
            message="Perusahaan melebihi kuota paket aktif. Semua data lama tetap dapat dibaca, tetapi pembuatan kantor/aset/pengguna baru dibatasi sampai pemakaian kembali di bawah kuota."
          />
        ) : null}

        {actionError ? <Message tone="danger">{actionError}</Message> : null}
        {successMessage ? <Message tone="success">{successMessage}</Message> : null}

        <View style={styles.section}>
          <Text style={[typography.h3, { color: colors.textPrimary }]}>Pemakaian Kuota</Text>
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            {state.usage.map((quota) => (
              <QuotaMeter key={quota.resource} quota={quota} />
            ))}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={[typography.h3, { color: colors.textPrimary }]}>Bandingkan Paket</Text>
          <Text style={[typography.bodySm, { color: colors.textMuted }]}>
            Upgrade aktif seketika setelah pembayaran disimulasikan; downgrade berlaku pada akhir
            periode berjalan.
          </Text>

          {plansQuery.isPending ? (
            <LoadingState rows={2} label="Memuat daftar paket" />
          ) : plansQuery.isError || plans.length === 0 ? (
            <ErrorState
              title="Daftar paket gagal dimuat"
              message={getErrorMessage(plansQuery.error, "Perbandingan paket belum tersedia.")}
              onRetry={() => void plansQuery.refetch()}
              retrying={plansQuery.isFetching}
            />
          ) : (
            plans.map((plan) => (
              <PlanComparisonCard
                key={plan.id}
                plan={plan}
                currentCode={state.plan.code}
                primary={plan.code === primaryTarget}
                canManage={canManage}
                busy={checkoutMutation.isPending}
                onUpgrade={() => handleUpgrade(plan)}
                onDowngrade={() =>
                  setConfirm({ kind: "downgrade", planCode: plan.code, planName: plan.name })
                }
              />
            ))
          )}
        </View>

        <View style={styles.section}>
          <Text style={[typography.h3, { color: colors.textPrimary }]}>Kelola Langganan</Text>
          {canManage ? (
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
                Pembatalan menghentikan perpanjangan otomatis. Paket {state.plan.name} tetap aktif
                sampai {formatDate(state.current_period_end)}.
              </Text>
              <Button
                label="Batalkan Perpanjangan"
                onPress={() => setConfirm({ kind: "cancel" })}
                variant="danger"
                disabled={state.cancel_at_period_end || state.plan.code === "free"}
                accessibilityHint="Menjadwalkan penurunan ke paket Free pada akhir periode"
              />
              {state.cancel_at_period_end ? (
                <Text style={[typography.caption, { color: colors.textMuted }]}>
                  Perpanjangan sudah dibatalkan untuk periode ini.
                </Text>
              ) : null}
            </View>
          ) : (
            <EntitlementLockBanner
              tone="permission"
              title="Akses Baca Saja"
              message="Hanya Company Owner yang dapat melakukan upgrade, downgrade, atau pembatalan langganan."
            />
          )}
        </View>

        <View style={styles.section}>
          <Text style={[typography.h3, { color: colors.textPrimary }]}>Riwayat Invoice</Text>

          {!canReadInvoices ? (
            <EntitlementLockBanner
              tone="permission"
              title="Riwayat Invoice Terkunci"
              message="Riwayat tagihan hanya dapat dilihat oleh Company Owner dan Company Admin."
            />
          ) : invoicesQuery.isPending ? (
            <LoadingState rows={3} label="Memuat riwayat invoice" />
          ) : invoicesQuery.isError && invoices.length === 0 ? (
            <ErrorState
              title="Riwayat invoice gagal dimuat"
              message={getErrorMessage(invoicesQuery.error, "Tagihan belum dapat ditampilkan.")}
              onRetry={() => void invoicesQuery.refetch()}
              retrying={invoicesQuery.isFetching}
            />
          ) : invoices.length === 0 ? (
            <EmptyState
              icon="🧾"
              title="Belum ada invoice"
              description="Invoice akan muncul di sini setelah kamu memulai checkout upgrade paket."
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
                {invoices.map((invoice) => (
                  <InvoiceRow key={invoice.id} invoice={invoice} />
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
        </View>

        <CheckoutSimulatorModal
          visible={simulatorOpen}
          invoice={simulatorInvoice}
          planName={simulatorPlanName}
          loading={simulateMutation.isPending}
          error={actionError}
          onSimulateSuccess={() => handleSimulate("success")}
          onSimulateFailure={() => handleSimulate("failed")}
          onClose={closeSimulator}
        />

        <ConfirmDialog
          visible={confirm !== null}
          title={confirmProps?.title ?? ""}
          message={confirmProps?.message ?? ""}
          confirmLabel={confirmProps?.confirmLabel ?? "Ya, Lanjutkan"}
          loading={confirmLoading}
          onConfirm={handleConfirm}
          onCancel={() => {
            if (!confirmLoading) setConfirm(null);
          }}
        />
      </>
    );
  }

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.heading}>
        <Text style={[typography.h1, { color: colors.textPrimary }]}>Langganan</Text>
        <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
          Paket aktif, pemakaian kuota, dan riwayat tagihan perusahaan.
        </Text>
      </View>
      {content}
    </ScrollView>
  );
}

function Message({ tone, children }: { tone: "danger" | "success"; children: string }) {
  const { colors } = useTheme();
  const tones =
    tone === "danger"
      ? { fg: colors.danger, bg: colors.dangerBg, border: colors.dangerBorder }
      : { fg: colors.success, bg: colors.successBg, border: colors.successBorder };

  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[styles.message, { backgroundColor: tones.bg, borderColor: tones.border }]}
    >
      <Text style={[typography.bodySm, { color: tones.fg }]}>{children}</Text>
    </View>
  );
}

function PlanComparisonCard({
  plan,
  currentCode,
  primary,
  canManage,
  busy,
  onUpgrade,
  onDowngrade,
}: {
  plan: PlanResponse;
  currentCode: string;
  primary: boolean;
  canManage: boolean;
  busy: boolean;
  onUpgrade: () => void;
  onDowngrade: () => void;
}) {
  const { colors } = useTheme();
  const tier = tierBadge(plan.code);
  const relationship = planRelationship(currentCode, plan.code);
  const isCurrent = relationship === "current";

  return (
    <View
      style={[
        styles.card,
        styles.planCard,
        {
          backgroundColor: colors.surface,
          borderColor: isCurrent ? colors.primary : colors.border,
          borderWidth: isCurrent ? 2 : 1,
        },
      ]}
    >
      <View style={styles.planHead}>
        <View style={styles.planTitle}>
          <Text style={[typography.h3, { color: colors.textPrimary }]}>{plan.name}</Text>
          <Badge label={tier.label} color={tier.color} bg={tier.bg} border={tier.border} />
        </View>
        <Text style={[typography.h3, tabularNums, { color: colors.textPrimary }]}>
          {formatCurrency(plan.price_monthly, plan.currency)}
          <Text style={[typography.caption, { color: colors.textMuted }]}> /bulan</Text>
        </Text>
      </View>

      {plan.description ? (
        <Text style={[typography.bodySm, { color: colors.textSecondary }]}>{plan.description}</Text>
      ) : null}

      <View style={styles.features}>
        {planFeatures(plan).map((feature) => (
          <Text
            key={feature.label}
            style={[
              typography.bodySm,
              { color: feature.included ? colors.textPrimary : colors.textMuted },
            ]}
          >
            {feature.included ? "✓" : "—"} {feature.label}
          </Text>
        ))}
      </View>

      {isCurrent ? (
        <Button label="Paket Aktif" onPress={() => undefined} variant="soft" disabled />
      ) : relationship === "upgrade" ? (
        <Button
          label={`Upgrade ke ${plan.name}`}
          onPress={onUpgrade}
          variant={primary ? "primary" : "outline"}
          disabled={!canManage || busy}
          loading={primary && busy}
          accessibilityHint={
            canManage
              ? "Membuat invoice lalu membuka checkout simulator"
              : "Hanya Company Owner yang dapat melakukan upgrade"
          }
        />
      ) : relationship === "downgrade" ? (
        <Button
          label={`Turunkan ke ${plan.name}`}
          onPress={onDowngrade}
          variant="outline"
          disabled={!canManage}
          accessibilityHint={
            canManage
              ? "Menjadwalkan downgrade pada akhir periode berjalan"
              : "Hanya Company Owner yang dapat melakukan downgrade"
          }
        />
      ) : null}
    </View>
  );
}

function InvoiceRow({ invoice }: { invoice: InvoiceResponse }) {
  const { colors } = useTheme();
  const badge = invoiceBadge(invoice.status);

  return (
    <View style={[styles.invoiceRow, { borderColor: colors.border }]}>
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
  content: {
    gap: spacing.lg,
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  heading: {
    gap: spacing.xs,
  },
  card: {
    gap: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
  },
  heroCard: {
    gap: spacing.sm,
  },
  heroHead: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  heroCopy: {
    flex: 1,
    gap: 2,
  },
  badges: {
    alignItems: "flex-end",
    gap: spacing.xs,
  },
  section: {
    gap: spacing.md,
  },
  message: {
    borderRadius: radii.sm,
    borderWidth: 1,
    padding: spacing.md,
  },
  planCard: {
    gap: spacing.sm,
  },
  planHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  planTitle: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  features: {
    gap: 2,
  },
  invoiceList: {
    paddingVertical: 0,
  },
  invoiceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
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
