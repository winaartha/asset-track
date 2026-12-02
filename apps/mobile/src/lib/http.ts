/**
 * Small `fetch` wrapper with the pieces the app needs and nothing else:
 *
 * - base URL + `/api/v1` prefix resolution and query serialisation;
 * - `Authorization: Bearer <token>` injection from a token provider;
 * - one-shot token refresh on `401`, then a single retry;
 * - normalisation of every failure into `ApiError` (see `api-error.ts`).
 *
 * It is dependency-injected (token provider, fetch implementation) so it can be
 * unit tested against a real HTTP server without React Native.
 */

import { ApiError } from "./api-error.ts";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type QueryValue = string | number | boolean | null | undefined;

export type RequestOptions = {
  method?: HttpMethod;
  body?: unknown;
  query?: Record<string, QueryValue>;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** Set `false` for public endpoints (login, register, health). */
  auth?: boolean;
};

export type HttpClientConfig = {
  baseUrl: string;
  apiPrefix?: string;
  getAccessToken?: () => Promise<string | null> | string | null;
  /**
   * Exchange the refresh token for a new access token. Returning `null` means
   * "could not refresh" and triggers `onUnauthorized`.
   */
  refreshAccessToken?: () => Promise<string | null> | string | null;
  /** Called when the session is no longer usable (refresh failed). */
  onUnauthorized?: () => void | Promise<void>;
  fetchImpl?: typeof fetch;
};

export type HttpClient = {
  request<T>(path: string, options?: RequestOptions): Promise<T>;
  get<T>(path: string, options?: Omit<RequestOptions, "method" | "body">): Promise<T>;
  post<T>(path: string, body?: unknown, options?: Omit<RequestOptions, "method" | "body">): Promise<T>;
  put<T>(path: string, body?: unknown, options?: Omit<RequestOptions, "method" | "body">): Promise<T>;
  patch<T>(path: string, body?: unknown, options?: Omit<RequestOptions, "method" | "body">): Promise<T>;
  delete<T>(path: string, options?: Omit<RequestOptions, "method" | "body">): Promise<T>;
};

function isBodyInit(value: unknown): value is BodyInit {
  if (typeof value === "string") return true;
  if (typeof ArrayBuffer !== "undefined" && value instanceof ArrayBuffer) return true;
  if (typeof URLSearchParams !== "undefined" && value instanceof URLSearchParams) return true;
  if (typeof FormData !== "undefined" && value instanceof FormData) return true;
  if (typeof Blob !== "undefined" && value instanceof Blob) return true;
  return false;
}

function isAbortError(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { name?: string }).name === "AbortError";
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export function buildUrl(
  baseUrl: string,
  apiPrefix: string,
  path: string,
  query?: Record<string, QueryValue>,
): string {
  const origin = baseUrl.replace(/\/+$/, "");
  const prefix = apiPrefix.replace(/\/+$/, "");
  const suffix = path.startsWith("/") ? path : `/${path}`;
  let url = `${origin}${prefix}${suffix}`;

  if (query) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null) continue;
      params.set(key, String(value));
    }
    const search = params.toString();
    if (search) url += `?${search}`;
  }

  return url;
}

export function createHttpClient(config: HttpClientConfig): HttpClient {
  const apiPrefix = config.apiPrefix ?? "";
  const baseUrl = config.baseUrl.replace(/\/+$/, "");
  const doFetch = config.fetchImpl ?? globalThis.fetch;

  async function readToken(options: RequestOptions): Promise<string | null> {
    if (options.auth === false || !config.getAccessToken) return null;
    return config.getAccessToken();
  }

  async function send(
    url: string,
    options: RequestOptions,
    token: string | null,
  ): Promise<Response> {
    const headers: Record<string, string> = { Accept: "application/json", ...options.headers };
    let body: BodyInit | undefined;

    if (options.body !== undefined) {
      if (isBodyInit(options.body)) {
        body = options.body;
      } else {
        body = JSON.stringify(options.body);
        headers["Content-Type"] = headers["Content-Type"] ?? "application/json";
      }
    }

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    try {
      return await doFetch(url, {
        method: options.method ?? "GET",
        headers,
        body,
        signal: options.signal,
      });
    } catch (error) {
      if (isAbortError(error)) throw error;
      throw ApiError.network(error);
    }
  }

  async function parseResponse(response: Response): Promise<unknown> {
    if (response.status === 204) return undefined;

    const contentType = response.headers.get("content-type") ?? "";
    const text = await response.text();
    if (!text) return undefined;
    return contentType.includes("application/json") ? safeJson(text) : text;
  }

  async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const url = buildUrl(baseUrl, apiPrefix, path, options.query);
    let token = await readToken(options);

    let response = await send(url, options, token);

    if (response.status === 401 && options.auth !== false && config.refreshAccessToken) {
      const refreshed = await config.refreshAccessToken();
      if (refreshed) {
        token = refreshed;
        response = await send(url, options, token);
      }
    }

    const payload = await parseResponse(response);

    if (!response.ok) {
      if (response.status === 401 && options.auth !== false) {
        await config.onUnauthorized?.();
      }
      throw ApiError.fromResponse(response.status, payload);
    }

    return payload as T;
  }

  return {
    request,
    get: (path, options) => request(path, { ...options, method: "GET" }),
    post: (path, body, options) => request(path, { ...options, method: "POST", body }),
    put: (path, body, options) => request(path, { ...options, method: "PUT", body }),
    patch: (path, body, options) => request(path, { ...options, method: "PATCH", body }),
    delete: (path, options) => request(path, { ...options, method: "DELETE" }),
  };
}

