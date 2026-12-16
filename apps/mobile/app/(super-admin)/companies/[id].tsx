import { useLocalSearchParams } from "expo-router";
import { useState, type ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { Badge } from "@/components/subscription/badge";
import { QuotaMeter } from "@/components/subscription/quota-meter";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  EntitlementLockBanner,
  ErrorState,
  LoadingState,
  TextField,
} from "@/components/ui";
import { ChoiceChips } from "@/components/users/choice-chips";
import { useTheme } from "@/hooks/use-theme";
import {
  useCompanyDetail,
  useOverrideSubscription,
  useSimulateBilling,
  useUpdateCompanyStatus,
} from "@/hooks/use-super-admin";
import type { SuperAdminSubscriptionOverrideRequest } from "@/lib/api";
import { getErrorMessage } from "@/lib/error-message";
import {
  formatCurrency,
  formatDate,
  formatDateRange,
  invoiceBadge,
  periodSummary,
  statusBadge,
  tierBadge,
} from "@/lib/subscription-format";
import {
  BILLING_SIMULATION_ACTIONS,
  buildOverridePayload,
  companyStatusBadge,
  describeSimulation,
  PLAN_TIER_OPTIONS,
  SUBSCRIPTION_STATUS_OPTIONS,
  type BillingSimulationAction,
  type PlanCode,
  type SubscriptionOverrideStatus,
} from "@/lib/super-admin-format";
import { radii, spacing, tabularNums, typography } from "@/theme/tokens";

type SoftLockChoice = "keep" | "on" | "off";

type ConfirmState =
  | { kind: "status"; nextStatus: "active" | "suspended" }
  | { kind: "override"; payload: SuperAdminSubscriptionOverrideRequest }
  | { kind: "simulate"; action: BillingSimulationAction }
  | null;

const SOFT_LOCK_OPTIONS = [
  { value: "keep" as const, label: "Tidak diubah" },
  { value: "on" as const, label: "Soft Lock" },
  { value: "off" as const, label: "Normal" },
];

/**
 * Super Admin console — tenant subscription detail (module 04, task 3.3).
 *
 * Shows company metadata, the subscription state + quota meters, and the
 * billing history (metadata only, never operational tenant data). Status
 * changes, overrides, and time simulations all pass through `ConfirmDialog`
 * because they affect a live tenant.
 */
