/**
 * Public entrypoint for the generated AssetTrack API client.
 *
 * `src/generated/schema.d.ts` is produced by `npm run generate:api-client`
 * (task 3.3) from the FastAPI `/openapi.json` schema. This module re-exports
 * the generated DTOs and wraps them in a tiny, dependency-free endpoint client
 * so screens never hand-write response shapes.
 *
 * Usage from `apps/mobile`:
 *
 *   import { createApiClient } from "@asset-track/api-client";
 *   import { apiClient } from "@/lib/api-client";
 *
 *   const api = createApiClient(apiClient);
 *   const health = await api.health.get();
 *   await api.auth.login({ email, password });
 */

import type { components, operations, paths } from "./generated/schema";

export type { components, operations, paths };

/** Version prefix owned by the backend router and `apps/mobile`'s HTTP client. */
export const API_V1_PREFIX = "/api/v1" as const;

/**
 * Generated paths with the `/api/v1` prefix stripped.
 *
 * `apps/mobile`'s `HttpClient` already prepends the prefix, so its call sites
 * use these relative paths (`/health`, `/auth/login`, ...).
 */
export type ApiRoutes = {
  [Path in keyof paths as Path extends `${typeof API_V1_PREFIX}${infer Route}`
    ? Route
    : never]: paths[Path];
};

/** Relative endpoint paths, checked against the generated schema at compile time. */
export const API_ROUTES = {
  health: "/health",
  auth: {
    register: "/auth/register",
    login: "/auth/login",
    refresh: "/auth/refresh",
    logout: "/auth/logout",
    verifyEmail: "/auth/verify-email",
    forgotPassword: "/auth/forgot-password",
    resetPassword: "/auth/reset-password",
    me: "/auth/me",
  },
} as const satisfies {
  health: keyof ApiRoutes;
  auth: Record<string, keyof ApiRoutes>;
};

type AuthRoutes = (typeof API_ROUTES)["auth"];
export type ApiRoute = (typeof API_ROUTES)["health"] | AuthRoutes[keyof AuthRoutes];

export type HealthResponse = components["schemas"]["HealthResponse"];
export type HealthComponents = components["schemas"]["HealthComponents"];
export type HealthStatus = HealthResponse["status"];

export type RegisterRequest = components["schemas"]["RegisterRequest"];
export type RegisterResponse = components["schemas"]["RegisterResponse"];
export type LoginRequest = components["schemas"]["LoginRequest"];
export type LoginResponse = components["schemas"]["LoginResponse"];
export type RefreshTokenRequest = components["schemas"]["RefreshTokenRequest"];
export type TokenPair = components["schemas"]["TokenPair"];
export type LogoutRequest = components["schemas"]["LogoutRequest"];
export type VerifyEmailRequest = components["schemas"]["VerifyEmailRequest"];
export type ForgotPasswordRequest = components["schemas"]["ForgotPasswordRequest"];
export type ResetPasswordRequest = components["schemas"]["ResetPasswordRequest"];
export type MessageResponse = components["schemas"]["MessageResponse"];
export type UserProfile = components["schemas"]["UserProfile"];
export type UserRole = components["schemas"]["UserRole"];
export type MeResponse = components["schemas"]["MeResponse"];

/** Per-call overrides (public endpoint, cancellation). */
export type ApiRequestOptions = {
  /** Set `false` for public endpoints (login, register, health). */
  auth?: boolean;
  signal?: AbortSignal;
};

/**
 * Minimal HTTP surface this client needs. `apps/mobile`'s `HttpClient`
 * (bearer token, refresh-on-401, `ApiError`) satisfies it as-is.
 */
export type ApiTransport = {
  get<T>(path: string, options?: ApiRequestOptions): Promise<T>;
  post<T>(path: string, body?: unknown, options?: ApiRequestOptions): Promise<T>;
};

export type ApiClient = {
  health: {
    /** `GET /api/v1/health` — public readiness probe. */
    get(options?: ApiRequestOptions): Promise<HealthResponse>;
  };
  auth: {
    /** `POST /api/v1/auth/register` — bootstrap company + owner. */
    register(body: RegisterRequest, options?: ApiRequestOptions): Promise<RegisterResponse>;
    /** `POST /api/v1/auth/login` — issue an access/refresh token pair. */
    login(body: LoginRequest, options?: ApiRequestOptions): Promise<LoginResponse>;
    /** `POST /api/v1/auth/refresh` — rotate a one-shot refresh token. */
    refresh(body: RefreshTokenRequest, options?: ApiRequestOptions): Promise<TokenPair>;
    /** `POST /api/v1/auth/logout` — revoke the refresh token family. */
    logout(body: LogoutRequest, options?: ApiRequestOptions): Promise<void>;
    /** `POST /api/v1/auth/verify-email` — consume the verification token. */
    verifyEmail(
      body: VerifyEmailRequest,
      options?: ApiRequestOptions,
    ): Promise<MessageResponse>;
    /** `POST /api/v1/auth/forgot-password` — request a reset link. */
    forgotPassword(
      body: ForgotPasswordRequest,
      options?: ApiRequestOptions,
    ): Promise<MessageResponse>;
    /** `POST /api/v1/auth/reset-password` — set a new password with the token. */
    resetPassword(
      body: ResetPasswordRequest,
      options?: ApiRequestOptions,
    ): Promise<MessageResponse>;
    /** `GET /api/v1/auth/me` — current user plus company/office metadata. */
    me(options?: ApiRequestOptions): Promise<MeResponse>;
  };
};

export function createApiClient(http: ApiTransport): ApiClient {
  return {
    health: {
      get: (options) => http.get<HealthResponse>(API_ROUTES.health, { ...options, auth: false }),
    },
    auth: {
      register: (body, options) =>
        http.post<RegisterResponse>(API_ROUTES.auth.register, body, { ...options, auth: false }),
      login: (body, options) =>
        http.post<LoginResponse>(API_ROUTES.auth.login, body, { ...options, auth: false }),
      refresh: (body, options) =>
        http.post<TokenPair>(API_ROUTES.auth.refresh, body, { ...options, auth: false }),
      logout: (body, options) =>
        http.post<void>(API_ROUTES.auth.logout, body, { ...options, auth: false }),
      verifyEmail: (body, options) =>
        http.post<MessageResponse>(API_ROUTES.auth.verifyEmail, body, { ...options, auth: false }),
      forgotPassword: (body, options) =>
        http.post<MessageResponse>(API_ROUTES.auth.forgotPassword, body, {
          ...options,
          auth: false,
        }),
      resetPassword: (body, options) =>
        http.post<MessageResponse>(API_ROUTES.auth.resetPassword, body, {
          ...options,
          auth: false,
        }),
      me: (options) => http.get<MeResponse>(API_ROUTES.auth.me, { ...options, auth: true }),
    },
  };
}
