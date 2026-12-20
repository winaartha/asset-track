import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import {
  OfficeDetailCard,
  OfficeFormFields,
  OfficeListRow,
  OfficeQuotaCard,
  OfficeQuotaLockBanner,
} from "@/components/offices/office-sections";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  EntitlementLockBanner,
  ErrorState,
  LoadingState,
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
import { radii, spacing, typography } from "@/theme/tokens";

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
    meta: {
      toast: {
        success: "Data kantor berhasil disimpan.",
        error: "Kantor gagal disimpan.",
      },
    },
    onSuccess: async (office) => {
      queryClient.setQueryData(officeDetailKey(office.id), office);
      officeForm.reset(officeToForm(office));
      setServerLockCode(null);
      setSelectedOfficeId(office.id);
      setMode("detail");
      await queryClient.invalidateQueries({ queryKey: officesKey });
      if (canManageAllOffices) {
        await queryClient.invalidateQueries({ queryKey: quotaKey });
      }
    },
    onError: (error: unknown) => {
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
    meta: {
      toast: {
        success: "Kantor berhasil dinonaktifkan.",
        error: "Kantor gagal dinonaktifkan.",
      },
    },
    onSuccess: async () => {
      setConfirmDeactivation(false);
      setMode("list");
      setSelectedOfficeId(null);
      await queryClient.invalidateQueries({ queryKey: officesKey });
      if (canManageAllOffices) {
        await queryClient.invalidateQueries({ queryKey: quotaKey });
      }
    },
    onError: () => {
      setConfirmDeactivation(false);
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
    officeForm.reset(EMPTY_OFFICE);
    setMode("create");
  };

  const openOfficeDetail = (officeId: string) => {
    setSelectedOfficeId(officeId);
    setMode("detail");
  };

  const beginEdit = (office: OfficeResponse) => {
    officeForm.reset(officeToForm(office));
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

          {canManageAllOffices && quota ? <OfficeQuotaCard quota={quota} /> : null}

          {canManageAllOffices && createBlocked ? (
            <OfficeQuotaLockBanner
              softLocked={softLocked || serverLockCode === "soft-lock"}
              message={quotaLockMessage}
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
                <OfficeListRow
                  key={office.id}
                  office={office}
                  onPress={() => openOfficeDetail(office.id)}
                />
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
              setMode("list");
            }}
          />
          <View style={styles.heading}>
            <Text style={[typography.h1, { color: colors.textPrimary }]}>Detail Kantor</Text>
            <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
              Informasi dan status kantor cabang.
            </Text>
          </View>
          <OfficeDetailCard office={office} />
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
                  onPress={() => setConfirmDeactivation(true)}
                  loading={deactivateMutation.isPending}
                  disabled={deactivateMutation.isPending}
                  fullWidth
                />
              ) : null}
            </View>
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
                <OfficeQuotaLockBanner
                  softLocked={softLocked || serverLockCode === "soft-lock"}
                  message={quotaLockMessage}
                />
              )
            ) : null}

            <OfficeFormFields
              control={officeForm.control}
              errors={officeErrors}
              canEditCode={canManageAllOffices}
            />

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
        message="Kantor tidak dapat dinonaktifkan jika masih menjadi kantor utama atau memiliki user, aset, maupun pinjaman aktif."
        confirmLabel="Ya, Nonaktifkan"
        destructive
        loading={deactivateMutation.isPending}
        onCancel={() => {
          if (!deactivateMutation.isPending) {
            setConfirmDeactivation(false);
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
  officeList: {
    gap: spacing.sm,
  },
  formCard: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: 1,
  },
  detailActions: {
    gap: spacing.sm,
  },
});
