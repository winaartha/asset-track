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
 */

import type { components, operations, paths } from "./generated/schema";

export type { components, operations, paths };

/** Version prefix owned by the backend router and `apps/mobile`'s HTTP client. */
export const API_V1_PREFIX = "/api/v1" as const;

/**
 * Generated paths with the `/api/v1` prefix stripped.
 *
 * `apps/mobile`'s `HttpClient` already prepends the prefix, so its call sites
 * use these relative paths (`/health`, later `/assets`, ...).
 */
export type ApiRoutes = {
  [Path in keyof paths as Path extends `${typeof API_V1_PREFIX}${infer Route}`
    ? Route
    : never]: paths[Path];
};

/** Relative endpoint paths, checked against the generated schema at compile time. */
export const API_ROUTES = {
  health: "/health",
} as const satisfies Record<string, keyof ApiRoutes>;

export type ApiRoute = (typeof API_ROUTES)[keyof typeof API_ROUTES];

export type HealthResponse = components["schemas"]["HealthResponse"];
export type HealthComponents = components["schemas"]["HealthComponents"];
export type HealthStatus = HealthResponse["status"];

/**
 * Minimal HTTP surface this client needs. `apps/mobile`'s `HttpClient`
 * (bearer token, refresh-on-401, `ApiError`) satisfies it as-is.
 */
export type ApiTransport = {
  get<T>(path: string, options?: { auth?: boolean; signal?: AbortSignal }): Promise<T>;
};

export type ApiClient = {
  health: {
    /** `GET /api/v1/health` — public readiness probe. */
    get(options?: { signal?: AbortSignal }): Promise<HealthResponse>;
  };
};

export function createApiClient(http: ApiTransport): ApiClient {
  return {
    health: {
      get: (options) =>
        http.get<HealthResponse>(API_ROUTES.health, {
          auth: false,
          signal: options?.signal,
        }),
    },
  };
}
