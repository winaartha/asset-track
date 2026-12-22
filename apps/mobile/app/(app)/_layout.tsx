import { Redirect, Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useLocalNotifications } from "@/hooks/use-local-notifications";
import { useTheme } from "@/hooks/use-theme";
import { isSuperAdmin } from "@/lib/session";
import { useSession } from "@/store/auth";
import { fontFamilies, fontSizes } from "@/theme/tokens";

/** Authenticated tenant group: guests go to login, super admins to their console. */
export default function AppLayout() {
  const session = useSession();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  useLocalNotifications(session);

  if (!session) {
    return <Redirect href="/(auth)/login" />;
  }

  if (isSuperAdmin(session)) {
    return <Redirect href="/(super-admin)/companies" />;
  }

  return (
    <Stack
      screenOptions={{
        headerShown: true,
        headerBackTitle: "Kembali",
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.textPrimary,
        headerTitleStyle: { fontFamily: fontFamilies.display, fontSize: fontSizes.header },
        headerShadowVisible: false,
        contentStyle: {
          backgroundColor: colors.background,
          paddingBottom: insets.bottom,
        },
        animation: "slide_from_right",
      }}
    >
      <Stack.Screen
        name="(tabs)"
        options={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background, paddingBottom: 0 },
        }}
      />
      <Stack.Screen name="users" options={{ title: "Anggota & Undangan" }} />
      <Stack.Screen
        name="invite-member"
        options={{ title: "Undang Anggota" }}
      />
      <Stack.Screen name="profile" options={{ title: "Profile & Settings" }} />
      <Stack.Screen
        name="change-password"
        options={{ title: "Ubah Kata Sandi" }}
      />
      <Stack.Screen
        name="scan"
        options={{
          title: "Scan QR",
          presentation: "modal",
          animation: "slide_from_bottom",
        }}
      />
      <Stack.Screen name="company" options={{ title: "Profil Perusahaan" }} />
      <Stack.Screen name="offices" options={{ title: "Kantor Cabang" }} />
      <Stack.Screen name="notifications" options={{ title: "Notifikasi" }} />
      <Stack.Screen name="subscription" options={{ title: "Langganan" }} />
      <Stack.Screen name="invoices" options={{ title: "Riwayat Invoice" }} />
      <Stack.Screen name="reports" options={{ title: "Laporan" }} />
      <Stack.Screen
        name="depreciation"
        options={{ title: "Ringkasan Penyusutan" }}
      />
      <Stack.Screen name="assets/new" options={{ title: "Tambah Aset" }} />
      <Stack.Screen name="assets/[id]/index" options={{ title: "Detail Aset" }} />
      <Stack.Screen name="assets/[id]/edit" options={{ title: "Edit Aset" }} />
      <Stack.Screen
        name="borrowings/new"
        options={{ title: "Ajukan Peminjaman" }}
      />
      <Stack.Screen
        name="borrowings/[id]"
        options={{ title: "Detail Peminjaman" }}
      />
    </Stack>
  );
}
