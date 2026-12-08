import { Redirect } from "expo-router";

import { isSuperAdmin } from "@/lib/session";
import { useSession } from "@/store/auth";

/**
 * Entry route: sends the user to the correct group based on the session role.
 * Falls back to `(auth)/login` when there is no session.
 */
export default function Index() {
  const session = useSession();

  if (!session) {
    return <Redirect href="/(auth)/login" />;
  }

  if (isSuperAdmin(session)) {
    return <Redirect href="/(super-admin)/companies" />;
  }

  return <Redirect href="/(app)/(tabs)/home" />;
}
