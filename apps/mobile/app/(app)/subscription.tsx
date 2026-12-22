import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { CheckoutSimulatorModal } from "@/components/subscription/checkout-simulator-modal";
import { MidtransCheckoutModal } from "@/components/subscription/midtrans-checkout-modal";
import { Badge } from "@/components/subscription/badge";
import { QuotaMeter } from "@/components/subscription/quota-meter";
import {
  Button,
  ConfirmDialog,
  EntitlementLockBanner,
  ErrorState,
  LoadingState,
} from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import {
  useCancelSubscription,
  useCheckout,
  useScheduleDowngrade,
  useSimulateCallback,
  useSubscriptionPlans,
  useSubscriptionState,
  useSyncInvoicePayment,
} from "@/hooks/use-subscription";
import type { CheckoutSessionResponse, InvoiceResponse, PlanResponse } from "@/lib/api";
import { getErrorMessage } from "@/lib/error-message";
import { canManageSubscription } from "@/lib/menu-access";
import type { Role } from "@/lib/session";
import {
  formatCurrency,
  formatDate,
  formatDateRange,
  nextPlanCode,
  periodSummary,
  planFeatures,
  planRelationship,
  resolveCheckoutFlow,
  statusBadge,
  tierBadge,
} from "@/lib/subscription-format";
import { useSession } from "@/store/auth";
import { toast } from "@/store/toast";
import { radii, spacing, tabularNums, typography } from "@/theme/tokens";

/** Roles allowed to read invoices (`GET /subscriptions/invoices`). */
const INVOICE_READERS = new Set(["company_owner", "company_admin"]);

type PendingConfirm =
  | { kind: "downgrade"; planCode: string; planName: string }
  | { kind: "cancel" }
  | null;

