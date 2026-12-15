import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState, type ReactNode } from "react";
import { Controller, useForm } from "react-hook-form";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { FormMessage } from "@/components/auth/form-message";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  EntitlementLockBanner,
  ErrorState,
  LoadingState,
  TextField,
} from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { ApiError } from "@/lib/api-error";
import type { OfficeResponse } from "@/lib/api";
import { getErrorMessage } from "@/lib/error-message";
import { canManageCompany, canManageOffices } from "@/lib/menu-access";
import {
  createOffice,
  deactivateOffice,
  getOffice,
  getOfficeQuota,
  listOffices,
  updateOffice,
} from "@/lib/office-service";
import {
  officeSchema,
  type OfficeFormValues,
} from "@/lib/validation/office";
import type { Role } from "@/lib/session";
import { useSession } from "@/store/auth";
import { fontFamilies, radii, spacing, tabularNums, typography } from "@/theme/tokens";

type OfficeScreenMode = "list" | "create" | "edit" | "detail";

const EMPTY_OFFICE: OfficeFormValues = {
  name: "",
  code: "",
  address: "",
  city: "",
};

function officeToForm(office: OfficeResponse): OfficeFormValues {
  return {
    name: office.name,
    code: office.code,
    address: office.address ?? "",
    city: office.city ?? "",
  };
}

export default function OfficesScreen() {
  const session = useSession();
  if (!session) return null;

  return (
    <OfficeManagementScreen
      companyId={session.companyId}
      role={session.role}
      assignedOfficeId={session.officeId}
    />
  );
}

