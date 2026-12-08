import { zodResolver } from "@hookform/resolvers/zod";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { StyleSheet, Text, View } from "react-native";

import { AuthResult } from "@/components/auth/auth-result";
import { AuthScreen } from "@/components/auth/auth-screen";
import { FormMessage } from "@/components/auth/form-message";
import { PasswordField } from "@/components/auth/password-field";
import { TextLink } from "@/components/auth/text-link";
import { Button, TextField } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { getErrorMessage } from "@/lib/error-message";
import { acceptInvitation } from "@/lib/user-service";
import {
  acceptInvitationSchema,
  type AcceptInvitationFormValues,
} from "@/lib/validation/users";
import { spacing, typography } from "@/theme/tokens";

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

/**
 * Accept-invitation screen (task 3.3). Supports the `?token=` deep link from the
 * invitation email, plus manual token entry when the link is not clickable.
 */
export default function AcceptInvitationScreen() {
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ token?: string | string[] }>();
  const linkedToken = firstParam(params.token);

  const {
    control,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<AcceptInvitationFormValues>({
    resolver: zodResolver(acceptInvitationSchema),
    defaultValues: {
      token: linkedToken,
      name: "",
      password: "",
      confirm_password: "",
    },
    mode: "onTouched",
  });

  const [formError, setFormError] = useState<string | null>(null);
  const [result, setResult] = useState<{ title: string; message: string } | null>(null);

  useEffect(() => {
    if (linkedToken) setValue("token", linkedToken, { shouldValidate: false });
  }, [linkedToken, setValue]);

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);

    try {
      const response = await acceptInvitation({
        token: values.token.trim(),
        name: values.name.trim(),
        password: values.password,
      });
      setResult({
        title: "Akun Aktif",
        message: `${response.message} Masuk memakai email ${response.user.email}.`,
      });
    } catch (error) {
      setFormError(
        getErrorMessage(
          error,
          "Undangan tidak dapat diterima. Periksa kembali token atau minta undangan baru.",
        ),
      );
    }
  });

  if (result) {
    return (
      <AuthScreen title="Undangan Diterima" subtitle="Satu langkah lagi sebelum mulai.">
        <AuthResult
          title={result.title}
          message={result.message}
          primaryLabel="Masuk Sekarang"
          onPrimary={() => router.replace("/(auth)/login")}
        />
      </AuthScreen>
    );
  }

  return (
    <AuthScreen
      title="Terima Undangan"
      subtitle="Aktifkan akunmu memakai token dari email undangan."
      footer={
        <View style={styles.footer}>
          <TextLink label="Kembali ke halaman masuk" onPress={() => router.replace("/(auth)/login")} />
        </View>
      }
    >
      <Controller
        control={control}
        name="token"
        render={({ field }) => (
          <TextField
            label="Token Undangan"
            required
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={errors.token?.message}
            placeholder="Tempel token dari email undangan"
            autoCapitalize="none"
            autoCorrect={false}
            hint={linkedToken ? "Terisi otomatis dari tautan undangan." : undefined}
          />
        )}
      />

      <Controller
        control={control}
        name="name"
        render={({ field }) => (
          <TextField
            label="Nama Lengkap"
            required
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={errors.name?.message}
            placeholder="Nama sesuai identitas"
            autoComplete="name"
            textContentType="name"
            returnKeyType="next"
          />
        )}
      />

      <Controller
        control={control}
        name="password"
        render={({ field }) => (
          <PasswordField
            label="Kata Sandi"
            required
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={errors.password?.message}
            placeholder="Minimal 8 karakter, huruf dan angka"
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="next"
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
            placeholder="Ulangi kata sandi"
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="done"
            onSubmitEditing={() => void onSubmit()}
          />
        )}
      />

      {formError ? <FormMessage message={formError} /> : null}

      <Text style={[typography.caption, { color: colors.textMuted }]}>
        Undangan hanya berlaku sekali dan memiliki masa kedaluwarsa. Jika token sudah tidak
        berlaku, minta admin mengirim undangan baru.
      </Text>

      <Button
        label="Aktifkan Akun"
        onPress={() => void onSubmit()}
        loading={isSubmitting}
        disabled={isSubmitting}
        fullWidth
      />
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  footer: {
    alignItems: "center",
    gap: spacing.xs,
  },
});
