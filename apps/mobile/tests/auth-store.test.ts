import assert from "node:assert/strict";
import { test } from "node:test";

import { createMemoryStorage } from "../src/lib/key-value.ts";
import type { Session } from "../src/lib/session.ts";
import { createTokenStore } from "../src/lib/token-store.ts";
import { SESSION_STORAGE_KEY, createAuthStore } from "../src/store/auth-store.ts";

const session: Session = {
  user: { id: "user-1", email: "owner@example.com", name: "Owner" },
  role: "office_admin",
  companyId: "company-1",
  officeId: "office-1",
};

function setup() {
  const storage = createMemoryStorage();
  const tokenStore = createTokenStore(storage);
  const store = createAuthStore({ tokenStore, sessionStore: storage });
  return { storage, tokenStore, store };
}

test("starts in loading until hydrate runs", () => {
  const { store } = setup();
  assert.equal(store.getState().status, "loading");
  assert.equal(store.getState().session, null);
});

test("hydrate with no persisted data ends unauthenticated", async () => {
  const { store } = setup();
  await store.getState().hydrate();
  assert.equal(store.getState().status, "unauthenticated");
  assert.equal(store.getState().session, null);
});

test("hydrate restores a persisted session when a refresh token exists", async () => {
  const { store, storage, tokenStore } = setup();
  await storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  await tokenStore.setTokens({ accessToken: "a", refreshToken: "r" });

  await store.getState().hydrate();

  assert.equal(store.getState().status, "authenticated");
  assert.deepEqual(store.getState().session, session);
});

test("hydrate discards a session without a refresh token", async () => {
  const { store, storage } = setup();
  await storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));

  await store.getState().hydrate();

  assert.equal(store.getState().status, "unauthenticated");
  assert.equal(store.getState().session, null);
  assert.equal(await storage.getItem(SESSION_STORAGE_KEY), null);
});

test("hydrate ignores a corrupted session blob", async () => {
  const { store, storage, tokenStore } = setup();
  await storage.setItem(SESSION_STORAGE_KEY, "{ not json");
  await tokenStore.setTokens({ accessToken: "a", refreshToken: "r" });

  await store.getState().hydrate();

  assert.equal(store.getState().status, "unauthenticated");
  assert.equal(store.getState().session, null);
});

test("signIn persists tokens and the session", async () => {
  const { store, storage } = setup();

  await store.getState().signIn(session, { accessToken: "a", refreshToken: "r" });

  assert.equal(store.getState().status, "authenticated");
  assert.deepEqual(store.getState().session, session);
  assert.equal(await storage.getItem(SESSION_STORAGE_KEY), JSON.stringify(session));
});

test("signOut clears persisted state", async () => {
  const { store, storage, tokenStore } = setup();
  await store.getState().signIn(session, { accessToken: "a", refreshToken: "r" });

  await store.getState().signOut();

  assert.equal(store.getState().status, "unauthenticated");
  assert.equal(store.getState().session, null);
  assert.equal(await storage.getItem(SESSION_STORAGE_KEY), null);
  assert.equal(await tokenStore.getRefreshToken(), null);
});

test("setSession updates the status without touching storage", async () => {
  const { store, storage } = setup();

  store.getState().setSession(session);
  assert.equal(store.getState().status, "authenticated");

  store.getState().setSession(null);
  assert.equal(store.getState().status, "unauthenticated");
  assert.equal(await storage.getItem(SESSION_STORAGE_KEY), null);
});
