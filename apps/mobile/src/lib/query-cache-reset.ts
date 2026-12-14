/**
 * Reset cached server state whenever the authenticated user leaves or changes.
 *
 * Subscribes to the auth store so manual logout, 401 refresh failure, or
 * switching accounts on one device cancels in-flight queries and wipes the
 * TanStack Query cache before another tenant session can read stale data.
 */

import type { StoreApi } from "zustand/vanilla";

import type { AuthState } from "../store/auth-store.ts";

export type QueryCacheController = {
  cancelQueries(): Promise<void> | void;
  clear(): void;
};

export function bindAuthQueryCacheReset(
  store: StoreApi<AuthState>,
  queryClient: QueryCacheController,
): () => void {
  let previousUserId = store.getState().session?.user.id ?? null;

  return store.subscribe((state) => {
    const nextUserId = state.session?.user.id ?? null;
    if (previousUserId !== null && nextUserId !== previousUserId) {
      void Promise.resolve(queryClient.cancelQueries()).catch(() => undefined);
      queryClient.clear();
    }
    previousUserId = nextUserId;
  });
}
