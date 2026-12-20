import { zodResolver } from "@hookform/resolvers/zod";
import { router } from "expo-router";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";

import { AuthResult } from "@/components/auth/auth-result";
import { AuthScreen } from "@/components/auth/auth-screen";
import { TextLink } from "@/components/auth/text-link";
import { Button, TextField } from "@/components/ui";
import { requestPasswordReset } from "@/lib/auth-service";
import { getErrorMessage } from "@/lib/error-message";
import { forgotPasswordSchema, type ForgotPasswordFormValues } from "@/lib/validation/auth";
import { toast } from "@/store/toast";

export default function ForgotPasswordScreen() {
  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
    mode: "onTouched",
  });

  const [requestedEmail, setRequestedEmail] = useState<string | null>(null);

  const onSubmit = handleSubmit(async (values) => {
    try {
      await requestPasswordReset(values.email.trim());
      setRequestedEmail(values.email.trim());
      toast.success("Permintaan reset kata sandi berhasil dikirim.");
    } catch (error) {
      toast.error(getErrorMessage(error, "Permintaan reset gagal. Silakan coba lagi."));
    }
  });

  if (requestedEmail) {
    return (
      <AuthScreen title="Lupa Kata Sandi">
        <AuthResult
          tone="info"
          title="Periksa email kamu"
          message={`Jika ${requestedEmail} terdaftar, kami telah mengirim tautan reset kata sandi. Tautan berlaku terbatas dan hanya bisa dipakai sekali.`}
          primaryLabel="Kembali ke Masuk"
          onPrimary={() => router.replace("/(auth)/login")}
          secondaryLabel="Sudah punya token? Reset kata sandi"
          onSecondary={() => router.push("/(auth)/reset-password")}
        />
      </AuthScreen>
    );
  }

  return (
    <AuthScreen
      title="Lupa Kata Sandi"
      subtitle="Masukkan email akunmu. Kami akan mengirim tautan untuk membuat kata sandi baru."
      footer={<TextLink label="Kembali ke Masuk" onPress={() => router.replace("/(auth)/login")} />}
    >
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
            placeholder="nama@perusahaan.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
            returnKeyType="done"
            onSubmitEditing={() => void onSubmit()}
          />
        )}
      />

      <Button
        label="Kirim Tautan Reset"
        onPress={() => void onSubmit()}
        loading={isSubmitting}
        disabled={isSubmitting}
        fullWidth
      />
    </AuthScreen>
  );
}