/** The backend enforces every rule, so non-owners get a read-only screen with an explanation. */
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

  const [confirm, setConfirm] = useState<PendingConfirm>(null);
  const [simulatorOpen, setSimulatorOpen] = useState(false);
  const [simulatorInvoice, setSimulatorInvoice] = useState<InvoiceResponse | null>(null);
  const [simulatorPlanName, setSimulatorPlanName] = useState("");
  const [midtransSession, setMidtransSession] = useState<{
    invoice: InvoiceResponse;
    checkout: CheckoutSessionResponse;
    planName: string;
  } | null>(null);
  const [openingMidtrans, setOpeningMidtrans] = useState(false);

  const stateQuery = useSubscriptionState(companyId, hasCompanyScope);
  const plansQuery = useSubscriptionPlans(hasCompanyScope);

  const checkoutMutation = useCheckout();
  const simulateMutation = useSimulateCallback();
  const syncPaymentMutation = useSyncInvoicePayment();
  const downgradeMutation = useScheduleDowngrade();
  const cancelMutation = useCancelSubscription();

  const state = stateQuery.data;
  const plans = plansQuery.data ?? [];

  const handleUpgrade = (plan: PlanResponse) => {
    checkoutMutation.mutate(
      { plan_code: plan.code as "free" | "pro" | "enterprise" },
      {
        onSuccess: (result) => {
          if (resolveCheckoutFlow(result.checkout.provider) === "midtrans") {
            setMidtransSession({
              invoice: result.invoice,
              checkout: result.checkout,
              planName: plan.name,
            });
            return;
          }
          setSimulatorInvoice(result.invoice);
          setSimulatorPlanName(plan.name);
          setSimulatorOpen(true);
        },
      },
    );
  };

  const handleSyncMidtrans = () => {
    if (!midtransSession || syncPaymentMutation.isPending) return;
    const activePlanName = midtransSession.planName;
    syncPaymentMutation.mutate(midtransSession.invoice.id, {
      onSuccess: (result) => {
        if (result.invoice.status === "paid") {
          setMidtransSession(null);
          toast.success(`Pembayaran paket ${activePlanName} berhasil. Paket baru kini aktif.`);
          return;
        }
        if (result.invoice.status === "failed") {
          setMidtransSession(null);
          toast.info("Pembayaran gagal atau kedaluwarsa. Paket aktif tidak berubah.");
          return;
        }
        setMidtransSession((prev) =>
          prev ? { ...prev, invoice: result.invoice } : null,
        );
        toast.info("Pembayaran masih menunggu konfirmasi di Midtrans.");
      },
    });
  };

  const handleOpenMidtransCheckout = async () => {
    if (!midtransSession?.checkout.checkout_url || openingMidtrans) return;
    setOpeningMidtrans(true);
    try {
      await WebBrowser.openBrowserAsync(midtransSession.checkout.checkout_url);
    } catch {
      toast.error("Halaman pembayaran Midtrans gagal dibuka.");
      return;
    } finally {
      setOpeningMidtrans(false);
    }
    handleSyncMidtrans();
  };

  const closeMidtransModal = () => {
    if (openingMidtrans || syncPaymentMutation.isPending) return;
    setMidtransSession(null);
  };

  const handleSimulate = (outcome: "success" | "failed") => {
    if (!simulatorInvoice) return;
    simulateMutation.mutate(
      { invoice_id: simulatorInvoice.id, outcome },
      {
        onSuccess: (result) => {
          setSimulatorOpen(false);
          setSimulatorInvoice(null);
          if (!result.applied) {
            toast.info("Invoice ini sudah diproses sebelumnya.");
            return;
          }
          if (outcome === "success") {
            toast.success(
              `Pembayaran paket ${simulatorPlanName} berhasil disimulasikan.`,
            );
          } else {
            toast.info(
              "Pembayaran gagal disimulasikan. Paket aktif tidak berubah.",
            );
          }
        },
        onError: () => {
          // Close the native modal so the global error toast is visible.
          setSimulatorOpen(false);
          setSimulatorInvoice(null);
        },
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

    if (confirm.kind === "cancel") {
      cancelMutation.mutate(undefined, {
        onSettled: () => setConfirm(null),
      });
      return;
    }

    downgradeMutation.mutate(
      { plan_code: confirm.planCode as "free" | "pro" | "enterprise" },
      {
        onSettled: () => setConfirm(null),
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
        }}
        retrying={stateQuery.isFetching}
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
              "Berlaku sampai akhir periode, lalu turun ke Free. Data di atas kuota tetap ada, tapi Soft Lock aktif.",
            confirmLabel: "Ya, Batalkan",
          }
        : confirm?.kind === "downgrade"
          ? {
              title: `Turunkan ke ${confirm.planName}?`,
              message:
                "Downgrade berlaku di akhir periode. Data lama tetap ada; penambahan data dikunci jika melebihi kuota.",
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
            message="Pemakaian melebihi kuota. Data lama tetap bisa dibaca, tapi penambahan kantor, aset, dan pengguna dikunci."
          />
        ) : null}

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
            Upgrade aktif setelah pembayaran; downgrade berlaku di akhir periode.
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
              message="Hanya Company Owner yang bisa upgrade, downgrade, atau membatalkan langganan."
            />
          )}
        </View>

        <View style={styles.section}>
          <Text style={[typography.h3, { color: colors.textPrimary }]}>Riwayat Invoice</Text>

          {!canReadInvoices ? (
            <EntitlementLockBanner
              tone="permission"
              title="Riwayat Invoice Terkunci"
              message="Hanya Company Owner dan Company Admin yang bisa melihat riwayat tagihan."
            />
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Buka Riwayat Invoice"
              onPress={() => router.push("/(app)/invoices")}
              style={({ pressed }) => [
                styles.navCard,
                {
                  backgroundColor: pressed ? colors.surfaceAlt : colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <View style={[styles.navIcon, { backgroundColor: colors.primarySoft }]}>
                <Ionicons name="receipt-outline" size={20} color={colors.primary} />
              </View>
              <View style={styles.navCopy}>
                <Text style={[typography.body, { color: colors.textPrimary }]}>
                  Riwayat Invoice
                </Text>
                <Text style={[typography.caption, { color: colors.textMuted }]}>
                  Lihat daftar tagihan dan status pembayaran perusahaan
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </Pressable>
          )}
        </View>

        <CheckoutSimulatorModal
          visible={simulatorOpen}
          invoice={simulatorInvoice}
          planName={simulatorPlanName}
          loading={simulateMutation.isPending}
          onSimulateSuccess={() => handleSimulate("success")}
          onSimulateFailure={() => handleSimulate("failed")}
          onClose={closeSimulator}
        />

        <MidtransCheckoutModal
          visible={midtransSession !== null}
          invoice={midtransSession?.invoice ?? null}
          checkout={midtransSession?.checkout ?? null}
          planName={midtransSession?.planName ?? ""}
          openingBrowser={openingMidtrans}
          syncing={syncPaymentMutation.isPending}
          onOpenCheckout={() => void handleOpenMidtransCheckout()}
          onSyncStatus={handleSyncMidtrans}
          onClose={closeMidtransModal}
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
            <Ionicons
                      name={feature.included ? "checkmark" : "close"}
                      size={14}
                      color={feature.included ? colors.success : colors.textMuted}
                    />{" "}
                    {feature.label}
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
              ? "Membuat invoice lalu membuka halaman pembayaran"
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
  navCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
  },
  navIcon: {
    width: 40,
    height: 40,
    borderRadius: radii.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  navCopy: {
    flex: 1,
    gap: 2,
  },
});
