import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";

/**
 * Current user plus company/office metadata (`GET /auth/me`).
 *
 * The query key includes the user id so signing in as somebody else never
 * reuses another tenant's cached profile.
 */
export function useMe(userId: string | undefined) {
  return useQuery({
    queryKey: ["auth", "me", userId],
    queryFn: () => api.auth.me(),
    enabled: Boolean(userId),
    staleTime: 60_000,
  });
}
