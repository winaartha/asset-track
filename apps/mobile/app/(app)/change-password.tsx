import { zodResolver } from "@hookform/resolvers/zod";
import { router } from "expo-router";
import { Controller, useForm } from "react-hook-form";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { PasswordField } from "@/components/auth/password-field";
import { Button } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { changePassword } from "@/lib/auth-service";
import { getErrorMessage } from "@/lib/error-message";
import { changePasswordSchema, type ChangePasswordFormValues } from "@/lib/validation/auth";
import { useSession } from "@/store/auth";
import { toast } from "@/store/toast";
import { radii, spacing, typography } from "@/theme/tokens";

export default function ChangePasswordScreen() {
  const session = useSession();
  const { colors } = useTheme();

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

  const onSubmit = handleSubmit(async (values) => {
    try {
      await changePassword({
        current_password: values.current_password,
        new_password: values.password,
      });
      reset({ current_password: "", password: "", confirm_password: "" });
      toast.success("Kata sandi diperbarui. Perangkat lain sudah dikeluarkan.");
      router.back();
    } catch (error) {
      toast.error(getErrorMessage(error, "Kata sandi gagal diubah. Silakan coba lagi."));
    }
  });

  if (!session) return null;

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.cardHeading}>
          <Text style={[typography.h3, { color: colors.textPrimary }]}>Ubah Kata Sandi</Text>
          <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
            Minimal 8 karakter, berisi huruf dan angka. Perangkat lain otomatis keluar setelah
            diganti.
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

        <Button
          label="Simpan Kata Sandi"
          onPress={() => void onSubmit()}
          loading={isSubmitting}
          disabled={isSubmitting}
          fullWidth
        />
      </View>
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
});
