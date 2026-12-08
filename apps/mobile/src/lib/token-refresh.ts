/**
 * Single-flight refresh-token rotation.
 *
 * Several requests can hit `401` at the same time (e.g. the first screen after
 * an access token expires fires a list + a detail query). The backend rotates
 * the refresh token on every use, so parallel refreshes would revoke each
 * other. `createSingleFlightTokenRefresh` keeps one in-flight promise and makes
 * every caller await the same result.
 *
 * Pure module: storage and the network call are injected, so it can be unit
 * tested in Node without Expo native modules.
 */

import type { TokenPair, TokenStore } from "./token-store.ts";

/** Exchange a refresh token for a fresh access/refresh pair. */
export type RefreshTokens = (refreshToken: string) => Promise<TokenPair>;

export type SingleFlightRefreshOptions = {
  tokenStore: TokenStore;
  refreshTokens: RefreshTokens;
  /** Clear the session/route state after an unrecoverable refresh failure. */
  onFailure?: () => Promise<void> | void;
};

export type TokenRefresher = {
  /** Resolve to the new access token, or `null` when the session must end. */
  refresh(): Promise<string | null>;
};

export function createSingleFlightTokenRefresh(
  options: SingleFlightRefreshOptions,
): TokenRefresher {
  let inFlight: Promise<string | null> | null = null;

  async function endSession(): Promise<void> {
    // Every step is best-effort: the caller still needs `null` so the HTTP
    // client throws the original `ApiError` instead of a storage error.
    try {
      await options.tokenStore.clear();
    } catch {
      // Ignore storage failures.
    }
    try {
      await options.onFailure?.();
    } catch {
      // Ignore sign-out failures.
    }
  }

  async function run(): Promise<string | null> {
    try {
      const refreshToken = await options.tokenStore.getRefreshToken();
      if (!refreshToken) {
        await endSession();
        return null;
      }

      const tokens = await options.refreshTokens(refreshToken);
      await options.tokenStore.setTokens(tokens);
      return tokens.accessToken;
    } catch {
      await endSession();
      return null;
    }
  }

  return {
    refresh() {
      if (!inFlight) {
        inFlight = run().finally(() => {
          inFlight = null;
        });
      }
      return inFlight;
    },
  };
}