export default function CompanyDetailScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { colors } = useTheme();
  const companyId = typeof id === "string" ? id : undefined;
  const detailQuery = useCompanyDetail(companyId);
  const statusMutation = useUpdateCompanyStatus();
  const overrideMutation = useOverrideSubscription(companyId);
  const simulateMutation = useSimulateBilling(companyId);

  const [confirm, setConfirm] = useState<ConfirmState>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [planCode, setPlanCode] = useState<PlanCode | null>(null);
  const [subscriptionStatus, setSubscriptionStatus] =
    useState<SubscriptionOverrideStatus | null>(null);
  const [softLock, setSoftLock] = useState<SoftLockChoice>("keep");
  const [extendDays, setExtendDays] = useState("");
  const [simulationAction, setSimulationAction] =
    useState<BillingSimulationAction>("advance_to_past_due");

  const detail = detailQuery.data;
  const busy = statusMutation.isPending || overrideMutation.isPending || simulateMutation.isPending;

  const resetMessages = () => {
    setActionError(null);
    setSuccessMessage(null);
  };

  const resetOverrideForm = () => {
    setPlanCode(null);
    setSubscriptionStatus(null);
    setSoftLock("keep");
    setExtendDays("");
  };

  const handleConfirm = () => {
    if (!confirm) return;
    resetMessages();

    if (confirm.kind === "status") {
      statusMutation.mutate(
        { companyId: companyId ?? "", body: { status: confirm.nextStatus } },
        {
          onSuccess: () => {
            setConfirm(null);
            setSuccessMessage(
              confirm.nextStatus === "suspended"
                ? "Perusahaan ditangguhkan. Seluruh permintaan tenant kini ditolak."
                : "Perusahaan diaktifkan kembali.",
            );
          },
          onError: (error) => setActionError(getErrorMessage(error, "Status perusahaan gagal diubah.")),
        },
      );
      return;
    }

    if (confirm.kind === "override") {
      overrideMutation.mutate(confirm.payload, {
        onSuccess: () => {
          setConfirm(null);
          resetOverrideForm();
          setSuccessMessage("Override langganan berhasil disimpan.");
        },
        onError: (error) => setActionError(getErrorMessage(error, "Override langganan gagal disimpan.")),
      });
      return;
    }

    simulateMutation.mutate(
      { action: confirm.action, grace_days_offset: 0 },
      {
        onSuccess: () => {
          setConfirm(null);
          setSuccessMessage(
            `Simulasi "${describeSimulation(confirm.action)}" berhasil dijalankan.`,
          );
        },
        onError: (error) => setActionError(getErrorMessage(error, "Simulasi billing gagal dijalankan.")),
      },
    );
  };

  const beginOverride = () => {
    resetMessages();
    const payload = buildOverridePayload({
      plan_code: planCode,
      status: subscriptionStatus,
      soft_locked: softLock === "keep" ? null : softLock === "on",
      extend_days: extendDays,
    });

    if (Object.keys(payload).length === 0) {
      setActionError("Pilih minimal satu perubahan sebelum menyimpan override.");
      return;
    }
    setConfirm({ kind: "override", payload });
  };

  let content: ReactNode;

  if (!companyId) {
    content = (
      <EntitlementLockBanner
        tone="permission"
        title="Perusahaan Tidak Ditemukan"
        message="Parameter perusahaan tidak valid. Kembali ke daftar dan pilih ulang."
      />
    );
  } else if (detailQuery.isPending) {
    content = <LoadingState rows={5} label="Memuat detail langganan" />;
  } else if (detailQuery.isError || !detail) {
    content = (
      <ErrorState
        title="Detail langganan gagal dimuat"
        message={getErrorMessage(detailQuery.error, "Data perusahaan belum dapat ditampilkan.")}
        onRetry={() => void detailQuery.refetch()}
        retrying={detailQuery.isFetching}
      />
    );
  } else {
    const { company, subscription, recent_invoices: invoices } = detail;
    const companyBadge = companyStatusBadge(company.status);
    const tier = tierBadge(subscription.plan.code);
    const subBadge = statusBadge(subscription.status, subscription.soft_locked);

    const confirmProps =
      confirm?.kind === "status"
        ? {
            title:
              confirm.nextStatus === "suspended"
                ? "Tangguhkan Perusahaan?"
                : "Aktifkan Perusahaan?",
            message:
              confirm.nextStatus === "suspended"
                ? "Seluruh pengguna perusahaan ini akan langsung kehilangan akses sampai diaktifkan kembali. Data tidak dihapus."
                : "Pengguna perusahaan ini akan dapat mengakses aplikasi kembali.",
            confirmLabel: confirm.nextStatus === "suspended" ? "Ya, Tangguhkan" : "Ya, Aktifkan",
          }
        : confirm?.kind === "override"
          ? {
              title: "Simpan Override Langganan?",
              message:
                "Perubahan langsung berlaku untuk perusahaan ini. Soft Lock akan dihitung ulang dari pemakaian nyata bila paket berubah.",
              confirmLabel: "Ya, Simpan",
            }
          : confirm?.kind === "simulate"
            ? {
                title: "Jalankan Simulasi Billing?",
                message: `${describeSimulation(confirm.action)} Simulasi memakai state machine billing yang sama dengan worker terjadwal.`,
                confirmLabel: "Ya, Jalankan",
              }
            : null;

    content = (
      <>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.headRow}>
            <View style={styles.headCopy}>
              <Text style={[typography.caption, { color: colors.textMuted }]}>PERUSAHAAN</Text>
              <Text style={[typography.h1, { color: colors.textPrimary }]}>{company.name}</Text>
            </View>
            <View style={styles.badges}>
              <Badge
                label={companyBadge.label}
                color={companyBadge.color}
                bg={companyBadge.bg}
                border={companyBadge.border}
              />
              <Badge label={tier.label} color={tier.color} bg={tier.bg} border={tier.border} />
            </View>
          </View>
          <Text style={[typography.bodySm, { color: colors.textSecondary }]}>{company.email}</Text>
          {company.phone ? (
            <Text style={[typography.bodySm, { color: colors.textSecondary }]}>{company.phone}</Text>
          ) : null}
          {company.address ? (
            <Text style={[typography.bodySm, { color: colors.textSecondary }]}>{company.address}</Text>
          ) : null}
        </View>

        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.headRow}>
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              {subscription.plan.name}
            </Text>
            <Badge
              label={subBadge.label}
              color={subBadge.color}
              bg={subBadge.bg}
              border={subBadge.border}
            />
          </View>
          <Text style={[typography.bodySm, tabularNums, { color: colors.textSecondary }]}>
            {formatCurrency(subscription.plan.price_monthly, subscription.plan.currency)} / bulan
          </Text>
          <Text style={[typography.bodySm, tabularNums, { color: colors.textSecondary }]}>
            {formatDateRange(subscription.current_period_start, subscription.current_period_end)}
          </Text>
          <Text style={[typography.bodySm, { color: colors.textPrimary }]}>
            {periodSummary(subscription, subscription.plan.name)}
          </Text>
          <View style={styles.quotaList}>
            {subscription.usage.map((quota) => (
              <QuotaMeter key={quota.resource} quota={quota} />
            ))}
          </View>
        </View>

        {subscription.soft_locked ? (
          <EntitlementLockBanner
            title="Soft Lock Aktif"
            message="Pemakaian melebihi kuota paket. Data tetap tersimpan, tetapi pembuatan kantor/aset/pengguna baru dibatasi sampai kuota terpenuhi."
          />
        ) : null}

        {actionError ? <Message tone="danger">{actionError}</Message> : null}
        {successMessage ? <Message tone="success">{successMessage}</Message> : null}

        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[typography.h3, { color: colors.textPrimary }]}>Status Perusahaan</Text>
          <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
            {company.status === "suspended"
              ? "Perusahaan sedang ditangguhkan; seluruh permintaan tenant ditolak."
              : "Perusahaan aktif. Menangguhkan akan memblokir seluruh permintaan tenant."}
          </Text>
          <Button
            label={company.status === "suspended" ? "Aktifkan Perusahaan" : "Tangguhkan Perusahaan"}
            onPress={() =>
              setConfirm({
                kind: "status",
                nextStatus: company.status === "suspended" ? "active" : "suspended",
              })
            }
            variant={company.status === "suspended" ? "primary" : "danger"}
            disabled={busy}
          />
        </View>

        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[typography.h3, { color: colors.textPrimary }]}>Override Langganan</Text>
          <Text style={[typography.bodySm, { color: colors.textMuted }]}>
            Hanya untuk pengujian: menetapkan paket, status, Soft Lock, atau memperpanjang periode
            tanpa invoice.
          </Text>

          <ChoiceChips
            label="Paket"
            options={PLAN_TIER_OPTIONS}
            value={planCode}
            onChange={(code) => setPlanCode(code === planCode ? null : code)}
          />

          <ChoiceChips
            label="Status langganan"
            options={SUBSCRIPTION_STATUS_OPTIONS}
            value={subscriptionStatus}
            onChange={(status) => setSubscriptionStatus(status === subscriptionStatus ? null : status)}
          />

          <ChoiceChips
            label="Soft Lock"
            options={SOFT_LOCK_OPTIONS}
            value={softLock}
            onChange={setSoftLock}
          />

          <TextField
            label="Perpanjang periode (hari)"
            placeholder="Contoh: 30"
            value={extendDays}
            onChangeText={setExtendDays}
            keyboardType="number-pad"
            hint="Opsional, 1-365 hari. Periode berjalan akan digeser."
          />

          <Button
            label="Simpan Override"
            onPress={beginOverride}
            variant="outline"
            disabled={busy}
          />
        </View>

        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[typography.h3, { color: colors.textPrimary }]}>Simulasi Billing</Text>
          <Text style={[typography.bodySm, { color: colors.textMuted }]}>
            Akselerator pengujian AC-07 untuk memicu jatuh tempo, masa tenggang, perpanjangan, dan
            downgrade terjadwal tanpa menunggu waktu nyata.
          </Text>

          <ChoiceChips
            label="Aksi simulasi"
            options={BILLING_SIMULATION_ACTIONS}
            value={simulationAction}
            onChange={setSimulationAction}
          />

          <Button
            label="Jalankan Simulasi"
            onPress={() => {
              resetMessages();
              setConfirm({ kind: "simulate", action: simulationAction });
            }}
            variant="soft"
            disabled={busy}
          />
        </View>

        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[typography.h3, { color: colors.textPrimary }]}>Invoice Terakhir</Text>
          {invoices.length === 0 ? (
            <EmptyState
              icon="🧾"
              title="Belum ada invoice"
              description="Invoice muncul setelah perusahaan memulai checkout upgrade paket."
            />
          ) : (
            invoices.map((invoice) => {
              const badge = invoiceBadge(invoice.status);
              return (
                <View
                  key={invoice.id}
                  style={[styles.invoiceRow, { borderColor: colors.border }]}
                >
                  <View style={styles.invoiceCopy}>
                    <Text style={[typography.bodySm, { color: colors.textPrimary }]}>
                      Paket {invoice.plan_code}
                    </Text>
                    <Text style={[typography.caption, tabularNums, { color: colors.textMuted }]}>
                      {formatDate(invoice.paid_at ?? invoice.created_at)}
                    </Text>
                  </View>
                  <View style={styles.invoiceAmount}>
                    <Text style={[typography.bodySm, tabularNums, { color: colors.textPrimary }]}>
                      {formatCurrency(invoice.amount, invoice.currency)}
                    </Text>
                    <Badge
                      label={badge.label}
                      color={badge.color}
                      bg={badge.bg}
                      border={badge.border}
                    />
                  </View>
                </View>
              );
            })
          )}
        </View>

        <ConfirmDialog
          visible={confirm !== null}
          title={confirmProps?.title ?? ""}
          message={confirmProps?.message ?? ""}
          confirmLabel={confirmProps?.confirmLabel ?? "Ya, Lanjutkan"}
          loading={busy}
          onConfirm={handleConfirm}
          onCancel={() => {
            if (!busy) setConfirm(null);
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

const styles = StyleSheet.create({
  content: {
    gap: spacing.lg,
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  card: {
    gap: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
  },
  headRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  headCopy: {
    flex: 1,
    gap: 2,
  },
  badges: {
    alignItems: "flex-end",
    gap: spacing.xs,
  },
  quotaList: {
    gap: spacing.md,
  },
  message: {
    borderRadius: radii.sm,
    borderWidth: 1,
    padding: spacing.md,
  },
  invoiceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: spacing.sm,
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
