import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";

import { getErrorMessage } from "@/lib/error-message";
import { bindAuthQueryCacheReset } from "@/lib/query-cache-reset";
import { resolveMutationToast } from "@/lib/toast";
import { authStore } from "@/store/auth";
import { toast } from "@/store/toast";

/**
 * App-wide providers: TanStack Query for server state and auth hydration from
 * encrypted storage.
 *
 * Defaults are tuned for an online-first mobile app: a short stale window, two
 * retries for transient failures, and no refetch on window focus (mobile has no
 * meaningful window focus).
 *
 * A global `MutationCache` reports every server mutation outcome through the
 * floating toast surface (issue #161). Hooks can tune copy or opt out via
 * `meta.toast`; inline field validation and initial GET errors keep their own
 * components.
 */
export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        mutationCache: new MutationCache({
          onSuccess: (_data, _variables, _context, mutation) => {
            const feedback = resolveMutationToast(mutation.meta);
            if (feedback.success === false) return;
            toast.success(feedback.success, {
              title: feedback.successTitle,
            });
          },
          onError: (error, _variables, _context, mutation) => {
            const feedback = resolveMutationToast(mutation.meta);
            if (feedback.error === false) return;
            toast.error(getErrorMessage(error, feedback.error), {
              title: feedback.errorTitle,
            });
          },
        }),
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
