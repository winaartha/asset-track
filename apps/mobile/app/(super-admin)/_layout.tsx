import { Redirect, Stack } from "expo-router";

import { useSession } from "@/store/auth";
import { isSuperAdmin } from "@/lib/session";

/**
 * Conditional platform console. Unauthenticated visitors are sent to login and
 * tenant users to their own app; only `super_admin` may enter.
 */
export default function SuperAdminLayout() {
  const session = useSession();

  if (!session) {
    return <Redirect href="/(auth)/login" />;
  }

  if (!isSuperAdmin(session)) {
    return <Redirect href="/(app)/(tabs)/home" />;
  }

  return (
    <Stack
      screenOptions={{
        headerShown: true,
        headerBackTitle: "Kembali",
        animation: "slide_from_right",
      }}
    >
      <Stack.Screen name="companies" options={{ title: "Perusahaan Tenant" }} />
      <Stack.Screen name="companies/[id]" options={{ title: "Detail Subscription" }} />
      <Stack.Screen name="plans" options={{ title: "Konfigurasi Paket" }} />
    </Stack>
  );
}
