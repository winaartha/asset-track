import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";

import { bindAuthQueryCacheReset } from "@/lib/query-cache-reset";
import { authStore } from "@/store/auth";

/**
 * App-wide providers: TanStack Query for server state and auth hydration from
 * encrypted storage.
 *
 * Defaults are tuned for an online-first mobile app: a short stale window, two
 * retries for transient failures, and no refetch on window focus (mobile has no
 * meaningful window focus).
 */
export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: 2,
            staleTime: 30_000,
            gcTime: 5 * 60_000,
            refetchOnWindowFocus: false,
            refetchOnReconnect: true,
            networkMode: "online",
          },
          mutations: {
            retry: 0,
            networkMode: "online",
          },
        },
      }),
  );

  useEffect(() => {
    const unsubscribe = bindAuthQueryCacheReset(authStore, queryClient);
    void authStore.getState().hydrate();
    return unsubscribe;
  }, [queryClient]);

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
