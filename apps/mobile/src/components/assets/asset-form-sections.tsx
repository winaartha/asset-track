import type { ReactNode } from "react";
import {
  Controller,
  type Control,
  type FieldErrors,
  type UseFormSetValue,
} from "react-hook-form";
import { Image, StyleSheet, Text, View } from "react-native";

import { Button, TextField } from "@/components/ui";
import { ChoiceChips } from "@/components/users/choice-chips";
import { useTheme } from "@/hooks/use-theme";
import {
  normalizeStatusForCondition,
  type conditionChoiceOptions,
  type statusChoiceOptions,
} from "@/lib/asset-form";
import type { AssetFormValues } from "@/lib/validation/asset";
import { radii, spacing, typography } from "@/theme/tokens";

type FieldProps = {
  control: Control<AssetFormValues>;
  errors: FieldErrors<AssetFormValues>;
  busy: boolean;
};

const DEPRECIATION_OPTIONS = [
  { value: "true", label: "Disusutkan" },
  { value: "false", label: "Tidak disusutkan" },
] as const;

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${bytes} B`;
}

export function FormSection({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.section,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={styles.sectionHeader}>
        <Text style={[typography.h3, { color: colors.textPrimary }]}>{title}</Text>
        {aside}
      </View>
      {children}
    </View>
  );
}

/** One photo line in the form or the recovery panel; `uri` is omitted when there is no preview. */
export function PhotoRow({
  uri,
  title,
  meta,
  actionLabel,
  disabled,
  onAction,
}: {
  uri?: string;
  title: string;
  meta: string;
  actionLabel: string;
  disabled: boolean;
  onAction: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.photoRow,
        { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
      ]}
    >
      {uri ? <Image source={{ uri }} style={styles.thumbnail} /> : null}
      <View style={styles.photoInfo}>
        <Text
          numberOfLines={1}
          style={[typography.bodySm, { color: colors.textPrimary }]}
        >
          {title}
        </Text>
        <Text style={[typography.caption, { color: colors.textMuted }]}>
          {meta}
        </Text>
      </View>
      <Button
        label={actionLabel}
        variant="ghost"
        size="sm"
        disabled={disabled}
        onPress={onAction}
      />
    </View>
  );
}

export function PhotoList({
  label,
  children,
}: {
  label: ReactNode;
  children: ReactNode;
}) {
  return (
    <View style={styles.photoList}>
      {label}
      {children}
    </View>
  );
}

/** Code, name, brand, model, serial number, and description. */
export function AssetIdentityFields({
  control,
  errors,
  busy,
  editing,
}: FieldProps & { editing: boolean }) {
  return (
    <>
      <Controller
        control={control}
        name="asset_code"
        render={({ field }) => (
          <TextField
            label={editing ? "Kode Aset" : "Kode Aset (opsional)"}
            required={editing}
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={errors.asset_code?.message}
            placeholder={editing ? "AST-JKT-0001" : "Kosongkan untuk dibuat otomatis"}
            autoCapitalize="characters"
            autoCorrect={false}
            editable={!busy}
          />
        )}
      />

      <Controller
        control={control}
        name="asset_name"
        render={({ field }) => (
          <TextField
            label="Nama Aset"
            required
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={errors.asset_name?.message}
            placeholder="Laptop Operasional"
            autoCapitalize="words"
            editable={!busy}
          />
        )}
      />

      <Controller
        control={control}
        name="brand"
        render={({ field }) => (
          <TextField
            label="Merek"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={errors.brand?.message}
            placeholder="Lenovo"
            autoCapitalize="words"
            editable={!busy}
          />
        )}
      />

      <Controller
        control={control}
        name="model"
        render={({ field }) => (
          <TextField
            label="Model"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={errors.model?.message}
            placeholder="ThinkPad T14"
            autoCapitalize="words"
            editable={!busy}
          />
        )}
      />

      <Controller
        control={control}
        name="serial_number"
        render={({ field }) => (
          <TextField
            label="Nomor Seri"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={errors.serial_number?.message}
            placeholder="SN-123456"
            autoCapitalize="characters"
            autoCorrect={false}
            editable={!busy}
          />
        )}
      />

      <Controller
        control={control}
        name="description"
        render={({ field }) => (
          <TextField
            label="Deskripsi"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={errors.description?.message}
            placeholder="Catatan tambahan tentang aset"
            multiline
            numberOfLines={3}
            inputStyle={styles.multiline}
            editable={!busy}
          />
        )}
      />
    </>
  );
}

/** Changing the condition also normalizes the status so the pair stays valid. */
export function AssetConditionStatusFields({
  control,
  errors,
  busy,
  setValue,
  operationalStatus,
  conditionOptions,
  statusOptions,
  statusLocked,
}: FieldProps & {
  setValue: UseFormSetValue<AssetFormValues>;
  operationalStatus: AssetFormValues["operational_status"];
  conditionOptions: ReturnType<typeof conditionChoiceOptions>;
  statusOptions: ReturnType<typeof statusChoiceOptions>;
  statusLocked: boolean;
}) {
  const { colors } = useTheme();
  return (
    <>
      <Controller
        control={control}
        name="condition"
        render={({ field }) => (
          <ChoiceChips
            label="Kondisi Fisik *"
            options={conditionOptions}
            value={field.value}
            onChange={(value) => {
              field.onChange(value);
              const nextStatus = normalizeStatusForCondition(
                value,
                operationalStatus,
              );
              if (nextStatus !== operationalStatus) {
                setValue("operational_status", nextStatus, {
                  shouldValidate: true,
                  shouldDirty: true,
                });
              }
            }}
            error={errors.condition?.message}
            disabled={busy || statusLocked}
          />
        )}
      />

      <Controller
        control={control}
        name="operational_status"
        render={({ field }) => (
          <ChoiceChips
            label="Status Operasional *"
            options={statusOptions}
            value={field.value}
            onChange={field.onChange}
            error={errors.operational_status?.message}
            disabled={busy || statusLocked}
          />
        )}
      />

      {statusLocked ? (
        <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
          Kondisi dan status aset Retired/Lost hanya bisa diubah Office Admin,
          Company Admin, atau Company Owner. Data lain tetap bisa diubah.
        </Text>
      ) : null}
    </>
  );
}

/** Turning depreciation off clears the depreciation inputs so none are sent. */
export function AssetDepreciationFields({
  control,
  errors,
  busy,
  setValue,
  isDepreciable,
}: FieldProps & {
  setValue: UseFormSetValue<AssetFormValues>;
  isDepreciable: boolean;
}) {
  const { colors } = useTheme();
  return (
    <>
      <Controller
        control={control}
        name="is_depreciable"
        render={({ field }) => (
          <ChoiceChips
            label="Perlakuan Penyusutan *"
            options={DEPRECIATION_OPTIONS}
            value={field.value ? "true" : "false"}
            onChange={(value) => {
              const next = value === "true";
              field.onChange(next);
              if (!next) {
                setValue("purchase_date", "");
                setValue("purchase_price", "");
                setValue("residual_value", "0");
                setValue("useful_life_months", "");
                setValue("depreciation_start_date", "");
              }
            }}
            disabled={busy}
          />
        )}
      />

      {isDepreciable ? (
        <>
          <Controller
            control={control}
            name="purchase_date"
            render={({ field }) => (
              <TextField
                label="Tanggal Perolehan"
                required
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                error={errors.purchase_date?.message}
                placeholder="YYYY-MM-DD"
                autoCapitalize="none"
                autoCorrect={false}
                editable={!busy}
              />
            )}
          />

          <Controller
            control={control}
            name="purchase_price"
            render={({ field }) => (
              <TextField
                label="Harga Perolehan"
                required
                value={field.value}
                onChangeText={(text) => field.onChange(text.replace(/\D/g, ""))}
                onBlur={field.onBlur}
                error={errors.purchase_price?.message}
                placeholder="15000000"
                keyboardType="number-pad"
                inputMode="numeric"
                hint="Angka rupiah tanpa titik atau koma."
                editable={!busy}
              />
            )}
          />

          <Controller
            control={control}
            name="residual_value"
            render={({ field }) => (
              <TextField
                label="Nilai Residu"
                value={field.value}
                onChangeText={(text) => field.onChange(text.replace(/\D/g, ""))}
                onBlur={field.onBlur}
                error={errors.residual_value?.message}
                placeholder="0"
                keyboardType="number-pad"
                inputMode="numeric"
                hint="Tidak boleh melebihi harga perolehan."
                editable={!busy}
              />
            )}
          />

          <Controller
            control={control}
            name="useful_life_months"
            render={({ field }) => (
              <TextField
                label="Umur Ekonomis (bulan)"
                required
                value={field.value}
                onChangeText={(text) => field.onChange(text.replace(/\D/g, ""))}
                onBlur={field.onBlur}
                error={errors.useful_life_months?.message}
                placeholder="48"
                keyboardType="number-pad"
                inputMode="numeric"
                editable={!busy}
              />
            )}
          />

          <Controller
            control={control}
            name="depreciation_start_date"
            render={({ field }) => (
              <TextField
                label="Tanggal Mulai Penyusutan"
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                error={errors.depreciation_start_date?.message}
                placeholder="YYYY-MM-DD"
                autoCapitalize="none"
                autoCorrect={false}
                hint="Opsional."
                editable={!busy}
              />
            )}
          />
        </>
      ) : (
        <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
          Aset tidak disusutkan. Nilai buku mengikuti harga perolehan bila diisi;
          data penyusutan lain tidak dikirim.
        </Text>
      )}

      <Controller
        control={control}
        name="warranty_expiration"
        render={({ field }) => (
          <TextField
            label="Kedaluwarsa Garansi"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={errors.warranty_expiration?.message}
            placeholder="YYYY-MM-DD"
            autoCapitalize="none"
            autoCorrect={false}
            hint="Opsional."
            editable={!busy}
          />
        )}
      />
    </>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  multiline: {
    minHeight: 88,
    textAlignVertical: "top",
  },
  photoList: {
    gap: spacing.sm,
  },
  photoRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.sm,
    borderRadius: radii.sm,
    borderWidth: 1,
  },
  thumbnail: {
    width: 52,
    height: 52,
    borderRadius: radii.sm,
    backgroundColor: "#E2E8F0",
  },
  photoInfo: {
    flex: 1,
    gap: 2,
  },
});
