import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import {
  Controller,
  type Control,
  type FieldErrors,
} from "react-hook-form";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { EntitlementLockBanner, TextField } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import type { OfficeQuotaResponse, OfficeResponse } from "@/lib/api";
import type { OfficeFormValues } from "@/lib/validation/office";
import {
  fontFamilies,
  radii,
  spacing,
  tabularNums,
  typography,
} from "@/theme/tokens";

type OfficeSummary = Pick<
  OfficeResponse,
  "id" | "name" | "code" | "is_primary" | "is_active"
>;

export function OfficeQuotaCard({ quota }: { quota: OfficeQuotaResponse }) {
  const { colors } = useTheme();
  return (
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
  );
}

export function OfficeQuotaLockBanner({
  softLocked,
  message,
}: {
  softLocked: boolean;
  message: string;
}) {
  return (
    <EntitlementLockBanner
      title={softLocked ? "Pembuatan Kantor Terkunci" : "Kuota Kantor Penuh"}
      message={message}
      actionLabel="Upgrade Paket"
      onAction={() => router.push("/(app)/subscription")}
    />
  );
}

export function OfficeListRow({
  office,
  onPress,
}: {
  office: OfficeSummary;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Detail ${office.name}, kode ${office.code}`}
      onPress={onPress}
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
            style={[typography.h3, styles.shrink, { color: colors.textPrimary }]}
          >
            {office.name}
          </Text>
          <OfficeStatusPills office={office} />
        </View>
        <Text style={[typography.mono, { color: colors.textSecondary }]}>
          {office.code}
        </Text>
      </View>
      <Ionicons
        name="chevron-forward"
        size={20}
        color={colors.textMuted}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
    </Pressable>
  );
}

export function OfficeDetailCard({ office }: { office: OfficeResponse }) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.detailCard,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={[styles.detailHeading, { borderBottomColor: colors.border }]}>
        <Text style={[typography.h2, styles.shrink, { color: colors.textPrimary }]}>
          {office.name}
        </Text>
        <Text style={[typography.mono, { color: colors.textSecondary }]}>
          {office.code}
        </Text>
        <View style={styles.officeTitleRow}>
          <OfficeStatusPills office={office} />
        </View>
      </View>
      <OfficeDetailRow label="Alamat" value={office.address || "Belum diisi"} />
      <OfficeDetailRow label="Kota" value={office.city || "Belum diisi"} />
    </View>
  );
}

/** Office code is editable only by company-wide roles. */
export function OfficeFormFields({
  control,
  errors,
  canEditCode,
}: {
  control: Control<OfficeFormValues>;
  errors: FieldErrors<OfficeFormValues>;
  canEditCode: boolean;
}) {
  return (
    <>
      <Controller
        control={control}
        name="name"
        render={({ field }) => (
          <TextField
            label="Nama Kantor"
            required
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={errors.name?.message}
            placeholder="Contoh: Kantor Jakarta"
            maxLength={120}
          />
        )}
      />
      <Controller
        control={control}
        name="code"
        render={({ field }) => (
          <TextField
            label="Kode Kantor"
            required
            value={field.value}
            onChangeText={(value) => field.onChange(value.toUpperCase())}
            onBlur={field.onBlur}
            error={errors.code?.message}
            hint={
              canEditCode
                ? "Kode unik perusahaan, 2–32 karakter."
                : "Kode kantor hanya dapat diubah Company Owner atau Company Admin."
            }
            placeholder="Contoh: JKT"
            autoCapitalize="characters"
            editable={canEditCode}
            maxLength={32}
          />
        )}
      />
      <Controller
        control={control}
        name="address"
        render={({ field }) => (
          <TextField
            label="Alamat"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={errors.address?.message}
            placeholder="Alamat kantor (opsional)"
            multiline
            maxLength={500}
            inputStyle={styles.multiline}
          />
        )}
      />
      <Controller
        control={control}
        name="city"
        render={({ field }) => (
          <TextField
            label="Kota"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={errors.city?.message}
            placeholder="Contoh: Jakarta"
            maxLength={80}
          />
        )}
      />
    </>
  );
}

function OfficeStatusPills({ office }: { office: OfficeSummary }) {
  return (
    <>
      {office.is_primary ? <StatusPill label="Kantor Utama" tone="info" /> : null}
      <StatusPill
        label={office.is_active ? "Aktif" : "Nonaktif"}
        tone={office.is_active ? "success" : "neutral"}
      />
    </>
  );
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

function StatusPill({
  label,
  tone,
}: {
  label: string;
  tone: "info" | "success" | "neutral";
}) {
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
  shrink: {
    flexShrink: 1,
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
  detailRow: {
    gap: spacing.xs,
  },
  pill: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderWidth: 1,
    borderRadius: radii.full,
  },
});
