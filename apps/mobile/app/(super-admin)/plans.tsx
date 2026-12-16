import { useState, type ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { Badge } from "@/components/subscription/badge";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingState,
  TextField,
} from "@/components/ui";
import { ChoiceChips } from "@/components/users/choice-chips";
import { useTheme } from "@/hooks/use-theme";
import { useSuperAdminPlans, useUpdatePlan } from "@/hooks/use-super-admin";
import type { PlanResponse } from "@/lib/api";
import { getErrorMessage } from "@/lib/error-message";
import { formatCurrency, planFeatures, tierBadge } from "@/lib/subscription-format";
import {
  buildPlanUpdatePayload,
  hasPlanErrors,
  planToForm,
  validatePlanForm,
  type PlanFormErrors,
  type PlanFormValues,
} from "@/lib/super-admin-format";
import { radii, spacing, tabularNums, typography } from "@/theme/tokens";

const YES_NO_OPTIONS = [
  { value: "yes", label: "Ya" },
  { value: "no", label: "Tidak" },
] as const;

type FlagField =
  | "inter_office_borrowing"
  | "company_dashboard"
  | "full_reports"
  | "export_reports"
  | "email_alerts";

const FLAG_FIELDS: readonly { field: FlagField; label: string }[] = [
  { field: "inter_office_borrowing", label: "Pinjam antar-kantor" },
  { field: "company_dashboard", label: "Dashboard perusahaan" },
  { field: "full_reports", label: "Laporan lengkap" },
  { field: "export_reports", label: "Ekspor laporan" },
  { field: "email_alerts", label: "Email alert" },
];

/**
 * Super Admin console — plan configuration editor (module 04, task 3.3).
 *
 * Lists every tier (including inactive ones) and patches limits, price, and
 * feature flags through `PATCH /super-admin/plans/{id}`. Saving goes through a
 * `ConfirmDialog` because the change affects every tenant on that tier.
 */
