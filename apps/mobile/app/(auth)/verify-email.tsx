import { useLocalSearchParams } from "expo-router";

import { PlaceholderScreen } from "@/components/placeholder-screen";

export default function VerifyEmailScreen() {
  const { token } = useLocalSearchParams<{ token?: string }>();

  return (
    <PlaceholderScreen
      title="Verifikasi Email"
      description={
        token
          ? "Token verifikasi diterima dari tautan email; pemrosesan menyusul di modul 02."
          : "Buka tautan verifikasi dari email kamu untuk mengaktifkan akun."
      }
    />
  );
}
