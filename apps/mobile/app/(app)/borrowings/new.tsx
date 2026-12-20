import { zodResolver } from "@hookform/resolvers/zod";
import { router } from "expo-router";
import { useEffect, useMemo } from "react";
import { Controller, useForm } from "react-hook-form";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { AssetBadge } from "@/components/assets/asset-badge";
import {
  FilterChipRow,
  type FilterChipOption,
} from "@/components/assets/filter-chip-row";
import { FormMessage } from "@/components/auth/form-message";
import {
  Button,
  EmptyState,
  EntitlementLockBanner,
  ErrorState,
  LoadingState,
  TextField,
} from "@/components/ui";
import { useAssetOffices } from "@/hooks/use-assets";
import {
  useBorrowableAssets,
  useCreateBorrowing,
} from "@/hooks/use-borrowings";
import { useSubscriptionState } from "@/hooks/use-subscription";
import { useTheme } from "@/hooks/use-theme";
import type { AssetSummaryResponse } from "@/lib/api";
import {
  assetMetaLine,
  conditionBadge,
  operationalStatusBadge,
} from "@/lib/asset-format";
import { borrowingLockFromSubscription } from "@/lib/borrowing-format";
import { getErrorMessage } from "@/lib/error-message";
import type { Session } from "@/lib/session";
import {
  borrowingCreateSchema,
  canSelectTargetOffice,
  defaultBorrowingDates,
  toBorrowingCreateRequest,
  type BorrowingCreateFormValues,
} from "@/lib/validation/borrowing";
import { useSession } from "@/store/auth";
import {
  fontFamilies,
  minTouchTarget,
  radii,
  spacing,
  tabularNums,
  typography,
} from "@/theme/tokens";

/**
 * Create Borrowing Request screen (module 08, task 3.2).
 *
 * Lets the actor choose source office, multi-select `available` + `good`
 * assets owned by that office (dual-badge condition vs status), enter borrow
 * and expected return dates plus reason, with max 1 Primary CTA and Free Tier
 * / Soft Lock protection.
 */
export default function CreateBorrowingScreen() {
  const session = useSession();

  if (!session) return null;

  return <CreateBorrowingForm session={session} />;
}

