import { zodResolver } from "@hookform/resolvers/zod";
import { router } from "expo-router";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { StyleSheet, View } from "react-native";

import { AuthScreen } from "@/components/auth/auth-screen";
import { FormMessage } from "@/components/auth/form-message";
import { PasswordField } from "@/components/auth/password-field";
import { TextLink } from "@/components/auth/text-link";
import { Button, TextField } from "@/components/ui";
import { ApiError } from "@/lib/api-error";
import { signInWithPassword } from "@/lib/auth-service";
import { getErrorMessage } from "@/lib/error-message";
import { loginSchema, type LoginFormValues } from "@/lib/validation/auth";
import { spacing } from "@/theme/tokens";

export default function LoginScreen() {
  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
    mode: "onTouched",
  });

  const [formError, setFormError] = useState<string | null>(null);
  const [needsVerification, setNeedsVerification] = useState(false);

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    setNeedsVerification(false);

    try {
      await signInWithPassword({ email: values.email.trim(), password: values.password });
      // `(auth)/_layout.tsx` redirects as soon as the session is stored.
    } catch (error) {
      setNeedsVerification(error instanceof ApiError && error.code === "EMAIL_NOT_VERIFIED");
      setFormError(getErrorMessage(error, "Tidak dapat masuk. Silakan coba lagi."));
    }
  });

  return (
    <AuthScreen
      title="Masuk"
      subtitle="Kelola aset perusahaanmu dari mana saja."
      footer={
        <View style={styles.footerRow}>
          <TextLink label="Belum punya akun? Daftar" onPress={() => router.push("/(auth)/register")} />
          <TextLink
            label="Punya token undangan? Terima undangan"
            onPress={() => router.push("/(auth)/accept-invitation")}
          />
        </View>
      }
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
            placeholder="Masukkan kata sandi"
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="done"
            onSubmitEditing={() => void onSubmit()}
          />
        )}
      />

      <TextLink
        label="Lupa kata sandi?"
        onPress={() => router.push("/(auth)/forgot-password")}
        style={styles.forgot}
      />

      {formError ? <FormMessage message={formError} /> : null}

      {needsVerification ? (
        <TextLink
          label="Buka halaman verifikasi email"
          onPress={() => router.push("/(auth)/verify-email")}
        />
      ) : null}

      <Button
        label="Masuk"
        onPress={() => void onSubmit()}
        loading={isSubmitting}
        disabled={isSubmitting}
        fullWidth
      />
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  footerRow: {
    alignItems: "center",
    gap: spacing.xs,
  },
  forgot: {
    alignSelf: "flex-end",
  },
});
