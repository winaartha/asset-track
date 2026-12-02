import { Redirect, Stack } from "expo-router";

import { getSession, isSuperAdmin } from "@/lib/session";

/**
 * Authenticated tenant group (company/office users).
 * Super admins are redirected to their own console.
 */
export default function AppLayout() {
  const session = getSession();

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