function CreateBorrowingForm({ session }: { session: Session }) {
  const { colors } = useTheme();
  const companyId = session.companyId;
  const selectsTargetOffice = canSelectTargetOffice(session.role);
  const defaultDates = useMemo(() => defaultBorrowingDates(), []);

  const subscriptionQuery = useSubscriptionState(companyId, Boolean(companyId));
  const lock = useMemo(
    () => borrowingLockFromSubscription(subscriptionQuery.data),
    [subscriptionQuery.data],
  );

  const officesQuery = useAssetOffices(companyId, Boolean(companyId) && !lock.locked);
  const offices = useMemo(() => officesQuery.data ?? [], [officesQuery.data]);

  const createMutation = useCreateBorrowing();

  const {
    control,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<BorrowingCreateFormValues>({
    resolver: zodResolver(borrowingCreateSchema),
    defaultValues: {
      source_office_id: "",
      target_office_id: selectsTargetOffice ? "" : (session.officeId ?? ""),
      asset_ids: [],
      requested_start_date: defaultDates.requested_start_date,
      expected_return_date: defaultDates.expected_return_date,
      reason: "",
    },
  });

  const sourceOfficeId = watch("source_office_id");
  const targetOfficeId = watch("target_office_id");
  const selectedAssetIds = watch("asset_ids");

  useEffect(() => {
    if (!selectsTargetOffice && session.officeId) {
      setValue("target_office_id", session.officeId, { shouldValidate: false });
    }
  }, [selectsTargetOffice, session.officeId, setValue]);

  const targetOfficeName = useMemo(() => {
    const match = offices.find((office) => office.id === targetOfficeId);
    return match?.name ?? (session.officeId ? "Kantor Anda" : "Belum ditetapkan");
  }, [offices, targetOfficeId, session.officeId]);

  const targetOfficeOptions = useMemo<readonly FilterChipOption<string>[]>(
    () => offices.map((office) => ({ value: office.id, label: office.name })),
    [offices],
  );

  const sourceOfficeOptions = useMemo<readonly FilterChipOption<string>[]>(
    () =>
      offices
        .filter((office) => !targetOfficeId || office.id !== targetOfficeId)
        .map((office) => ({ value: office.id, label: office.name })),
    [offices, targetOfficeId],
  );

  const assetsQuery = useBorrowableAssets(
    companyId,
    sourceOfficeId || null,
    !lock.locked,
  );
  const borrowableAssets = useMemo(
    () => assetsQuery.data?.items ?? [],
    [assetsQuery.data],
  );

  if (!companyId) {
    return (
      <View style={[styles.fallback, { backgroundColor: colors.background }]}>
        <EntitlementLockBanner
          tone="permission"
          title="Pengajuan Tidak Tersedia"
          message="Akun ini tidak terhubung ke perusahaan mana pun."
          actionLabel="Kembali"
          onAction={() => router.back()}
        />
      </View>
    );
  }

  if (lock.locked) {
    return (
      <View style={[styles.fallback, { backgroundColor: colors.background }]}>
        <EntitlementLockBanner
          title={lock.title}
          message={lock.message}
          actionLabel="Lihat Langganan"
          onAction={() => router.push("/(app)/subscription")}
        />
      </View>
    );
  }

  if (!selectsTargetOffice && !session.officeId) {
    return (
      <View style={[styles.fallback, { backgroundColor: colors.background }]}>
        <EntitlementLockBanner
          tone="permission"
          title="Kantor Belum Ditetapkan"
          message="Akun Anda belum terhubung ke kantor cabang. Hubungi admin perusahaan untuk menetapkan kantor peminjam."
          actionLabel="Kembali"
          onAction={() => router.back()}
        />
      </View>
    );
  }

  const handleSelectTargetOffice = (nextTargetId: string) => {
    setValue("target_office_id", nextTargetId, { shouldValidate: true });
    if (sourceOfficeId === nextTargetId) {
      setValue("source_office_id", "", { shouldValidate: true });
      setValue("asset_ids", [], { shouldValidate: false });
    }
  };

  const handleSelectSourceOffice = (nextSourceId: string) => {
    if (nextSourceId === sourceOfficeId) return;
    setValue("source_office_id", nextSourceId, { shouldValidate: true });
    setValue("asset_ids", [], { shouldValidate: false });
  };

  const toggleAsset = (assetId: string) => {
    const exists = selectedAssetIds.includes(assetId);
    const next = exists
      ? selectedAssetIds.filter((id) => id !== assetId)
      : [...selectedAssetIds, assetId];
    setValue("asset_ids", next, { shouldValidate: true });
  };

  const onSubmit = handleSubmit((values) => {
    createMutation.mutate(toBorrowingCreateRequest(values), {
      onSuccess: () => {
        router.back();
      },
    });
  });

  const apiError = createMutation.isError
    ? getErrorMessage(
        createMutation.error,
        "Pengajuan peminjaman gagal dikirim.",
      )
    : null;

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: colors.background }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.section}>
          <Text style={[typography.h2, { color: colors.textPrimary }]}>
            Kantor Tujuan &amp; Asal
          </Text>

          {officesQuery.isPending ? (
            <LoadingState rows={2} label="Memuat daftar kantor" />
          ) : officesQuery.isError ? (
            <ErrorState
              title="Gagal Memuat Daftar Kantor"
              message={getErrorMessage(
                officesQuery.error,
                "Daftar kantor gagal dimuat.",
              )}
              onRetry={() => void officesQuery.refetch()}
              retrying={officesQuery.isRefetching}
            />
          ) : (
            <>
              {selectsTargetOffice ? (
                <View style={styles.fieldBlock}>
                  <FilterChipRow
                    label="Kantor Peminjam (Tujuan)"
                    options={targetOfficeOptions}
                    value={targetOfficeId}
                    onChange={handleSelectTargetOffice}
                  />
                  {errors.target_office_id?.message ? (
                    <Text style={[typography.caption, { color: colors.danger }]}>
                      {errors.target_office_id.message}
                    </Text>
                  ) : null}
                </View>
              ) : (
                <View
                  style={[
                    styles.readonlyCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text style={[typography.caption, { color: colors.textMuted }]}>
                    Kantor Peminjam (Otomatis)
                  </Text>
                  <Text style={[typography.h3, { color: colors.textPrimary }]}>
                    {targetOfficeName}
                  </Text>
                </View>
              )}

              <View style={styles.fieldBlock}>
                {sourceOfficeOptions.length > 0 ? (
                  <FilterChipRow
                    label="Kantor Asal Pemilik Aset"
                    options={sourceOfficeOptions}
                    value={sourceOfficeId}
                    onChange={handleSelectSourceOffice}
                  />
                ) : (
                  <Text style={[typography.bodySm, { color: colors.textMuted }]}>
                    Minimal 2 kantor cabang diperlukan untuk peminjaman antarkantor.
                  </Text>
                )}
                {errors.source_office_id?.message ? (
                  <Text style={[typography.caption, { color: colors.danger }]}>
                    {errors.source_office_id.message}
                  </Text>
                ) : null}
              </View>
            </>
          )}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={[typography.h2, { color: colors.textPrimary }]}>
              Pilih Aset Tersedia
            </Text>
            <Text
              style={[
                typography.caption,
                tabularNums,
                { color: colors.primary },
              ]}
            >
              {selectedAssetIds.length} dipilih
            </Text>
          </View>
          <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
            Hanya aset berstatus Available dan berkondisi Good di kantor asal
            yang dapat dipinjam.
          </Text>

          {!sourceOfficeId ? (
            <EmptyState
              icon="🏢"
              title="Pilih Kantor Asal Terlebih Dahulu"
              description="Daftar aset yang tersedia akan muncul setelah Anda memilih kantor asal pemilik aset."
            />
          ) : assetsQuery.isPending ? (
            <LoadingState rows={3} label="Memuat aset tersedia" />
          ) : assetsQuery.isError ? (
            <ErrorState
              title="Gagal Memuat Aset Kantor Asal"
              message={getErrorMessage(
                assetsQuery.error,
                "Daftar aset tersedia gagal dimuat.",
              )}
              onRetry={() => void assetsQuery.refetch()}
              retrying={assetsQuery.isRefetching}
            />
          ) : borrowableAssets.length === 0 ? (
            <EmptyState
              icon="📦"
              title="Tidak Ada Aset Tersedia"
              description="Kantor asal ini belum memiliki aset berstatus Available dengan kondisi Good."
            />
          ) : (
            <View style={styles.assetList}>
              {borrowableAssets.map((asset) => (
                <SelectableAssetRow
                  key={asset.id}
                  asset={asset}
                  selected={selectedAssetIds.includes(asset.id)}
                  onToggle={() => toggleAsset(asset.id)}
                />
              ))}
            </View>
          )}

          {errors.asset_ids?.message ? (
            <Text style={[typography.caption, { color: colors.danger }]}>
              {errors.asset_ids.message}
            </Text>
          ) : null}
        </View>

        <View style={styles.section}>
          <Text style={[typography.h2, { color: colors.textPrimary }]}>
            Jadwal &amp; Alasan Peminjaman
          </Text>

          <Controller
            control={control}
            name="requested_start_date"
            render={({ field: { value, onChange, onBlur } }) => (
              <TextField
                label="Tanggal Mulai Pinjam"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                placeholder="YYYY-MM-DD"
                autoCapitalize="none"
                autoCorrect={false}
                error={errors.requested_start_date?.message}
                hint="Format YYYY-MM-DD, misalnya 2026-06-01."
              />
            )}
          />

          <Controller
            control={control}
            name="expected_return_date"
            render={({ field: { value, onChange, onBlur } }) => (
              <TextField
                label="Tanggal Rencana Kembali"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                placeholder="YYYY-MM-DD"
                autoCapitalize="none"
                autoCorrect={false}
                error={errors.expected_return_date?.message}
                hint="Harus sama dengan atau setelah tanggal mulai pinjam."
              />
            )}
          />

          <Controller
            control={control}
            name="reason"
            render={({ field: { value, onChange, onBlur } }) => (
              <TextField
                label="Alasan Peminjaman"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                placeholder="Jelaskan keperluan peminjaman aset antar-kantor"
                multiline
                numberOfLines={3}
                textAlignVertical="top"
                error={errors.reason?.message}
                inputStyle={styles.reasonInput}
              />
            )}
          />
        </View>

        {apiError ? <FormMessage message={apiError} /> : null}

        <View style={styles.actions}>
          <Button
            label="Ajukan Peminjaman"
            onPress={() => void onSubmit()}
            loading={createMutation.isPending}
            disabled={createMutation.isPending || officesQuery.isPending}
            fullWidth
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

type SelectableAssetRowProps = {
  asset: AssetSummaryResponse;
  selected: boolean;
  onToggle: () => void;
};

function SelectableAssetRow({
  asset,
  selected,
  onToggle,
}: SelectableAssetRowProps) {
  const { colors } = useTheme();
  const condition = conditionBadge(asset.condition);
  const status = operationalStatusBadge(asset.operational_status);

  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={`${asset.asset_name}, ${asset.asset_code}, kondisi ${condition.label}, status ${status.label}`}
      style={({ pressed }) => [
        styles.assetRow,
        {
          backgroundColor: selected ? colors.primarySoft : colors.surface,
          borderColor: selected ? colors.primary : colors.border,
          opacity: pressed ? 0.86 : 1,
        },
      ]}
    >
      <View
        style={[
          styles.checkbox,
          {
            backgroundColor: selected ? colors.primary : colors.surface,
            borderColor: selected ? colors.primary : colors.borderStrong,
          },
        ]}
      >
        {selected ? (
          <Text style={[styles.checkmark, { color: colors.onPrimary }]}>✓</Text>
        ) : null}
      </View>

      <View style={styles.assetBody}>
        <Text
          numberOfLines={2}
          style={[styles.assetName, { color: colors.textPrimary }]}
        >
          {asset.asset_name}
        </Text>
        <Text
          numberOfLines={1}
          style={[typography.mono, { color: colors.textMuted }]}
        >
          {assetMetaLine(asset)}
        </Text>
        <View style={styles.badgeRow}>
          <AssetBadge
            label={condition.label}
            color={condition.color}
            bg={condition.bg}
            border={condition.border}
            dot
          />
          <AssetBadge
            label={status.label}
            color={status.color}
            bg={status.bg}
            border={status.border}
          />
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  fallback: {
    flex: 1,
    padding: spacing.lg,
  },
  content: {
    gap: spacing.xl,
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  section: {
    gap: spacing.md,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  fieldBlock: {
    gap: spacing.xs,
  },
  readonlyCard: {
    gap: 2,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
  },
  assetList: {
    gap: spacing.sm,
  },
  assetRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
    minHeight: minTouchTarget,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
  },
  checkbox: {
    width: 22,
    height: 22,
    marginTop: 2,
    borderRadius: radii.xs,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  checkmark: {
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 16,
  },
  assetBody: {
    flex: 1,
    minWidth: 0,
    gap: spacing.xs,
  },
  assetName: {
    fontSize: 14.5,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fontFamilies.bodyBold,
  },
  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs + 2,
    marginTop: 2,
  },
  reasonInput: {
    minHeight: 88,
    paddingTop: spacing.sm,
  },
  actions: {
    paddingTop: spacing.xs,
  },
});
