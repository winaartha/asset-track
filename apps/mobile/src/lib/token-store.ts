/**
 * Access/refresh token persistence.
 *
 * Tokens are never kept in the Zustand store (state is easy to log or serialise
 * accidentally); they live in encrypted storage and are read on demand by the
 * HTTP client.
 */

import type { KeyValueStorage } from "./key-value.ts";

export const ACCESS_TOKEN_KEY = "assettrack.access_token";
export const REFRESH_TOKEN_KEY = "assettrack.refresh_token";

export type TokenPair = {
  accessToken: string;
  refreshToken: string | null;
};

export type TokenStore = {
  getAccessToken(): Promise<string | null>;
  getRefreshToken(): Promise<string | null>;
  setTokens(tokens: TokenPair): Promise<void>;
  clear(): Promise<void>;
};

export function createTokenStore(storage: KeyValueStorage): TokenStore {
  return {
    getAccessToken() {
      return storage.getItem(ACCESS_TOKEN_KEY);
    },
    getRefreshToken() {
      return storage.getItem(REFRESH_TOKEN_KEY);
    },
    async setTokens({ accessToken, refreshToken }) {
      await storage.setItem(ACCESS_TOKEN_KEY, accessToken);
      if (refreshToken) {
        await storage.setItem(REFRESH_TOKEN_KEY, refreshToken);
      } else {
        await storage.removeItem(REFRESH_TOKEN_KEY);
      }
    },
    async clear() {
      await Promise.all([
        storage.removeItem(ACCESS_TOKEN_KEY),
        storage.removeItem(REFRESH_TOKEN_KEY),
      ]);
    },
  };
}

