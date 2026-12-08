import { zodResolver } from "@hookform/resolvers/zod";
import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { FormMessage } from "@/components/auth/form-message";
import {
  Button,
  EntitlementLockBanner,
  ErrorState,
  LoadingState,
  TextField,
} from "@/components/ui";
import { ChoiceChips } from "@/components/users/choice-chips";
import { RoleBadge } from "@/components/users/role-badge";
import { useTheme } from "@/hooks/use-theme";
import { ApiError } from "@/lib/api-error";
import type { OfficeSummary } from "@/lib/api";
import { getErrorMessage } from "@/lib/error-message";
import type { Role } from "@/lib/session";
import {
  canManageUsers,
  defaultInviteRole,
  describeQuota,
  isOfficeScopedRole,
  manageableRoles,
  readQuotaDetails,
  roleLabel,
  type QuotaDetails,
} from "@/lib/user-management";
import { inviteMember, listOffices } from "@/lib/user-service";
import {
  createInviteMemberSchema,
  type InviteMemberFormValues,
} from "@/lib/validation/users";
import { useSession } from "@/store/auth";
import { fontFamilies, radii, spacing, typography } from "@/theme/tokens";

type InviteResult = {
  email: string;
  role: Role;
  officeName: string | null;
};

/** Invite form entry point; guards the actor before mounting the form hooks. */
export default function InviteMemberScreen() {
  const session = useSession();

  if (!session) return null;

  if (!canManageUsers(session.role)) {
    return (
      <View style={styles.locked}>
        <EntitlementLockBanner
          tone="permission"
          title="Undangan Terkunci"
          message="Hanya Company Owner, Company Admin, dan Office Admin yang dapat mengundang anggota."
          actionLabel="Kembali"
          onAction={() => router.back()}
        />
      </View>
    );
  }

  return <InviteForm actorRole={session.role} />;
}

