import { zodResolver } from "@hookform/resolvers/zod";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { StyleSheet, View } from "react-native";

import { AuthResult } from "@/components/auth/auth-result";
import { AuthScreen } from "@/components/auth/auth-screen";
import { TextLink } from "@/components/auth/text-link";
import { Button, ErrorState, LoadingState, TextField } from "@/components/ui";
import { requestEmailVerification } from "@/lib/auth-service";
import { getErrorMessage } from "@/lib/error-message";
import { verifyEmailSchema, type VerifyEmailFormValues } from "@/lib/validation/auth";
import { toast } from "@/store/toast";

type Status = "idle" | "verifying" | "success" | "error";

function firstParam(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default function VerifyEmailScreen() {
  const params = useLocalSearchParams<{ token?: string | string[] }>();
  const providedToken = firstParam(params.token);

  const [status, setStatus] = useState<Status>(providedToken ? "verifying" : "idle");
  const [successMessage, setSuccessMessage] = useState("");
  const [serverError, setServerError] = useState<string | null>(null);
  const autoVerifiedToken = useRef<string | null>(null);

  const {
    control,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<VerifyEmailFormValues>({
    resolver: zodResolver(verifyEmailSchema),
    defaultValues: { token: providedToken ?? "" },
    mode: "onTouched",
  });

  async function verify(token: string) {
    setStatus("verifying");
    setServerError(null);

    try {
      const response = await requestEmailVerification(token);
      setSuccessMessage(response.message);
      setStatus("success");
      toast.success(response.message || "Email berhasil diverifikasi.");
    } catch (error) {
      const message = getErrorMessage(error, "Verifikasi email gagal. Coba lagi.");
      setServerError(message);
      setStatus("error");
      toast.error(message);
    }
  }

  useEffect(() => {
    if (!providedToken || autoVerifiedToken.current === providedToken) return;
    autoVerifiedToken.current = providedToken;
    setValue("token", providedToken);
    void verify(providedToken);
    // `verify` only depends on state setters; run once per distinct token.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [providedToken]);

  const onSubmit = handleSubmit((values) => verify(values.token.trim()));

  if (status === "verifying") {
    return (
      <AuthScreen title="Verifikasi Email" subtitle="Mohon tunggu sebentar.">
        <LoadingState rows={2} label="Memverifikasi email" />
      </AuthScreen>
    );
  }

  if (status === "success") {
    return (
      <AuthScreen title="Verifikasi Email">
        <AuthResult
          title="Email terverifikasi"
          message={successMessage || "Email kamu berhasil diverifikasi. Silakan masuk."}
          primaryLabel="Masuk"
          onPrimary={() => router.replace("/(auth)/login")}
        />
      </AuthScreen>
    );
  }

  if (status === "error" && providedToken && serverError) {
    return (
      <AuthScreen title="Verifikasi Email">
        <ErrorState
          title="Verifikasi Gagal"
          message={serverError}
          onRetry={() => void verify(providedToken)}
          retryLabel="Coba Lagi"
        />
        <View style={styles.linkGroup}>
          <TextLink
            label="Gunakan token lain"
            onPress={() => {
              setStatus("idle");
              setServerError(null);
            }}
          />
          <TextLink label="Kembali ke Masuk" onPress={() => router.replace("/(auth)/login")} />
        </View>
      </AuthScreen>
    );
  }

  return (
    <AuthScreen
      title="Verifikasi Email"
      subtitle={
        providedToken
          ? "Tempel token verifikasi dari email jika tautan otomatis tidak berhasil."
          : "Buka tautan verifikasi di email, atau tempel token verifikasi di bawah ini."
      }
      footer={<TextLink label="Kembali ke Masuk" onPress={() => router.replace("/(auth)/login")} />}
    >
      <Controller
        control={control}
        name="token"
        render={({ field }) => (
          <TextField
            label="Token Verifikasi"
            required
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={errors.token?.message}
            hint="Token ada di dalam email verifikasi AssetTrack."
            placeholder="Tempel token verifikasi"
            autoCapitalize="none"
            autoCorrect={false}
          />
        )}
      />

      <Button
        label="Verifikasi Email"
        onPress={() => void onSubmit()}
        loading={isSubmitting}
        disabled={isSubmitting}
        fullWidth
      />
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  linkGroup: {
    gap: 4,
  },
});
