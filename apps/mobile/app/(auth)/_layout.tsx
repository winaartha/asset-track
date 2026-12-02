import { Redirect, Stack } from "expo-router";

import { getSession, isTenantUser } from "@/lib/session";

/**
 * Public group: login, register, email verification and password reset.
 * Authenticated tenant users are bounced to the app group.
 */
export default function AuthLayout() {
  const session = getSession();

  if (isTenantUser(session)) {
    return <Redirect href="/(app)/dashboard" />;
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="login" />
      <Stack.Screen name="register" />
      <Stack.Screen name="verify-email" />
      <Stack.Screen name="reset-password" />
    </Stack>
  );
}
