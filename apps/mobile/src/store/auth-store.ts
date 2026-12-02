/**
 * Auth state as a framework-agnostic Zustand store.
 *
 * Created through a factory with injected persistence so it can be unit tested
 * with in-memory storage; `store/auth.ts` wires the real Expo-backed adapters.
 */

import { createStore } from "zustand/vanilla";

import type { KeyValueStorage } from "../lib/key-value.ts";
import type { TokenStore, TokenPair } from "../lib/token-store.ts";
import { parseSession, type Session } from "../lib/session.ts";

export const SESSION_STORAGE_KEY = "assettrack.session";

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

export type AuthState = {
  /** `loading` until `hydrate()` finishes, so guards never flash a redirect. */
  status: AuthStatus;
  session: Session | null;
  hydrate(): Promise<void>;
  signIn(session: Session, tokens: TokenPair): Promise<void>;
  signOut(): Promise<void>;
  setSession(session: Session | null): void;
};

export type AuthPersistence = {
  tokenStore: TokenStore;
  sessionStore: KeyValueStorage;
};

export function createAuthStore(persistence: AuthPersistence) {
  const { tokenStore, sessionStore } = persistence;

  return createStore<AuthState>()((set) => ({
    status: "loading",
    session: null,

    async hydrate() {
      const [rawSession, refreshToken] = await Promise.all([
        sessionStore.getItem(SESSION_STORAGE_KEY),
        tokenStore.getRefreshToken(),
      ]);

      const session = parseSession(rawSession);
      const authenticated = Boolean(session) && Boolean(refreshToken);

      if (!authenticated) {
        // Drop partial leftovers so the next start is clean.
        await Promise.all([
          tokenStore.clear(),
          sessionStore.removeItem(SESSION_STORAGE_KEY),
        ]).catch(() => undefined);
      }

      set({
        session: authenticated ? session : null,
        status: authenticated ? "authenticated" : "unauthenticated",
      });
    },

    async signIn(session, tokens) {
      await tokenStore.setTokens(tokens);
      await sessionStore.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
      set({ session, status: "authenticated" });
    },

    async signOut() {
      await Promise.all([
        tokenStore.clear(),
        sessionStore.removeItem(SESSION_STORAGE_KEY),
      ]).catch(() => undefined);
      set({ session: null, status: "unauthenticated" });
    },

    setSession(session) {
      set({ session, status: session ? "authenticated" : "unauthenticated" });
    },
  }));
}

