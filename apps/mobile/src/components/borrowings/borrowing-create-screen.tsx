import { zodResolver } from "@hookform/resolvers/zod";
import { router } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { FormMessage } from "@/components/auth/form-message";
import { BorrowingAssetPicker } from "@/components/borrowings/borrowing-asset-picker";
import {
  BorrowingPermissionState,
  BorrowingStateScreen,
} from "@/components/borrowings/borrowing-state-screen";
import {
  ChoiceChips,
  type ChoiceOption,
} from "@/components/users/choice-chips";
import {
  Button,
  EntitlementLockBanner,
  ErrorState,
  LoadingState,
  TextField,
} from "@/components/ui";
import { useAssetOffices } from "@/hooks/use-assets";
import { useCreateBorrowing } from "@/hooks/use-borrowings";
import { useMe } from "@/hooks/use-me";
import { useSubscriptionState } from "@/hooks/use-subscription";
import { useTheme } from "@/hooks/use-theme";
import { ApiError } from "@/lib/api-error";
import {
  borrowingDetailTarget,
  borrowingErrorText,
  borrowingLockFromSubscription,
  canUseBorrowings,
  isCompanyWideBorrowingRole,
  todayIsoDate,
} from "@/lib/borrowing-format";
import { getErrorMessage } from "@/lib/error-message";
import type { Session } from "@/lib/session";
import {
  createBorrowingFormSchema,
  EMPTY_BORROWING_FORM_VALUES,
  toCreateBorrowingRequest,
  type BorrowingFormValues,
} from "@/lib/validation/borrowing";
import { useSession } from "@/store/auth";
import { radii, spacing, typography } from "@/theme/tokens";

/**
 * Create Borrowing Request (module 08, task 3.2).
 *
 * One source office → one different borrower office, multi-select of
 * available + good assets, start/return dates, and a reason, validated with
 * Zod before `POST /api/v1/borrowings`. A single primary CTA submits; the
 * Free Tier / Soft Lock paywall blocks the form before the user fills it in.
 */
export function BorrowingCreateScreen() {
  const session = useSession();
  if (!session) return null;

  if (!canUseBorrowings(session.role)) {
    return (
      <BorrowingPermissionState
        title="Pengajuan Tidak Tersedia"
        message="Role Anda tidak memiliki akses ke peminjaman antarkantor."
      />
    );
  }

  if (!session.companyId) {
    return (
      <BorrowingPermissionState
        title="Akun Belum Terhubung Perusahaan"
        message="Pengajuan peminjaman membutuhkan akun yang terhubung ke perusahaan."
      />
    );
  }

  return (
    <BorrowingCreateLoader session={session} companyId={session.companyId} />
  );
}

