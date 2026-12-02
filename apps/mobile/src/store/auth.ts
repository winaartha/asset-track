/**
 * App-wired auth store plus React hooks.
 *
 * `authStore` is the single source of truth for the active session; route
 * guards subscribe through `useSession()` so they re-evaluate on sign in/out.
 */

import { useStore } from "zustand";

import { tokenStore } from "../lib/runtime.ts";
import { appStorage } from "../lib/storage.ts";
import type { Session } from "../lib/session.ts";
import { createAuthStore, type AuthState, type AuthStatus } from "./auth-store.ts";

export const authStore = createAuthStore({ tokenStore, sessionStore: appStorage });

export function useAuthStore<T>(selector: (state: AuthState) => T): T {
  return useStore(authStore, selector);
}

export function useSession(): Session | null {
  return useAuthStore((state) => state.session);
}

export function useAuthStatus(): AuthStatus {
  return useAuthStore((state) => state.status);
}

/** Non-reactive snapshot for imperative code (HTTP client, interceptors). */
export function getSessionSnapshot(): Session | null {
  return authStore.getState().session;
}

export function getCompanyIdSnapshot(): string | null {
  return authStore.getState().session?.companyId ?? null;
}

