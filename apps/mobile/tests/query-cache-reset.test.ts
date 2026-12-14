import assert from "node:assert/strict";
import { test } from "node:test";

import { createMemoryStorage } from "../src/lib/key-value.ts";
import { bindAuthQueryCacheReset } from "../src/lib/query-cache-reset.ts";
import type { Session } from "../src/lib/session.ts";
import { createTokenStore } from "../src/lib/token-store.ts";
import { createAuthStore } from "../src/store/auth-store.ts";

const userOne: Session = {
  user: { id: "user-1", email: "one@example.com", name: "User One" },
  role: "company_owner",
  companyId: "company-1",
  officeId: null,
};

const userTwo: Session = {
  user: { id: "user-2", email: "two@example.com", name: "User Two" },
  role: "office_admin",
  companyId: "company-2",
  officeId: "office-2",
};

function setup() {
  const storage = createMemoryStorage();
  const tokenStore = createTokenStore(storage);
  const store = createAuthStore({ tokenStore, sessionStore: storage });
  const events: string[] = [];
  const queryClient = {
    cancelQueries() {
      events.push("cancel");
    },
    clear() {
      events.push("clear");
    },
  };
  const unsubscribe = bindAuthQueryCacheReset(store, queryClient);
  return { store, events, unsubscribe };
}

test("clears query cache when signing out of an active session", async () => {
  const { store, events, unsubscribe } = setup();

  await store.getState().signIn(userOne, { accessToken: "a", refreshToken: "r" });
  assert.deepEqual(events, []);

  await store.getState().signOut();
  assert.deepEqual(events, ["cancel", "clear"]);

  unsubscribe();
});

test("clears query cache when switching directly to another user", () => {
  const { store, events, unsubscribe } = setup();

  store.getState().setSession(userOne);
  assert.deepEqual(events, []);

  store.getState().setSession(userTwo);
  assert.deepEqual(events, ["cancel", "clear"]);

  unsubscribe();
});

test("does not clear query cache when setting the same user session or unsubscribing", async () => {
  const { store, events, unsubscribe } = setup();

  store.getState().setSession(userOne);
  store.getState().setSession({ ...userOne });
  assert.deepEqual(events, []);

  unsubscribe();
  await store.getState().signOut();
  assert.deepEqual(events, []);
});