function BorrowingCreateLoader({
  session,
  companyId,
}: {
  session: Session;
  companyId: string;
}) {
  const companyWide = isCompanyWideBorrowingRole(session.role);

  // Inventory Managers cannot read the office directory (`GET /offices`).
  const canListOffices = session.role !== "inventory_manager";
  const officesQuery = useAssetOffices(companyId, canListOffices);
  const subscriptionQuery = useSubscriptionState(companyId, true);

  const lock = useMemo(
    () => borrowingLockFromSubscription(subscriptionQuery.data),
    [subscriptionQuery.data],
  );

  if (lock.locked) {
    return (
      <BorrowingStateScreen>
        <EntitlementLockBanner
          title={lock.title}
          message={lock.message}
          actionLabel="Lihat Langganan"
          onAction={() => router.push("/(app)/subscription")}
        />
      </BorrowingStateScreen>
    );
  }

  if (canListOffices && officesQuery.isPending) {
    return (
      <BorrowingStateScreen>
        <LoadingState rows={4} label="Memuat daftar kantor" />
      </BorrowingStateScreen>
    );
  }

  if (canListOffices && officesQuery.isError) {
    return (
      <BorrowingStateScreen>
        <ErrorState
          title="Gagal Memuat Kantor"
          message={getErrorMessage(
            officesQuery.error,
            "Daftar kantor gagal dimuat.",
          )}
          onRetry={() => void officesQuery.refetch()}
          retrying={officesQuery.isRefetching}
        />
      </BorrowingStateScreen>
    );
  }

  const activeOffices = (officesQuery.data ?? []).filter(
    (office) => office.is_active,
  );

  const pinnedTarget = companyWide ? null : session.officeId;
  const sourceCandidates = activeOffices.filter(
    (office) => office.id !== pinnedTarget,
  );

  if (!companyWide && !session.officeId) {
    return (
      <BorrowingPermissionState
        title="Kantor Belum Ditetapkan"
        message="Akun Anda belum terhubung ke kantor mana pun sehingga tidak dapat menjadi kantor peminjam."
      />
    );
  }

  // Office-scoped roles only see their own office in `GET /offices`, so there
  // is no other office to borrow from until the API exposes that directory.
  if (
    sourceCandidates.length === 0 ||
    (companyWide && activeOffices.length < 2)
  ) {
    return (
      <BorrowingPermissionState
        title="Belum Ada Kantor Asal"
        message={
          companyWide
            ? "Peminjaman antarkantor membutuhkan minimal dua kantor aktif. Tambahkan kantor cabang terlebih dahulu."
            : "Daftar kantor dan aset kantor lain belum dapat diakses oleh role Anda. Minta Company Admin atau Company Owner untuk mengajukan peminjaman ini."
        }
      />
    );
  }

  return (
    <BorrowingCreateForm
      session={session}
      companyId={companyId}
      offices={activeOffices.map((office) => ({
        value: office.id,
        label: office.name,
      }))}
      pinnedTargetId={pinnedTarget}
    />
  );
}

