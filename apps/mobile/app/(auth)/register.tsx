import { zodResolver } from "@hookform/resolvers/zod";
import { router } from "expo-router";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";

import { AuthResult } from "@/components/auth/auth-result";
import { AuthScreen } from "@/components/auth/auth-screen";
import { FormMessage } from "@/components/auth/form-message";
import { PasswordField } from "@/components/auth/password-field";
import { TextLink } from "@/components/auth/text-link";
import { Button, TextField } from "@/components/ui";
import { registerCompany } from "@/lib/auth-service";
import { getErrorMessage } from "@/lib/error-message";
import { registerSchema, type RegisterFormValues } from "@/lib/validation/auth";

export default function RegisterScreen() {
  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      name: "",
      email: "",
      password: "",
      confirm_password: "",
      company_name: "",
      office_name: "",
      office_code: "MAIN",
    },
    mode: "onTouched",
  });

  const [formError, setFormError] = useState<string | null>(null);
  const [registeredEmail, setRegisteredEmail] = useState<string | null>(null);

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);

    try {
      await registerCompany({
        name: values.name.trim(),
        email: values.email.trim(),
        password: values.password,
        company_name: values.company_name.trim(),
        office_name: values.office_name.trim(),
        office_code: values.office_code.trim().toUpperCase(),
      });
      setRegisteredEmail(values.email.trim());
    } catch (error) {
      setFormError(getErrorMessage(error, "Registrasi gagal. Silakan coba lagi."));
    }
  });

  if (registeredEmail) {
    return (
      <AuthScreen title="Daftar Perusahaan">
        <AuthResult
          title="Cek email kamu"
          message={`Kami mengirim tautan verifikasi ke ${registeredEmail}. Buka tautan tersebut (atau tempel tokennya) sebelum masuk.`}
          primaryLabel="Ke Halaman Masuk"
          onPrimary={() => router.replace("/(auth)/login")}
          secondaryLabel="Verifikasi dengan token"
          onSecondary={() => router.push("/(auth)/verify-email")}
        />
      </AuthScreen>
    );
  }

  return (
    <AuthScreen
      title="Daftar Perusahaan"
      subtitle="Buat akun pemilik, perusahaan, dan kantor pertama dalam satu langkah."
      footer={
        <TextLink label="Sudah punya akun? Masuk" onPress={() => router.replace("/(auth)/login")} />
      }
    >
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
            placeholder="Nama lengkap pemilik"
            autoCapitalize="words"
            autoComplete="name"
            textContentType="name"
          />
        )}
      />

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
            hint="Minimal 8 karakter, kombinasi huruf dan angka."
            placeholder="Buat kata sandi"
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
            placeholder="Ulangi kata sandi"
            autoComplete="new-password"
            textContentType="newPassword"
          />
        )}
      />

      <Controller
        control={control}
        name="company_name"
        render={({ field }) => (
          <TextField
            label="Nama Perusahaan"
            required
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={errors.company_name?.message}
            placeholder="Contoh: PT Maju Bersama"
            autoCapitalize="words"
            autoComplete="organization"
          />
        )}
      />

      <Controller
        control={control}
        name="office_name"
        render={({ field }) => (
          <TextField
            label="Nama Kantor Pertama"
            required
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={errors.office_name?.message}
            placeholder="Contoh: Kantor Pusat"
            autoCapitalize="words"
          />
        )}
      />

      <Controller
        control={control}
        name="office_code"
        render={({ field }) => (
          <TextField
            label="Kode Kantor"
            required
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={errors.office_code?.message}
            hint="Kode unik per perusahaan, contoh: MAIN atau JKT-01."
            placeholder="MAIN"
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={32}
          />
        )}
      />

      {formError ? <FormMessage message={formError} /> : null}

      <Button
        label="Daftar"
        onPress={() => void onSubmit()}
        loading={isSubmitting}
        disabled={isSubmitting}
        fullWidth
      />
    </AuthScreen>
  );
}
