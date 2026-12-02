import { Redirect, Stack } from "expo-router";

import { getSession, isSuperAdmin } from "@/lib/session";

/**
 * Conditional platform console. Only `super_admin` may enter; everyone else is
 * redirected to the tenant app.
 */
export default function SuperAdminLayout() {
  const session = getSession();

  if (!isSuperAdmin(session)) {
    return <Redirect href="/(app)/dashboard" />;
  }

  return (
    <Stack screenOptions={{ headerShown: true, headerBackTitle: "Kembali" }}>
      <Stack.Screen name="companies" options={{ title: "Perusahaan Tenant" }} />
    </Stack>
  );
}