function BorrowingCreateForm({
  session,
  companyId,
  offices,
  pinnedTargetId,
}: {
  session: Session;
  companyId: string;
  offices: ChoiceOption<string>[];
  pinnedTargetId: string | null;
}) {
  const { colors } = useTheme();
  const createMutation = useCreateBorrowing(companyId);
  const meQuery = useMe(pinnedTargetId ? session.user.id : undefined);

  const today = useMemo(() => todayIsoDate(), []);
  const schema = useMemo(() => createBorrowingFormSchema(today), [today]);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // `isSubmitting` lags behind a rapid double tap; the ref closes that window
  // so one request can never be submitted twice.
  const submittingRef = useRef(false);

  const {
    control,
    formState: { errors, isSubmitting },
    handleSubmit,
    setValue,
    watch,
  } = useForm<BorrowingFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      ...EMPTY_BORROWING_FORM_VALUES,
      target_office_id: pinnedTargetId ?? "",
    },
    mode: "onTouched",
  });

  const sourceOfficeId = watch("source_office_id");
  const targetOfficeId = watch("target_office_id");
  const busy = isSubmitting || createMutation.isPending;

  // Selected assets belong to one source office; switching it resets them.
  useEffect(() => {
    setValue("asset_ids", [], { shouldValidate: false });
  }, [sourceOfficeId, setValue]);

  const pinnedTargetName =
    offices.find((office) => office.value === pinnedTargetId)?.label ??
    meQuery.data?.office?.name ??
    "Kantor Anda";

  const sourceOptions = offices.map((office) => ({
    ...office,
    disabled: office.value === targetOfficeId,
  }));

  const targetOptions = offices.map((office) => ({
    ...office,
    disabled: office.value === sourceOfficeId,
  }));

  const submit = handleSubmit(async (values) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitError(null);

    try {
      const borrowing = await createMutation.mutateAsync(
        toCreateBorrowingRequest(values),
      );

      router.replace(borrowingDetailTarget(borrowing.id));
    } catch (error) {
      const mapped =
        error instanceof ApiError ? borrowingErrorText(error) : null;
      setSubmitError(
        mapped ?? getErrorMessage(error, "Pengajuan peminjaman gagal dikirim."),
      );
    } finally {
      submittingRef.current = false;
    }
  });

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.heading}>
          <Text style={[typography.h1, { color: colors.textPrimary }]}>
            Ajukan Peminjaman
          </Text>
          <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
            Pinjam satu atau lebih aset dari satu kantor asal. Kepemilikan aset
            tetap milik kantor asal.
          </Text>
        </View>

        <View
          style={[
            styles.section,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[typography.h3, { color: colors.textPrimary }]}>
            Kantor
          </Text>

          <Controller
            control={control}
            name="source_office_id"
            render={({ field }) => (
              <ChoiceChips
                label="Kantor asal (pemilik aset)"
                options={sourceOptions}
                value={field.value || null}
                onChange={field.onChange}
                error={errors.source_office_id?.message}
                disabled={busy}
              />
            )}
          />

          {pinnedTargetId ? (
            <View style={styles.pinned}>
              <Text
                style={[typography.caption, { color: colors.textSecondary }]}
              >
                Kantor peminjam
              </Text>
              <Text
                style={[
                  typography.bodySm,
                  styles.pinnedName,
                  { color: colors.textPrimary },
                ]}
              >
                {pinnedTargetName}
              </Text>
            </View>
          ) : (
            <Controller
              control={control}
              name="target_office_id"
              render={({ field }) => (
                <ChoiceChips
                  label="Kantor peminjam"
                  options={targetOptions}
                  value={field.value || null}
                  onChange={field.onChange}
                  error={errors.target_office_id?.message}
                  disabled={busy}
                />
              )}
            />
          )}
        </View>

        <View
          style={[
            styles.section,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[typography.h3, { color: colors.textPrimary }]}>
            Aset
          </Text>
          {sourceOfficeId ? (
            <Controller
              control={control}
              name="asset_ids"
              render={({ field }) => (
                <BorrowingAssetPicker
                  companyId={companyId}
                  sourceOfficeId={sourceOfficeId}
                  selectedIds={field.value}
                  onChange={field.onChange}
                  error={errors.asset_ids?.message}
                  disabled={busy}
                />
              )}
            />
          ) : (
            <Text style={[typography.bodySm, { color: colors.textMuted }]}>
              Pilih kantor asal terlebih dahulu untuk melihat aset yang
              tersedia.
            </Text>
          )}
          {!sourceOfficeId && errors.asset_ids?.message ? (
            <FormMessage message={errors.asset_ids.message} />
          ) : null}
        </View>

        <View
          style={[
            styles.section,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[typography.h3, { color: colors.textPrimary }]}>
            Jadwal & Alasan
          </Text>

          <Controller
            control={control}
            name="requested_start_date"
            render={({ field }) => (
              <TextField
                label="Tanggal pinjam"
                required
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                error={errors.requested_start_date?.message}
                placeholder={today}
                hint="Format YYYY-MM-DD, paling cepat hari ini."
                keyboardType="numbers-and-punctuation"
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={10}
                editable={!busy}
              />
            )}
          />

          <Controller
            control={control}
            name="expected_return_date"
            render={({ field }) => (
              <TextField
                label="Estimasi tanggal kembali"
                required
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                error={errors.expected_return_date?.message}
                placeholder="YYYY-MM-DD"
                hint="Tidak boleh sebelum tanggal pinjam."
                keyboardType="numbers-and-punctuation"
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={10}
                editable={!busy}
              />
            )}
          />

          <Controller
            control={control}
            name="reason"
            render={({ field }) => (
              <TextField
                label="Alasan peminjaman"
                required
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                error={errors.reason?.message}
                placeholder="Contoh: kebutuhan audit stok kantor Jakarta"
                multiline
                numberOfLines={3}
                maxLength={1000}
                inputStyle={styles.multiline}
                editable={!busy}
              />
            )}
          />
        </View>

        {submitError ? <FormMessage message={submitError} /> : null}

        <Button
          label="Ajukan Peminjaman"
          onPress={() => void submit()}
          loading={busy}
          fullWidth
          accessibilityHint="Mengirim permintaan ke kantor asal untuk disetujui"
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
  heading: {
    gap: spacing.xs,
  },
  section: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  pinned: {
    gap: 2,
  },
  pinnedName: {
    fontWeight: "600",
  },
  multiline: {
    minHeight: 88,
    textAlignVertical: "top",
  },
});