function InviteForm({ actorRole }: { actorRole: Role }) {
  const { colors } = useTheme();
  const schema = useMemo(() => createInviteMemberSchema(actorRole), [actorRole]);

  const {
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<InviteMemberFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      email: "",
      role: defaultInviteRole(actorRole) ?? "inventory_manager",
      office_id: null,
    },
    mode: "onTouched",
  });

  const role = useWatch({ control, name: "role" });
  const officeId = useWatch({ control, name: "office_id" });

  const [offices, setOffices] = useState<OfficeSummary[]>([]);
  const [officesLoading, setOfficesLoading] = useState(true);
  const [officesError, setOfficesError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [quota, setQuota] = useState<QuotaDetails | null>(null);
  const [result, setResult] = useState<InviteResult | null>(null);

  const loadOffices = async () => {
    setOfficesLoading(true);
    try {
      const items = await listOffices();
      setOffices(items);
      setOfficesError(null);
    } catch (cause) {
      setOfficesError(getErrorMessage(cause, "Daftar kantor gagal dimuat."));
    } finally {
      setOfficesLoading(false);
    }
  };

  useEffect(() => {
    void loadOffices();
  }, []);

  const activeOffices = offices.filter((office) => office.is_active);
  const firstActiveOffice = activeOffices[0]?.id ?? null;
  const needsOffice = isOfficeScopedRole(role);

  useEffect(() => {
    if (needsOffice && !officeId && firstActiveOffice) {
      setValue("office_id", firstActiveOffice, { shouldValidate: true });
    }
  }, [needsOffice, officeId, firstActiveOffice, setValue]);

  const roleOptions = manageableRoles(actorRole).map((value) => ({
    value,
    label: roleLabel(value),
  }));

  const selectRole = (value: Role) => {
    setFormError(null);
    setQuota(null);
    setValue("role", value, { shouldValidate: true });
    setValue(
      "office_id",
      isOfficeScopedRole(value) ? officeId ?? firstActiveOffice : null,
      { shouldValidate: true },
    );
  };

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    setQuota(null);

    try {
      const response = await inviteMember({
        email: values.email.trim(),
        role: values.role,
        office_id: isOfficeScopedRole(values.role) ? values.office_id : null,
      });

      const office = values.office_id
        ? offices.find((item) => item.id === values.office_id)
        : null;
      setResult({
        email: response.invitation.email,
        role: response.invitation.role,
        officeName: office?.name ?? response.invitation.office_name ?? null,
      });
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "USER_QUOTA_EXCEEDED") {
        setQuota(readQuotaDetails(cause.details));
      }
      setFormError(getErrorMessage(cause, "Undangan gagal dikirim."));
    }
  });

  if (result) {
    return (
      <InviteSuccess
        result={result}
        onInviteAnother={() => {
          reset({
            email: "",
            role: defaultInviteRole(actorRole) ?? "inventory_manager",
            office_id: firstActiveOffice,
          });
          setFormError(null);
          setQuota(null);
          setResult(null);
        }}
        onBack={() => router.back()}
      />
    );
  }

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.heading}>
          <Text style={[typography.h1, { color: colors.textPrimary }]}>Undang Anggota</Text>
          <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
            Kami mengirim email berisi tautan sekali pakai. Penerima memilih nama dan kata
            sandi sendiri.
          </Text>
        </View>

        {quota ? (
          <EntitlementLockBanner
            tone="entitlement"
            title="Kuota Pengguna Penuh"
            message={`${describeQuota(quota)} Tingkatkan paket langganan untuk mengirim undangan baru.`}
            actionLabel="Tutup"
            onAction={() => setQuota(null)}
          />
        ) : null}

        <Controller
          control={control}
          name="email"
          render={({ field }) => (
            <TextField
              label="Email"
              required
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              error={errors.email?.message}
              placeholder="rekan@perusahaan.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              returnKeyType="next"
            />
          )}
        />

        <ChoiceChips
          label="Role"
          options={roleOptions}
          value={role}
          onChange={selectRole}
          error={errors.role?.message}
          disabled={isSubmitting}
        />

        {needsOffice ? (
          officesLoading ? (
            <LoadingState rows={1} label="Memuat daftar kantor" />
          ) : officesError ? (
            <ErrorState message={officesError} onRetry={() => void loadOffices()} />
          ) : activeOffices.length === 0 ? (
            <EntitlementLockBanner
              tone="permission"
              title="Belum Ada Kantor Aktif"
              message="Role ini wajib terikat pada satu kantor aktif. Minta admin menambahkan kantor terlebih dahulu."
            />
          ) : (
            <ChoiceChips
              label="Kantor"
              options={activeOffices.map((office) => ({
                value: office.id,
                label: office.name,
                description: office.code,
              }))}
              value={officeId}
              onChange={(value) => {
                setValue("office_id", value, { shouldValidate: true });
              }}
              error={errors.office_id?.message}
              disabled={isSubmitting}
            />
          )
        ) : (
          <Text style={[typography.bodySm, { color: colors.textMuted }]}>
            Role level perusahaan berlaku untuk semua kantor.
          </Text>
        )}

        {formError ? <FormMessage message={formError} /> : null}

        <Button
          label="Kirim Undangan"
          onPress={() => void onSubmit()}
          loading={isSubmitting}
          disabled={isSubmitting || (needsOffice && (officesLoading || activeOffices.length === 0))}
          fullWidth
        />
      </View>

      <Text style={[typography.caption, styles.footnote, { color: colors.textMuted }]}>
        Kuota pengguna dihitung dari anggota aktif ditambah undangan yang belum diterima.
        Setiap undangan berlaku terbatas dan hanya dapat dipakai satu kali.
      </Text>
    </ScrollView>
  );
}

function InviteSuccess({
  result,
  onInviteAnother,
  onBack,
}: {
  result: InviteResult;
  onInviteAnother: () => void;
  onBack: () => void;
}) {
  const { colors } = useTheme();

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.heading}>
          <Text style={[typography.h1, { color: colors.textPrimary }]}>Undangan Terkirim</Text>
          <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
            Email undangan sudah dikirim ke{" "}
            <Text
              style={{
                color: colors.textPrimary,
                fontWeight: "600",
                fontFamily: fontFamilies.bodySemi,
              }}
            >
              {result.email}
            </Text>.
            Penerima perlu membuka tautan di email untuk mengaktifkan akun.
          </Text>
        </View>

        <View style={[styles.summary, { borderColor: colors.border }]}>
          <View style={styles.summaryRow}>
            <Text style={[typography.bodySm, { color: colors.textMuted }]}>Role</Text>
            <RoleBadge role={result.role} />
          </View>
          <View style={styles.summaryRow}>
            <Text style={[typography.bodySm, { color: colors.textMuted }]}>Kantor</Text>
            <Text style={[typography.bodySm, { color: colors.textPrimary }]}>
              {result.officeName ?? "Level perusahaan"}
            </Text>
          </View>
        </View>

        <Button label="Kembali ke Daftar Anggota" onPress={onBack} fullWidth />
        <Button
          label="Undang Anggota Lain"
          variant="outline"
          onPress={onInviteAnother}
          fullWidth
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  locked: {
    flex: 1,
    justifyContent: "center",
    padding: spacing.lg,
  },
  content: {
    gap: spacing.lg,
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  card: {
    gap: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.lg,
  },
  heading: {
    gap: spacing.xs,
  },
  summary: {
    gap: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
  },
  summaryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  footnote: {
    paddingHorizontal: spacing.xs,
  },
});
