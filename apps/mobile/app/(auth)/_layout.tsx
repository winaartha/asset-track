import { Redirect, Stack } from "expo-router";

import { useSession } from "@/store/auth";
import { isSuperAdmin, isTenantUser } from "@/lib/session";

/**
 * Public group: login, register, email verification and password reset.
 * Already-authenticated users are bounced to their respective group.
 */
export default function AuthLayout() {
  const session = useSession();

  if (isSuperAdmin(session)) {
    return <Redirect href="/(super-admin)/companies" />;
  }

  if (isTenantUser(session)) {
    return <Redirect href="/(app)/(tabs)/home" />;
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: "fade",
      }}
    >
      <Stack.Screen name="login" />
      <Stack.Screen name="register" />
      <Stack.Screen name="forgot-password" />
      <Stack.Screen name="verify-email" />
      <Stack.Screen name="reset-password" />
      <Stack.Screen name="accept-invitation" />
    </Stack>
  );
}
