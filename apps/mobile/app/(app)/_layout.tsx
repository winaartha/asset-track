import { Redirect, Stack } from "expo-router";

import { useSession } from "@/store/auth";
import { isSuperAdmin } from "@/lib/session";

/**
 * Authenticated tenant group (company/office users).
 * Unauthenticated visitors are sent to login; super admins go to their console.
 */
export default function AppLayout() {
  const session = useSession();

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
      }}
    >
      <Stack.Screen name="dashboard" options={{ title: "Dashboard" }} />
      <Stack.Screen name="assets" options={{ title: "Aset" }} />
    </Stack>
  );
}
