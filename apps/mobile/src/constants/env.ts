/**
 * Build-time environment for the mobile app.
 *
 * Expo inlines `EXPO_PUBLIC_*` variables into the bundle, so they must be read
 * as static `process.env.X` expressions (not dynamically).
 */

const DEFAULT_API_URL = "http://localhost:8000";

/** Base origin of the FastAPI backend, without a trailing slash. */
export const API_BASE_URL = (process.env.EXPO_PUBLIC_API_URL ?? DEFAULT_API_URL).replace(
  /\/+$/,
  "",
);

/** Version prefix shared by every backend route (`app.core.config.api_v1_prefix`). */
export const API_PREFIX = "/api/v1";
