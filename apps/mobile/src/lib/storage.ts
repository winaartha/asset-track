/**
 * Platform key/value storage for non-secret app data (session snapshot, theme).
 *
 * Tokens use the same adapter (SecureStore is encrypted at rest on iOS/Android).
 * `expo-secure-store` has no web implementation, so the web build falls back to
 * `localStorage`; during the static export (no `window`) it degrades to memory.
 */

import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

import { createMemoryStorage, type KeyValueStorage } from "./key-value.ts";

type WebStorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

const memoryStorage = createMemoryStorage();

function getLocalStorage(): WebStorageLike | null {
  const candidate = (globalThis as { localStorage?: WebStorageLike }).localStorage;
  return candidate && typeof candidate.getItem === "function" ? candidate : null;
}

function createWebStorage(store: WebStorageLike): KeyValueStorage {
  return {
    async getItem(key) {
      return store.getItem(key);
    },
    async setItem(key, value) {
      store.setItem(key, value);
    },
    async removeItem(key) {
      store.removeItem(key);
    },
  };
}

const nativeStorage: KeyValueStorage = {
  getItem: (key) => SecureStore.getItemAsync(key),
  setItem: (key, value) => SecureStore.setItemAsync(key, value),
  removeItem: (key) => SecureStore.deleteItemAsync(key),
};

function resolveStorage(): KeyValueStorage {
  if (Platform.OS !== "web") return nativeStorage;
  const webStore = getLocalStorage();
  return webStore ? createWebStorage(webStore) : memoryStorage;
}

export const appStorage: KeyValueStorage = resolveStorage();