function OfficeManagementScreen({
  companyId,
  role,
  assignedOfficeId,
}: {
  companyId: string | null;
  role: Role;
  assignedOfficeId: string | null;
}) {
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const canViewOffices = canManageOffices(role);
  const canManageAllOffices = canManageCompany(role);
  const hasCompanyScope = Boolean(companyId);
  const officesKey = ["offices", companyId] as const;
  const quotaKey = ["offices", companyId, "quota"] as const;
  const [mode, setMode] = useState<OfficeScreenMode>("list");
  const [selectedOfficeId, setSelectedOfficeId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [deactivationError, setDeactivationError] = useState<string | null>(null);
  const [confirmDeactivation, setConfirmDeactivation] = useState(false);
  const [serverLockCode, setServerLockCode] = useState<"quota" | "soft-lock" | null>(null);

  const officeForm = useForm<OfficeFormValues>({
    resolver: zodResolver(officeSchema),
    defaultValues: EMPTY_OFFICE,
    mode: "onTouched",
  });
  const { errors: officeErrors } = officeForm.formState;

  const officesQuery = useQuery({
    queryKey: officesKey,
    queryFn: listOffices,
    enabled: canViewOffices && hasCompanyScope,
  });
  const quotaQuery = useQuery({
    queryKey: quotaKey,
    queryFn: getOfficeQuota,
    enabled: canManageAllOffices && hasCompanyScope,
  });
  const officeDetailKey = (officeId: string) =>
    ["offices", companyId, officeId, "detail"] as const;
  const officeDetailQuery = useQuery({
    queryKey: officeDetailKey(selectedOfficeId ?? ""),
    queryFn: () => {
      if (!selectedOfficeId) throw new Error("Kantor belum dipilih.");
      return getOffice(selectedOfficeId);
    },
    enabled:
      canViewOffices &&
      hasCompanyScope &&
      selectedOfficeId !== null &&
      (mode === "detail" || mode === "edit"),
  });

  const saveMutation = useMutation({
    mutationFn: ({
      officeId,
      values,
    }: {
      officeId: string | null;
      values: OfficeFormValues;
    }) => {
      if (!officeId) {
        return createOffice({
          name: values.name,
          code: values.code,
          address: values.address || null,
          city: values.city || null,
        });
      }

      const body = {
        name: values.name,
        address: values.address || null,
        city: values.city || null,
        ...(canManageAllOffices ? { code: values.code } : {}),
      };
      return updateOffice(officeId, body);
    },
    onSuccess: async (office) => {
      queryClient.setQueryData(officeDetailKey(office.id), office);
      officeForm.reset(officeToForm(office));
      setFormError(null);
      setServerLockCode(null);
      setSelectedOfficeId(office.id);
      setMode("detail");
      await queryClient.invalidateQueries({ queryKey: officesKey });
      if (canManageAllOffices) {
        await queryClient.invalidateQueries({ queryKey: quotaKey });
      }
    },
    onError: (error: unknown) => {
      setFormError(getErrorMessage(error, "Kantor gagal disimpan."));
      if (error instanceof ApiError && error.code === "OFFICE_QUOTA_EXCEEDED") {
        setServerLockCode("quota");
        void quotaQuery.refetch();
      } else if (error instanceof ApiError && error.code === "SUBSCRIPTION_SOFT_LOCKED") {
        setServerLockCode("soft-lock");
        void quotaQuery.refetch();
      }
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: deactivateOffice,
    onSuccess: async () => {
      setConfirmDeactivation(false);
      setDeactivationError(null);
      setMode("list");
      setSelectedOfficeId(null);
      await queryClient.invalidateQueries({ queryKey: officesKey });
      if (canManageAllOffices) {
        await queryClient.invalidateQueries({ queryKey: quotaKey });
      }
    },
    onError: (error: unknown) => {
      setDeactivationError(getErrorMessage(error, "Kantor gagal dinonaktifkan."));
    },
  });

  const quota = quotaQuery.data;
  const quotaFull = Boolean(
    quota &&
      !quota.max_offices_unlimited &&
      quota.active_offices >= quota.max_offices,
  );
  const softLocked = quota?.soft_locked === true;
  const createBlocked =
    canManageAllOffices &&
    (quotaQuery.isLoading ||
      quotaQuery.isError ||
      !quota ||
      quotaFull ||
      softLocked ||
      serverLockCode !== null);
  const quotaLockMessage = softLocked || serverLockCode === "soft-lock"
    ? "Perusahaan sedang dalam status Soft Lock. Kantor baru belum dapat dibuat."
    : `Kuota kantor paket ${quota?.plan_name ?? "Anda"} sudah penuh${
        quota && !quota.max_offices_unlimited
          ? ` (${quota.active_offices}/${quota.max_offices} kantor aktif)`
          : ""
      }.`;

  const beginCreate = () => {
    setSelectedOfficeId(null);
    setServerLockCode(null);
    setFormError(null);
    officeForm.reset(EMPTY_OFFICE);
    setMode("create");
  };

  const openOfficeDetail = (officeId: string) => {
    setSelectedOfficeId(officeId);
    setDeactivationError(null);
    setMode("detail");
  };

  const beginEdit = (office: OfficeResponse) => {
    officeForm.reset(officeToForm(office));
    setFormError(null);
    setMode("edit");
  };

  const submitOffice = officeForm.handleSubmit((values) => {
    if (mode === "create" && createBlocked) return;
    if (mode === "edit" && !selectedOfficeId) return;
    return saveMutation.mutateAsync({
      officeId: mode === "edit" ? selectedOfficeId : null,
      values,
    });
  });

  let content: ReactNode;

  if (!canViewOffices || !hasCompanyScope) {
    content = (
      <EntitlementLockBanner
        tone="permission"
        title="Manajemen Kantor Terkunci"
        message={
          canViewOffices
            ? "Akun ini tidak terhubung ke perusahaan."
            : "Hanya Company Owner, Company Admin, dan Office Admin yang dapat melihat kantor."
        }
        actionLabel="Kembali"
        onAction={() => router.back()}
      />
    );
  } else if (mode === "list") {
    const loading = officesQuery.isLoading || (canManageAllOffices && quotaQuery.isLoading);
    const pageError =
      (officesQuery.isError && !officesQuery.data && officesQuery.error) ||
      (canManageAllOffices && quotaQuery.isError && quotaQuery.error);

    if (loading) {
      content = <LoadingState rows={3} label="Memuat daftar kantor" />;
    } else if (pageError || !officesQuery.data || (canManageAllOffices && !quota)) {
      content = (
        <ErrorState
          title="Daftar kantor gagal dimuat"
          message={getErrorMessage(pageError, "Informasi kantor dan kuota belum dapat ditampilkan.")}
          onRetry={() => {
            void Promise.all([
              officesQuery.refetch(),
              ...(canManageAllOffices ? [quotaQuery.refetch()] : []),
            ]);
          }}
          retrying={officesQuery.isFetching || quotaQuery.isFetching}
        />
      );
    } else {
      const offices = officesQuery.data;
      content = (
        <>
          <View style={styles.heading}>
            <Text style={[typography.h1, { color: colors.textPrimary }]}>Kantor Cabang</Text>
            <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
              Daftar kantor dan status operasional perusahaan.
            </Text>
          </View>

          {canManageAllOffices && quota ? (
            <View
              style={[
                styles.quotaCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={styles.quotaCopy}>
                <Text style={[typography.h3, { color: colors.textPrimary }]}>
                  Kuota Kantor · {quota.plan_name}
                </Text>
                <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
                  Kantor aktif
                </Text>
              </View>
              <Text
                style={[
                  typography.h2,
                  tabularNums,
                  { color: colors.textPrimary, fontFamily: fontFamilies.monoSemi },
                ]}
              >
                {quota.active_offices} /{" "}
                {quota.max_offices_unlimited ? "∞" : quota.max_offices}
              </Text>
            </View>
          ) : null}

          {canManageAllOffices && createBlocked ? (
            <EntitlementLockBanner
              title={
                softLocked || serverLockCode === "soft-lock"
                  ? "Pembuatan Kantor Terkunci"
                  : "Kuota Kantor Penuh"
              }
              message={serverLockCode ? formError ?? quotaLockMessage : quotaLockMessage}
              actionLabel="Upgrade Paket"
              onAction={() => router.push("/(app)/subscription")}
            />
          ) : null}

          <View style={styles.listHeading}>
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              {canManageAllOffices ? "Semua Kantor" : "Kantor dalam Scope Anda"}
            </Text>
            {canManageAllOffices && !createBlocked ? (
              <Button label="Tambah Kantor" size="sm" onPress={beginCreate} />
            ) : null}
          </View>

          {offices.length === 0 ? (
            <EmptyState
              icon="🏬"
              title="Belum ada kantor"
              description="Tambahkan kantor cabang untuk mengatur aset dan anggota berdasarkan lokasi."
            />
          ) : (
            <View style={styles.officeList}>
              {offices.map((office) => (
                <Pressable
                  key={office.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Detail ${office.name}, kode ${office.code}`}
                  onPress={() => openOfficeDetail(office.id)}
                  style={({ pressed }) => [
                    styles.officeCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  <View style={styles.officeCardContent}>
                    <View style={styles.officeTitleRow}>
                      <Text
                        style={[typography.h3, styles.officeName, { color: colors.textPrimary }]}
                      >
                        {office.name}
                      </Text>
                      {office.is_primary ? (
                        <StatusPill label="Kantor Utama" tone="info" />
                      ) : null}
                      <StatusPill
                        label={office.is_active ? "Aktif" : "Nonaktif"}
                        tone={office.is_active ? "success" : "neutral"}
                      />
                    </View>
                    <Text style={[typography.mono, { color: colors.textSecondary }]}>
                      {office.code}
                    </Text>
                  </View>
                  <Text style={[styles.chevron, { color: colors.textMuted }]}>›</Text>
                </Pressable>
              ))}
            </View>
          )}
        </>
      );
    }
  } else if (mode === "detail") {
    const office = officeDetailQuery.data;
    if (officeDetailQuery.isLoading) {
      content = (
        <>
          <Button
            label="Kembali ke Daftar"
            variant="outline"
            size="sm"
            onPress={() => setMode("list")}
          />
          <LoadingState rows={2} label="Memuat detail kantor" />
        </>
      );
    } else if (officeDetailQuery.isError || !office) {
      content = (
        <>
          <Button
            label="Kembali ke Daftar"
            variant="outline"
            size="sm"
            onPress={() => setMode("list")}
          />
          <ErrorState
            title="Detail kantor gagal dimuat"
            message={getErrorMessage(
              officeDetailQuery.error,
              "Kantor mungkin tidak lagi tersedia dalam scope akun ini.",
            )}
            onRetry={() => void officeDetailQuery.refetch()}
            retrying={officeDetailQuery.isFetching}
          />
        </>
      );
    } else {
      const canEdit =
        canManageAllOffices ||
        (role === "office_admin" && assignedOfficeId === office.id);
      content = (
        <>
          <Button
            label="Kembali ke Daftar"
            variant="outline"
            size="sm"
            onPress={() => {
              setDeactivationError(null);
              setMode("list");
            }}
          />
          <View style={styles.heading}>
            <Text style={[typography.h1, { color: colors.textPrimary }]}>Detail Kantor</Text>
            <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
              Informasi dan status kantor cabang.
            </Text>
          </View>
          <View style={[styles.detailCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={[styles.detailHeading, { borderBottomColor: colors.border }]}>
              <Text style={[typography.h2, styles.detailName, { color: colors.textPrimary }]}>
                {office.name}
              </Text>
              <Text style={[typography.mono, { color: colors.textSecondary }]}>{office.code}</Text>
              <View style={styles.officeTitleRow}>
                {office.is_primary ? <StatusPill label="Kantor Utama" tone="info" /> : null}
                <StatusPill
                  label={office.is_active ? "Aktif" : "Nonaktif"}
                  tone={office.is_active ? "success" : "neutral"}
                />
              </View>
            </View>
            <OfficeDetailRow label="Alamat" value={office.address || "Belum diisi"} />
            <OfficeDetailRow label="Kota" value={office.city || "Belum diisi"} />
          </View>
          {canEdit || (canManageAllOffices && office.is_active && !office.is_primary) ? (
            <View style={styles.detailActions}>
              {canEdit ? (
                <Button
                  label="Edit Kantor"
                  variant="outline"
                  onPress={() => beginEdit(office)}
                  fullWidth
                />
              ) : null}
              {canManageAllOffices && office.is_active && !office.is_primary ? (
                <Button
                  label="Nonaktifkan Kantor"
                  variant="danger"
                  onPress={() => {
                    setDeactivationError(null);
                    setConfirmDeactivation(true);
                  }}
                  loading={deactivateMutation.isPending}
                  disabled={deactivateMutation.isPending}
                  fullWidth
                />
              ) : null}
            </View>
          ) : null}
          {deactivationError && !confirmDeactivation ? (
            <FormMessage message={deactivationError} />
          ) : null}
        </>
      );
    }
  } else {
    const editing = mode === "edit";
    const office = officeDetailQuery.data;
    const editLoading = editing && officeDetailQuery.isLoading;
    const editError = editing && (officeDetailQuery.isError || !office);
    const showQuotaLock =
      !editing &&
      canManageAllOffices &&
      (quotaQuery.isError ||
        serverLockCode !== null ||
        (quota !== undefined && (quotaFull || softLocked)));

    content = (
      <>
        <Button
          label={editing ? "Kembali ke Detail" : "Kembali ke Daftar"}
          variant="outline"
          size="sm"
          onPress={() => setMode(editing ? "detail" : "list")}
        />
        <View style={styles.heading}>
          <Text style={[typography.h1, { color: colors.textPrimary }]}>
            {editing ? "Edit Kantor" : "Tambah Kantor"}
          </Text>
          <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
            {editing
              ? "Perbarui informasi kantor cabang."
              : "Isi detail kantor baru sesuai informasi cabang."}
          </Text>
        </View>

        {editLoading ? <LoadingState rows={2} label="Memuat data kantor" /> : null}
        {editError ? (
          <ErrorState
            title="Kantor gagal dimuat"
            message={getErrorMessage(officeDetailQuery.error, "Data kantor belum dapat diedit.")}
            onRetry={() => void officeDetailQuery.refetch()}
            retrying={officeDetailQuery.isFetching}
          />
        ) : null}

        {!editLoading && !editError ? (
          <View
            style={[
              styles.formCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            {!editing && canManageAllOffices && quotaQuery.isLoading ? (
              <LoadingState rows={1} label="Memeriksa kuota kantor" />
            ) : showQuotaLock ? (
              quotaQuery.isError ? (
                <ErrorState
                  title="Status kuota tidak tersedia"
                  message={getErrorMessage(
                    quotaQuery.error,
                    "Kuota paket belum dapat diverifikasi. Coba muat ulang sebelum membuat kantor.",
                  )}
                  onRetry={() => void quotaQuery.refetch()}
                  retrying={quotaQuery.isFetching}
                />
              ) : (
                <EntitlementLockBanner
                  title={
                    softLocked || serverLockCode === "soft-lock"
                      ? "Pembuatan Kantor Terkunci"
                      : "Kuota Kantor Penuh"
                  }
                  message={quotaLockMessage}
                  actionLabel="Upgrade Paket"
                  onAction={() => router.push("/(app)/subscription")}
                />
              )
            ) : null}

            <Controller
              control={officeForm.control}
              name="name"
              render={({ field }) => (
                <TextField
                  label="Nama Kantor"
                  required
                  value={field.value}
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                  error={officeErrors.name?.message}
                  placeholder="Contoh: Kantor Jakarta"
                  maxLength={120}
                />
              )}
            />
            <Controller
              control={officeForm.control}
              name="code"
              render={({ field }) => (
                <TextField
                  label="Kode Kantor"
                  required
                  value={field.value}
                  onChangeText={(value) => field.onChange(value.toUpperCase())}
                  onBlur={field.onBlur}
                  error={officeErrors.code?.message}
                  hint={
                    canManageAllOffices
                      ? "Kode unik perusahaan, 2–32 karakter."
                      : "Kode kantor hanya dapat diubah Company Owner atau Company Admin."
                  }
                  placeholder="Contoh: JKT"
                  autoCapitalize="characters"
                  editable={canManageAllOffices}
                  maxLength={32}
                />
              )}
            />
            <Controller
              control={officeForm.control}
              name="address"
              render={({ field }) => (
                <TextField
                  label="Alamat"
                  value={field.value}
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                  error={officeErrors.address?.message}
                  placeholder="Alamat kantor (opsional)"
                  multiline
                  maxLength={500}
                  inputStyle={styles.multiline}
                />
              )}
            />
            <Controller
              control={officeForm.control}
              name="city"
              render={({ field }) => (
                <TextField
                  label="Kota"
                  value={field.value}
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                  error={officeErrors.city?.message}
                  placeholder="Contoh: Jakarta"
                  maxLength={80}
                />
              )}
            />

            {formError && serverLockCode === null ? <FormMessage message={formError} /> : null}

            {(editing || !createBlocked) ? (
              <Button
                label={editing ? "Simpan Perubahan" : "Simpan Kantor"}
                onPress={() => void submitOffice()}
                loading={saveMutation.isPending}
                disabled={
                  saveMutation.isPending ||
                  (editing && !canEditOffice(role, assignedOfficeId, office?.id))
                }
                fullWidth
              />
            ) : null}
          </View>
        ) : null}
      </>
    );
  }

  return (
    <>
      <ScrollView
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {content}
      </ScrollView>

      <ConfirmDialog
        visible={confirmDeactivation}
        title="Nonaktifkan kantor?"
        message={
          deactivationError ??
          "Kantor tidak dapat dinonaktifkan jika masih menjadi kantor utama atau memiliki user, aset, maupun pinjaman aktif."
        }
        confirmLabel="Ya, Nonaktifkan"
        destructive
        loading={deactivateMutation.isPending}
        onCancel={() => {
          if (!deactivateMutation.isPending) {
            setConfirmDeactivation(false);
            setDeactivationError(null);
          }
        }}
        onConfirm={() => {
          if (selectedOfficeId) deactivateMutation.mutate(selectedOfficeId);
        }}
      />
    </>
  );
}

function canEditOffice(role: Role, assignedOfficeId: string | null, officeId?: string): boolean {
  return canManageCompany(role) || (role === "office_admin" && assignedOfficeId === officeId);
}

function OfficeDetailRow({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.detailRow}>
      <Text style={[typography.caption, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[typography.body, { color: colors.textPrimary }]}>{value}</Text>
    </View>
  );
}

function StatusPill({ label, tone }: { label: string; tone: "info" | "success" | "neutral" }) {
  const { colors } = useTheme();
  const style =
    tone === "info"
      ? { color: colors.info, backgroundColor: colors.infoBg, borderColor: colors.infoBorder }
      : tone === "success"
        ? {
            color: colors.success,
            backgroundColor: colors.successBg,
            borderColor: colors.successBorder,
          }
        : {
            color: colors.neutral,
            backgroundColor: colors.neutralBg,
            borderColor: colors.neutralBorder,
          };

  return (
    <View
      style={[
        styles.pill,
        { backgroundColor: style.backgroundColor, borderColor: style.borderColor },
      ]}
    >
      <Text style={[typography.caption, { color: style.color }]}>{label}</Text>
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
  listHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  quotaCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  quotaCopy: {
    gap: spacing.xs,
  },
  officeList: {
    gap: spacing.sm,
  },
  officeCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  officeCardContent: {
    flex: 1,
    gap: spacing.xs,
  },
  officeTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing.xs,
  },
  officeName: {
    flexShrink: 1,
  },
  chevron: {
    fontSize: 24,
    lineHeight: 28,
  },
  formCard: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: 1,
  },
  multiline: {
    minHeight: 88,
    textAlignVertical: "top",
  },
  detailCard: {
    gap: spacing.lg,
    padding: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: 1,
  },
  detailHeading: {
    gap: spacing.sm,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
  },
  detailName: {
    flexShrink: 1,
  },
  detailRow: {
    gap: spacing.xs,
  },
  detailActions: {
    gap: spacing.sm,
  },
  pill: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderWidth: 1,
    borderRadius: radii.full,
  },
});
