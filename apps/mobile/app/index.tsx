import { Redirect } from "expo-router";

import { getSession, isSuperAdmin } from "@/lib/session";

/**
 * Entry route: sends the user to the correct group based on the session role.
 * Falls back to `(auth)/login` while authentication is not implemented yet.
 */
export default function Index() {
  const session = getSession();

  if (!session) {
    return <Redirect href="/(auth)/login" />;
  }

  if (isSuperAdmin(session)) {
    return <Redirect href="/(super-admin)/companies" />;
  }

  return <Redirect href="/(app)/dashboard" />;
}
