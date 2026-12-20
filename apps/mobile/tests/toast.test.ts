import assert from "node:assert/strict";
import { test } from "node:test";

import {
  DEFAULT_MUTATION_ERROR_MESSAGE,
  DEFAULT_MUTATION_SUCCESS_MESSAGE,
  TOAST_INFO_DURATION_MS,
  TOAST_MAX_VISIBLE,
  TOAST_SUCCESS_DURATION_MS,
  appendToast,
  createToastItem,
  defaultToastDuration,
  removeToast,
  resolveMutationToast,
} from "../src/lib/toast.ts";
import { createToastStore } from "../src/store/toast.ts";

test("default toast durations: success auto-dismisses, errors stay", () => {
  assert.equal(defaultToastDuration("success"), TOAST_SUCCESS_DURATION_MS);
  assert.equal(defaultToastDuration("info"), TOAST_INFO_DURATION_MS);
  assert.equal(defaultToastDuration("error"), null);
});

test("createToastItem trims copy and fills tone defaults", () => {
  assert.equal(createToastItem({ message: "   " }, { id: "a" }), null);

  const success = createToastItem(
    { message: "  Aset berhasil disimpan.  ", tone: "success" },
    { id: "toast-1", now: 1000 },
  );
  assert.deepEqual(success, {
    id: "toast-1",
    tone: "success",
    title: "Berhasil",
    message: "Aset berhasil disimpan.",
    duration: TOAST_SUCCESS_DURATION_MS,
    createdAt: 1000,
  });

  const error = createToastItem(
    { message: "Gagal.", tone: "error", title: "Kesalahan Server" },
    { id: "toast-2" },
  );
  assert.equal(error?.title, "Kesalahan Server");
  assert.equal(error?.duration, null);

  const info = createToastItem({ message: "Info." }, { id: "toast-3" });
  assert.equal(info?.tone, "info");
  assert.equal(info?.title, "Informasi");
  assert.equal(info?.duration, TOAST_INFO_DURATION_MS);

  const customDuration = createToastItem(
    { message: "Tetap.", tone: "success", duration: 5000 },
    { id: "toast-4" },
  );
  assert.equal(customDuration?.duration, 5000);
});

test("appendToast dedupes identical toasts and caps visible count", () => {
  const first = createToastItem(
    { message: "Tersimpan.", tone: "success" },
    { id: "1" },
  )!;
  const duplicate = createToastItem(
    { message: "Tersimpan.", tone: "success" },
    { id: "2" },
  )!;
  let toasts = appendToast([], first);
  toasts = appendToast(toasts, duplicate);
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].id, "2");

  const items = Array.from({ length: TOAST_MAX_VISIBLE + 2 }, (_, index) =>
    createToastItem(
      { message: `Pesan ${index}`, tone: "error" },
      { id: String(index) },
    )!,
  );
  toasts = items.reduce<typeof toasts>(
    (state, item) => appendToast(state, item),
    [],
  );
  assert.equal(toasts.length, TOAST_MAX_VISIBLE);
  assert.deepEqual(
    toasts.map((item) => item.id),
    items.slice(-TOAST_MAX_VISIBLE).map((item) => item.id),
  );
});

test("removeToast removes only the requested id", () => {
  const a = createToastItem({ message: "A", tone: "error" }, { id: "a" })!;
  const b = createToastItem({ message: "B", tone: "error" }, { id: "b" })!;
  assert.deepEqual(
    removeToast([a, b], "a").map((item) => item.id),
    ["b"],
  );
});

test("resolveMutationToast handles defaults, overrides, and opt-outs", () => {
  assert.deepEqual(resolveMutationToast(undefined), {
    success: DEFAULT_MUTATION_SUCCESS_MESSAGE,
    error: DEFAULT_MUTATION_ERROR_MESSAGE,
  });
  assert.deepEqual(resolveMutationToast({ foo: "bar" }), {
    success: DEFAULT_MUTATION_SUCCESS_MESSAGE,
    error: DEFAULT_MUTATION_ERROR_MESSAGE,
  });
  assert.deepEqual(resolveMutationToast({ toast: false }), {
    success: false,
    error: false,
  });
  assert.deepEqual(
    resolveMutationToast({
      toast: {
        success: "Anggota berhasil diundang.",
        error: "Undangan gagal dikirim.",
        successTitle: "Undangan Terkirim",
      },
    }),
    {
      success: "Anggota berhasil diundang.",
      error: "Undangan gagal dikirim.",
      successTitle: "Undangan Terkirim",
      errorTitle: undefined,
    },
  );
  assert.deepEqual(
    resolveMutationToast({
      toast: { success: false, error: "Coba lagi." },
    }),
    {
      success: false,
      error: "Coba lagi.",
      successTitle: undefined,
      errorTitle: undefined,
    },
  );
  assert.deepEqual(
    resolveMutationToast({
      toast: { success: "Tersimpan.", error: false },
    }),
    {
      success: "Tersimpan.",
      error: false,
      successTitle: undefined,
      errorTitle: undefined,
    },
  );
});

test("toast store shows, dedupes, dismisses, and clears toasts", () => {
  let now = 100;
  const store = createToastStore({
    maxVisible: 2,
    now: () => now,
    idPrefix: "test",
  });

  const firstId = store.getState().show({ message: "Satu", tone: "success" });
  assert.equal(firstId, "test-1");
  assert.equal(store.getState().toasts.length, 1);
  assert.equal(store.getState().toasts[0].createdAt, 100);

  assert.equal(store.getState().show({ message: "   " }), null);
  assert.equal(store.getState().toasts.length, 1);

  now = 200;
  const errorId = store.getState().show({ message: "Dua", tone: "error" });
  assert.equal(errorId, "test-2");
  assert.equal(store.getState().toasts[1].duration, null);

  // Same content replaces the older entry instead of stacking.
  const repeatedId = store.getState().show({ message: "Dua", tone: "error" });
  assert.equal(repeatedId, "test-3");
  assert.deepEqual(
    store.getState().toasts.map((item) => item.id),
    ["test-1", "test-3"],
  );

  // Third distinct toast drops the oldest visible entry.
  store.getState().show({ message: "Tiga", tone: "info" });
  assert.deepEqual(
    store.getState().toasts.map((item) => item.id),
    ["test-3", "test-4"],
  );

  store.getState().dismiss("test-3");
  assert.deepEqual(
    store.getState().toasts.map((item) => item.id),
    ["test-4"],
  );

  store.getState().clear();
  assert.equal(store.getState().toasts.length, 0);
});