export default function PlansScreen() {
  const { colors } = useTheme();
  const plansQuery = useSuperAdminPlans();
  const updatePlan = useUpdatePlan();

  const [form, setForm] = useState<PlanFormValues | null>(null);
  const [formPlan, setFormPlan] = useState<PlanResponse | null>(null);
  const [errors, setErrors] = useState<PlanFormErrors>({});
  const [confirmSave, setConfirmSave] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const plans = plansQuery.data ?? [];

  const startEdit = (plan: PlanResponse) => {
    setActionError(null);
    setSuccessMessage(null);
    setErrors({});
    setFormPlan(plan);
    setForm(planToForm(plan));
  };

  const cancelEdit = () => {
    setForm(null);
    setFormPlan(null);
    setErrors({});
  };

  const updateField = <K extends keyof PlanFormValues>(key: K, value: PlanFormValues[K]) => {
    setForm((current) => (current ? { ...current, [key]: value } : current));
    setErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  };

  const submit = () => {
    if (!form) return;
    const nextErrors = validatePlanForm(form);
    setErrors(nextErrors);
    if (hasPlanErrors(nextErrors)) return;
    setConfirmSave(true);
  };

  const save = () => {
    if (!form || !formPlan) return;
    setActionError(null);
    updatePlan.mutate(
      { planId: formPlan.id, body: buildPlanUpdatePayload(form) },
      {
        onSuccess: (updated) => {
          setConfirmSave(false);
          setSuccessMessage(`Konfigurasi paket ${updated.name} berhasil diperbarui.`);
          cancelEdit();
        },
        onError: (error) => {
          setConfirmSave(false);
          setActionError(getErrorMessage(error, "Konfigurasi paket gagal disimpan."));
        },
      },
    );
  };

  let content: ReactNode;

  if (plansQuery.isPending) {
    content = <LoadingState rows={3} label="Memuat konfigurasi paket" />;
  } else if (plansQuery.isError && plans.length === 0) {
    content = (
      <ErrorState
        title="Konfigurasi paket gagal dimuat"
        message={getErrorMessage(plansQuery.error, "Daftar paket belum dapat ditampilkan.")}
        onRetry={() => void plansQuery.refetch()}
        retrying={plansQuery.isFetching}
      />
    );
  } else if (plans.length === 0) {
    content = (
      <EmptyState
        icon="💳"
        title="Belum ada paket"
        description="Jalankan seeder paket Free, Pro, dan Enterprise terlebih dahulu."
      />
    );
  } else if (form && formPlan) {
    content = (
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.headRow}>
          <Text style={[typography.h2, { color: colors.textPrimary }]}>
            Edit {formPlan.name}
          </Text>
          <Badge {...tierBadge(formPlan.code)} />
        </View>

        <TextField
          label="Nama paket"
          value={form.name}
          onChangeText={(value) => updateField("name", value)}
          error={errors.name}
          required
          maxLength={80}
        />

        <TextField
          label="Deskripsi"
          value={form.description}
          onChangeText={(value) => updateField("description", value)}
          multiline
          hint="Ditampilkan pada kartu perbandingan paket di aplikasi."
        />

        <TextField
          label="Harga per bulan"
          value={form.price_monthly}
          onChangeText={(value) => updateField("price_monthly", value)}
          error={errors.price_monthly}
          keyboardType="decimal-pad"
          placeholder="179000"
          required
        />

        <TextField
          label="Kuota kantor"
          value={form.max_offices}
          onChangeText={(value) => updateField("max_offices", value)}
          error={errors.max_offices}
          keyboardType="number-pad"
          required
        />

        <TextField
          label="Kuota aset"
          value={form.max_assets}
          onChangeText={(value) => updateField("max_assets", value)}
          error={errors.max_assets}
          keyboardType="number-pad"
          required
        />

        <TextField
          label="Kuota pengguna"
          value={form.max_users}
          onChangeText={(value) => updateField("max_users", value)}
          error={errors.max_users}
          keyboardType="number-pad"
          required
        />

        {FLAG_FIELDS.map(({ field, label }) => (
          <ChoiceChips
            key={field}
            label={label}
            options={YES_NO_OPTIONS}
            value={form[field] ? "yes" : "no"}
            onChange={(value) => updateField(field, value === "yes")}
          />
        ))}

        {actionError ? (
          <Text accessibilityRole="alert" style={[typography.bodySm, { color: colors.danger }]}>
            {actionError}
          </Text>
        ) : null}

        <View style={styles.actions}>
          <Button
            label="Simpan Perubahan"
            onPress={submit}
            loading={updatePlan.isPending}
            disabled={updatePlan.isPending}
            fullWidth
          />
          <Button
            label="Batal"
            onPress={cancelEdit}
            variant="ghost"
            disabled={updatePlan.isPending}
            fullWidth
          />
        </View>

        <ConfirmDialog
          visible={confirmSave}
          title="Simpan Perubahan Paket?"
          message={`Perubahan pada paket ${formPlan.name} langsung berlaku untuk seluruh perusahaan yang memakainya. Pastikan limit dan fitur sudah benar.`}
          confirmLabel="Ya, Simpan"
          loading={updatePlan.isPending}
          onConfirm={save}
          onCancel={() => {
            if (!updatePlan.isPending) setConfirmSave(false);
          }}
        />
      </View>
    );
  } else {
    content = (
      <>
        {actionError ? (
          <Text accessibilityRole="alert" style={[typography.bodySm, { color: colors.danger }]}>
            {actionError}
          </Text>
        ) : null}
        {successMessage ? (
          <Text
            accessibilityLiveRegion="polite"
            style={[typography.bodySm, { color: colors.success }]}
          >
            {successMessage}
          </Text>
        ) : null}

        {plans.map((plan) => {
          const tier = tierBadge(plan.code);
          return (
            <View
              key={plan.id}
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={styles.headRow}>
                <View style={styles.headCopy}>
                  <Text style={[typography.h3, { color: colors.textPrimary }]}>{plan.name}</Text>
                  <Text style={[typography.caption, { color: colors.textMuted }]}>
                    kode: {plan.code}
                  </Text>
                </View>
                <Badge label={tier.label} color={tier.color} bg={tier.bg} border={tier.border} />
              </View>

              <Text style={[typography.h3, tabularNums, { color: colors.textPrimary }]}>
                {formatCurrency(plan.price_monthly, plan.currency)}
                <Text style={[typography.caption, { color: colors.textMuted }]}> /bulan</Text>
              </Text>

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

              <Button
                label="Edit Konfigurasi"
                onPress={() => startEdit(plan)}
                variant="outline"
                accessibilityHint={`Mengubah limit dan fitur paket ${plan.name}`}
              />
            </View>
          );
        })}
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
        <Text style={[typography.h1, { color: colors.textPrimary }]}>Konfigurasi Paket</Text>
        <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
          Atur harga, kuota, dan fitur setiap tier. Perubahan berlaku untuk seluruh tenant yang
          memakai paket tersebut.
        </Text>
      </View>
      {content}
    </ScrollView>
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
  features: {
    gap: 2,
  },
  actions: {
    gap: spacing.sm,
  },
});
