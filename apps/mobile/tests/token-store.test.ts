import assert from "node:assert/strict";
import { test } from "node:test";

import { createMemoryStorage } from "../src/lib/key-value.ts";
import { ACCESS_TOKEN_KEY, REFRESH_TOKEN_KEY, createTokenStore } from "../src/lib/token-store.ts";

test("stores and reads both tokens", async () => {
  const storage = createMemoryStorage();
  const store = createTokenStore(storage);

  await store.setTokens({ accessToken: "access-1", refreshToken: "refresh-1" });

  assert.equal(await store.getAccessToken(), "access-1");
  assert.equal(await store.getRefreshToken(), "refresh-1");
});

test("a null refresh token removes the stored one", async () => {
  const storage = createMemoryStorage();
  const store = createTokenStore(storage);

  await store.setTokens({ accessToken: "access-1", refreshToken: "refresh-1" });
  await store.setTokens({ accessToken: "access-2", refreshToken: null });

  assert.equal(await store.getAccessToken(), "access-2");
  assert.equal(await store.getRefreshToken(), null);
});

test("clear removes both keys", async () => {
  const storage = createMemoryStorage();
  const store = createTokenStore(storage);

  await store.setTokens({ accessToken: "a", refreshToken: "r" });
  await store.clear();

  assert.equal(await storage.getItem(ACCESS_TOKEN_KEY), null);
  assert.equal(await storage.getItem(REFRESH_TOKEN_KEY), null);
});

test("empty storage reads back as null", async () => {
  const store = createTokenStore(createMemoryStorage());
  assert.equal(await store.getAccessToken(), null);
  assert.equal(await store.getRefreshToken(), null);
});
