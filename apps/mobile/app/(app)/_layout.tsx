import { Redirect, Stack } from "expo-router";

import { useTheme } from "@/hooks/use-theme";
import { isSuperAdmin } from "@/lib/session";
import { useSession } from "@/store/auth";
import { fontFamilies } from "@/theme/tokens";

/**
 * Authenticated tenant group (company/office users).
 * Unauthenticated visitors are sent to login; super admins go to their console.
 *
 * The tab shell lives in `(tabs)`; every other route here pushes above the tab
 * bar with a back button (member management, invitations, profile, scanner).
 */
export default function AppLayout() {
  const session = useSession();
  const { colors } = useTheme();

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
        headerTitleStyle: { fontFamily: fontFamilies.display, fontSize: 17 },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="users" options={{ title: "Anggota & Undangan" }} />
      <Stack.Screen
        name="invite-member"
        options={{ title: "Undang Anggota" }}
      />
      <Stack.Screen name="profile" options={{ title: "Profile & Settings" }} />
      <Stack.Screen
        name="scan"
        options={{ title: "Scan QR", presentation: "modal" }}
      />
      <Stack.Screen name="company" options={{ title: "Profil Perusahaan" }} />
      <Stack.Screen name="offices" options={{ title: "Kantor Cabang" }} />
      <Stack.Screen name="notifications" options={{ title: "Notifikasi" }} />
      <Stack.Screen name="subscription" options={{ title: "Langganan" }} />
      <Stack.Screen name="reports" options={{ title: "Laporan" }} />
      <Stack.Screen
        name="depreciation"
        options={{ title: "Ringkasan Penyusutan" }}
      />
      <Stack.Screen name="assets/new" options={{ title: "Tambah Aset" }} />
      <Stack.Screen
        name="assets/[id]/index"
        options={{ title: "Detail Aset" }}
      />
      <Stack.Screen name="assets/[id]/edit" options={{ title: "Edit Aset" }} />
      <Stack.Screen
        name="borrowings/new"
        options={{ title: "Ajukan Peminjaman" }}
      />
      <Stack.Screen
        name="borrowings/[id]/index"
        options={{ title: "Detail Peminjaman" }}
      />
      <Stack.Screen
        name="borrowings/[id]/receive"
        options={{ title: "Scan Serah Terima" }}
      />
    </Stack>
  );
}
