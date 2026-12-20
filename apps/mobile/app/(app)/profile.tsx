import { zodResolver } from "@hookform/resolvers/zod";
import { router } from "expo-router";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { FormMessage } from "@/components/auth/form-message";
import { PasswordField } from "@/components/auth/password-field";
import { Button, ConfirmDialog, ErrorState, LoadingState } from "@/components/ui";
import { RoleBadge } from "@/components/users/role-badge";
import { type ChoiceOption, ChoiceChips } from "@/components/users/choice-chips";
import { useMe } from "@/hooks/use-me";
import { useTheme } from "@/hooks/use-theme";
import { changePassword } from "@/lib/auth-service";
import { getErrorMessage } from "@/lib/error-message";
import { roleLabel } from "@/lib/user-management";
import { changePasswordSchema, type ChangePasswordFormValues } from "@/lib/validation/auth";
import { authStore, useSession } from "@/store/auth";
import { useThemeStore, type ThemeMode } from "@/store/theme-store";
import { radii, spacing, typography } from "@/theme/tokens";

const THEME_OPTIONS: readonly ChoiceOption<ThemeMode>[] = [
  { value: "light", label: "Light", description: "Selalu terang", icon: "sunny-outline" },
  { value: "dark", label: "Dark", description: "Selalu gelap", icon: "moon-outline" },
  {
    value: "system",
    label: "System",
    description: "Ikuti perangkat",
    icon: "phone-portrait-outline",
  },
];

function InfoRow({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();

  return (
    <View style={styles.infoRow}>
      <Text style={[typography.caption, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[typography.bodySm, { color: colors.textPrimary }]}>{value}</Text>
    </View>
  );
}

/**
 * Profile & Settings (PRD Bagian 23 #15): identity/company/office info,
 * change-password form, theme picker, and logout with a confirmation dialog.
 */
export default function ProfileScreen() {
  const session = useSession();
  const { colors } = useTheme();
  const me = useMe(session?.user.id);
  const themeMode = useThemeStore((state) => state.mode);
  const setThemeMode = useThemeStore((state) => state.setMode);

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { current_password: "", password: "", confirm_password: "" },
    mode: "onTouched",
  });

  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    setSaved(false);

    try {
      await changePassword({
        current_password: values.current_password,
        new_password: values.password,
      });
      reset({ current_password: "", password: "", confirm_password: "" });
      setSaved(true);
    } catch (error) {
      setFormError(getErrorMessage(error, "Kata sandi gagal diubah. Silakan coba lagi."));
    }
  });

  const onLogout = async () => {
    setSigningOut(true);
    try {
      await authStore.getState().signOut();
    } finally {
      setSigningOut(false);
      setLogoutOpen(false);
      router.replace("/(auth)/login");
    }
  };

  if (!session) return null;

  const companyName = me.data?.company?.name ?? "—";
  const officeName = me.data?.office?.name;
  const officeCode = me.data?.office?.code;

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.identityHead}>
          <View style={styles.identityCopy}>
            <Text style={[typography.h2, { color: colors.textPrimary }]}>
              {session.user.name ?? "Pengguna"}
            </Text>
            <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
              {session.user.email ?? "—"}
            </Text>
          </View>
          <RoleBadge role={session.role} />
        </View>
        <Text style={[typography.caption, { color: colors.textMuted }]}>
          {companyName}
          {officeName ? ` • ${officeName}` : " • Semua kantor"}
        </Text>
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[typography.h3, { color: colors.textPrimary }]}>Informasi Akun</Text>

        {me.isLoading ? <LoadingState rows={1} label="Memuat informasi akun" /> : null}

        {me.isError ? (
          <ErrorState
            title="Informasi akun gagal dimuat"
            message="Nama perusahaan dan kantor belum dapat ditampilkan."
            onRetry={() => void me.refetch()}
            retrying={me.isFetching}
          />
        ) : null}

        {me.data ? (
          <View style={styles.infoList}>
            <InfoRow label="Peran" value={roleLabel(session.role)} />
            <InfoRow label="Perusahaan" value={companyName} />
            <InfoRow
              label="Kantor"
              value={officeName ? `${officeName}${officeCode ? ` (${officeCode})` : ""}` : "Semua kantor"}
            />
            <InfoRow
              label="Status Email"
              value={me.data.is_email_verified ? "Terverifikasi" : "Belum terverifikasi"}
            />
          </View>
        ) : null}
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.cardHeading}>
          <Text style={[typography.h3, { color: colors.textPrimary }]}>Ubah Kata Sandi</Text>
          <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
            Kata sandi baru minimal 8 karakter dan mengandung huruf serta angka. Perangkat lain
            akan otomatis keluar setelah perubahan.
          </Text>
        </View>

        <Controller
          control={control}
          name="current_password"
          render={({ field }) => (
            <PasswordField
              label="Kata Sandi Saat Ini"
              required
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              error={errors.current_password?.message}
              placeholder="Masukkan kata sandi saat ini"
              autoComplete="current-password"
              textContentType="password"
            />
          )}
        />

        <Controller
          control={control}
          name="password"
          render={({ field }) => (
            <PasswordField
              label="Kata Sandi Baru"
              required
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              error={errors.password?.message}
              hint="Minimal 8 karakter, kombinasi huruf dan angka."
              placeholder="Buat kata sandi baru"
              autoComplete="new-password"
              textContentType="newPassword"
            />
          )}
        />

        <Controller
          control={control}
          name="confirm_password"
          render={({ field }) => (
            <PasswordField
              label="Konfirmasi Kata Sandi"
              required
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              error={errors.confirm_password?.message}
              placeholder="Ulangi kata sandi baru"
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="done"
              onSubmitEditing={() => void onSubmit()}
            />
          )}
        />

        {formError ? <FormMessage message={formError} /> : null}
        {saved ? (
          <FormMessage
            tone="success"
            message="Kata sandi berhasil diperbarui. Sesi ini tetap aktif; perangkat lain telah dikeluarkan."
          />
        ) : null}

        <Button
          label="Simpan Kata Sandi"
          onPress={() => void onSubmit()}
          loading={isSubmitting}
          disabled={isSubmitting}
          fullWidth
        />
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.cardHeading}>
          <Text style={[typography.h3, { color: colors.textPrimary }]}>Tampilan</Text>
          <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
            Pilih tema terang, gelap, atau ikuti pengaturan perangkat.
          </Text>
        </View>
        <ChoiceChips
          options={THEME_OPTIONS}
          value={themeMode}
          onChange={setThemeMode}
          label="Mode Tema"
        />
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.cardHeading}>
          <Text style={[typography.h3, { color: colors.textPrimary }]}>Sesi</Text>
          <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
            Keluar akan menghapus token dari perangkat ini.
          </Text>
        </View>
        <Button
          label="Keluar"
          variant="outline"
          onPress={() => setLogoutOpen(true)}
          fullWidth
        />
      </View>

      <ConfirmDialog
        visible={logoutOpen}
        title="Keluar dari akun?"
        message="Anda perlu masuk kembali dengan email dan kata sandi untuk mengakses data perusahaan."
        confirmLabel="Ya, Keluar"
        loading={signingOut}
        onConfirm={() => void onLogout()}
        onCancel={() => setLogoutOpen(false)}
      />
    </ScrollView>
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
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.lg,
  },
  cardHeading: {
    gap: spacing.xs,
  },
  identityHead: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
  },
  identityCopy: {
    flex: 1,
    gap: 2,
  },
  infoList: {
    gap: spacing.md,
  },
  infoRow: {
    gap: 2,
  },
});
