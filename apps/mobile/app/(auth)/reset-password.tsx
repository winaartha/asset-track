import { zodResolver } from "@hookform/resolvers/zod";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";

import { AuthResult } from "@/components/auth/auth-result";
import { AuthScreen } from "@/components/auth/auth-screen";
import { FormMessage } from "@/components/auth/form-message";
import { PasswordField } from "@/components/auth/password-field";
import { TextLink } from "@/components/auth/text-link";
import { Button, TextField } from "@/components/ui";
import { resetPassword } from "@/lib/auth-service";
import { getErrorMessage } from "@/lib/error-message";
import { resetPasswordSchema, type ResetPasswordFormValues } from "@/lib/validation/auth";

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

export default function ResetPasswordScreen() {
  const params = useLocalSearchParams<{ token?: string | string[] }>();
  const providedToken = firstParam(params.token);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: {
      token: providedToken,
      password: "",
      confirm_password: "",
    },
    mode: "onTouched",
  });

  const [formError, setFormError] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);

    try {
      await resetPassword({
        token: values.token.trim(),
        new_password: values.password,
      });
      setCompleted(true);
    } catch (error) {
      setFormError(getErrorMessage(error, "Reset kata sandi gagal. Silakan coba lagi."));
    }
  });

  if (completed) {
    return (
      <AuthScreen title="Reset Kata Sandi">
        <AuthResult
          title="Kata sandi diperbarui"
          message="Kata sandi baru sudah tersimpan. Silakan masuk menggunakan kata sandi tersebut."
          primaryLabel="Masuk"
          onPrimary={() => router.replace("/(auth)/login")}
        />
      </AuthScreen>
    );
  }

  return (
    <AuthScreen
      title="Reset Kata Sandi"
      subtitle="Tempel token dari email reset, lalu tentukan kata sandi baru."
      footer={
        <TextLink
          label="Belum menerima email? Kirim ulang"
          onPress={() => router.replace("/(auth)/forgot-password")}
        />
      }
    >
      <Controller
        control={control}
        name="token"
        render={({ field }) => (
          <TextField
            label="Token Reset"
            required
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={errors.token?.message}
            hint="Token ada di dalam email reset kata sandi."
            placeholder="Tempel token reset"
            autoCapitalize="none"
            autoCorrect={false}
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

      <Button
        label="Simpan Kata Sandi Baru"
        onPress={() => void onSubmit()}
        loading={isSubmitting}
        disabled={isSubmitting}
        fullWidth
      />
    </AuthScreen>
  );
}
