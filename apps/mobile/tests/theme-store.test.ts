import assert from "node:assert/strict";
import { test } from "node:test";

import { createThemeStore } from "../src/store/theme-store.ts";

test("defaults to following the system theme", () => {
  assert.equal(createThemeStore().getState().mode, "system");
});

test("setMode switches the mode", () => {
  const store = createThemeStore();
  store.getState().setMode("dark");
  assert.equal(store.getState().mode, "dark");
});

test("toggle flips between light and dark", () => {
  const store = createThemeStore("light");
  store.getState().toggle();
  assert.equal(store.getState().mode, "dark");
  store.getState().toggle();
  assert.equal(store.getState().mode, "light");
});
