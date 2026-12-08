/**
 * Single HTTP client used by every screen.
 *
 * Tokens come from encrypted storage; a `401` triggers one refresh attempt
 * (single-flight, so parallel failures share one `/auth/refresh`) and, when
 * that fails, the session is cleared so the route guards send the user back to
 * login.
 */

import { API_ROUTES, type TokenPair as ApiTokenPair } from "@asset-track/api-client";

import { API_BASE_URL, API_PREFIX } from "@/constants/env";
import { createHttpClient } from "@/lib/http";
import { tokenStore } from "@/lib/runtime";
import { createSingleFlightTokenRefresh } from "@/lib/token-refresh";
import { authStore } from "@/store/auth";

type RefreshHandler = () => Promise<string | null>;

let refreshHandler: RefreshHandler | null = null;

/**
 * Register the token-refresh implementation once the auth module exists.
 * Without a handler, a `401` simply signs the user out.
 */
export function setTokenRefreshHandler(handler: RefreshHandler | null): void {
  refreshHandler = handler;
}

export const apiClient = createHttpClient({
  baseUrl: API_BASE_URL,
  apiPrefix: API_PREFIX,
  getAccessToken: () => tokenStore.getAccessToken(),
  refreshAccessToken: async () => (refreshHandler ? refreshHandler() : null),
  onUnauthorized: () => authStore.getState().signOut(),
});

const tokenRefresher = createSingleFlightTokenRefresh({
  tokenStore,
  refreshTokens: async (refreshToken) => {
    // `auth: false` keeps this call out of the 401 interceptor, so a rejected
    // refresh cannot recurse into another refresh.
    const issued = await apiClient.post<ApiTokenPair>(
      API_ROUTES.auth.refresh,
      { refresh_token: refreshToken },
      { auth: false },
    );

    return {
      accessToken: issued.access_token,
      refreshToken: issued.refresh_token,
    };
  },
  onFailure: () => authStore.getState().signOut(),
});

setTokenRefreshHandler(() => tokenRefresher.refresh());

