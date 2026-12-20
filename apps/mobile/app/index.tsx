import { Redirect } from "expo-router";

import { isSuperAdmin } from "@/lib/session";
import { useSession } from "@/store/auth";

/** Entry route: redirects by session role, or to login when signed out. */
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
