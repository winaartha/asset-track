import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError } from "../src/lib/api-error.ts";
import { createHttpClient } from "../src/lib/http.ts";
import { createMemoryStorage } from "../src/lib/key-value.ts";
import { createSingleFlightTokenRefresh } from "../src/lib/token-refresh.ts";
import {
  createTokenStore,
  type TokenPair,
  type TokenStore,
} from "../src/lib/token-store.ts";

async function setup(): Promise<TokenStore> {
  const tokenStore = createTokenStore(createMemoryStorage());
  await tokenStore.setTokens({ accessToken: "expired-access", refreshToken: "refresh-1" });
  return tokenStore;
}

function jsonResponse(status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

test("concurrent calls share one refresh and persist the rotated pair", async () => {
  const tokenStore = await setup();
  let requests = 0;
  let release!: (pair: TokenPair) => void;
  const gate = new Promise<TokenPair>((resolve) => {
    release = resolve;
  });

  const refresher = createSingleFlightTokenRefresh({
    tokenStore,
    refreshTokens: async (refreshToken) => {
      requests += 1;
      assert.equal(refreshToken, "refresh-1");
      return gate;
    },
  });

  const calls = [refresher.refresh(), refresher.refresh(), refresher.refresh()];
  release({ accessToken: "fresh-access", refreshToken: "refresh-2" });

  assert.deepEqual(await Promise.all(calls), ["fresh-access", "fresh-access", "fresh-access"]);
  assert.equal(requests, 1);
  assert.equal(await tokenStore.getAccessToken(), "fresh-access");
  assert.equal(await tokenStore.getRefreshToken(), "refresh-2");
});

test("a failed refresh clears storage and signs out once for all callers", async () => {
  const tokenStore = await setup();
  let requests = 0;
  let failures = 0;

  const refresher = createSingleFlightTokenRefresh({
    tokenStore,
    refreshTokens: async () => {
      requests += 1;
      throw new ApiError(401, "INVALID_REFRESH_TOKEN", "Refresh token tidak valid.");
    },
    onFailure: async () => {
      failures += 1;
    },
  });

  const results = await Promise.all([
    refresher.refresh(),
    refresher.refresh(),
    refresher.refresh(),
  ]);

  assert.deepEqual(results, [null, null, null]);
  assert.equal(requests, 1);
  assert.equal(failures, 1);
  assert.equal(await tokenStore.getAccessToken(), null);
  assert.equal(await tokenStore.getRefreshToken(), null);
});

test("a missing refresh token signs out without calling the API", async () => {
  const tokenStore = createTokenStore(createMemoryStorage());
  await tokenStore.setTokens({ accessToken: "only-access", refreshToken: null });

  let requests = 0;
  let failures = 0;
  const refresher = createSingleFlightTokenRefresh({
    tokenStore,
    refreshTokens: async () => {
      requests += 1;
      return { accessToken: "unused", refreshToken: "unused" };
    },
    onFailure: () => {
      failures += 1;
    },
  });

  assert.equal(await refresher.refresh(), null);
  assert.equal(requests, 0);
  assert.equal(failures, 1);
  assert.equal(await tokenStore.getAccessToken(), null);
});

test("the in-flight lock resets after a successful refresh", async () => {
  const tokenStore = await setup();
  let requests = 0;
  const refresher = createSingleFlightTokenRefresh({
    tokenStore,
    refreshTokens: async () => {
      requests += 1;
      return {
        accessToken: `access-${requests}`,
        refreshToken: `refresh-${requests + 1}`,
      };
    },
  });

  assert.equal(await refresher.refresh(), "access-1");
  assert.equal(await refresher.refresh(), "access-2");
  assert.equal(requests, 2);
});

test("parallel 401s trigger one refresh then retry every request", async () => {
  const tokenStore = await setup();
  let refreshes = 0;
  let expiredArrivals = 0;
  let releaseRefresh!: () => void;
  const allRequestsExpired = new Promise<void>((resolve) => {
    releaseRefresh = resolve;
  });
  const safety = setTimeout(() => releaseRefresh(), 1000);

  const refresher = createSingleFlightTokenRefresh({
    tokenStore,
    refreshTokens: async () => {
      refreshes += 1;
      await allRequestsExpired;
      return { accessToken: "fresh", refreshToken: "refresh-2" };
    },
  });

  const fetchImpl: typeof fetch = async (_input, init) => {
    const authorization = new Headers(init?.headers).get("authorization");
    if (authorization === "Bearer expired-access") {
      expiredArrivals += 1;
      if (expiredArrivals === 3) releaseRefresh();
      return jsonResponse(401, {
        error: { code: "TOKEN_EXPIRED", message: "Token kedaluwarsa." },
      });
    }
    return jsonResponse(200, { ok: true, authorization });
  };

  const http = createHttpClient({
    baseUrl: "http://api.test",
    apiPrefix: "/api/v1",
    getAccessToken: () => tokenStore.getAccessToken(),
    refreshAccessToken: () => refresher.refresh(),
    fetchImpl,
  });

  try {
    const results = await Promise.all([
      http.get<{ ok: boolean; authorization: string }>("/assets"),
      http.get<{ ok: boolean; authorization: string }>("/assets"),
      http.get<{ ok: boolean; authorization: string }>("/assets"),
    ]);

    assert.deepEqual(results, [
      { ok: true, authorization: "Bearer fresh" },
      { ok: true, authorization: "Bearer fresh" },
      { ok: true, authorization: "Bearer fresh" },
    ]);
    assert.equal(refreshes, 1);
    assert.equal(await tokenStore.getAccessToken(), "fresh");
  } finally {
    clearTimeout(safety);
  }
});
