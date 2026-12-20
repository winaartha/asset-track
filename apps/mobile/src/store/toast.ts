/**
 * Global toast store (issue #161).
 *
 * A framework-agnostic factory (`createToastStore`) backs the Node tests while
 * the app uses `useToastStore` / `showToast` / `toast`.
 */

import { create } from "zustand";
import type { StateCreator } from "zustand";
import { createStore } from "zustand/vanilla";

import {
  appendToast,
  createToastItem,
  removeToast,
  type ToastInput,
  type ToastItem,
} from "../lib/toast.ts";

export type ToastState = {
  toasts: ToastItem[];
  /** Add a toast; returns its id, or `null` when the message is blank. */
  show(input: ToastInput): string | null;
  dismiss(id: string): void;
  clear(): void;
};

export type ToastStoreOptions = {
  maxVisible?: number;
  now?: () => number;
  idPrefix?: string;
};

function createToastState(options: ToastStoreOptions = {}): StateCreator<ToastState> {
  const maxVisible = options.maxVisible;
  const now = options.now ?? Date.now;
  const idPrefix = options.idPrefix ?? "toast";
  let sequence = 0;

  return (set) => ({
    toasts: [],
    show: (input) => {
      if (input.message.trim().length === 0) return null;

      const id = `${idPrefix}-${++sequence}`;
      const item = createToastItem(input, { id, now: now() });
      if (!item) return null;

      set((state) => ({
        toasts: appendToast(state.toasts, item, maxVisible),
      }));
      return id;
    },
    dismiss: (id) => {
      set((state) => ({ toasts: removeToast(state.toasts, id) }));
    },
    clear: () => set({ toasts: [] }),
  });
}

/** Framework-agnostic store used by unit tests. */
export function createToastStore(options: ToastStoreOptions = {}) {
  return createStore<ToastState>()(createToastState(options));
}

/** React store used by the app's provider. */
export const useToastStore = create<ToastState>()(createToastState());

/** Imperative helpers usable outside React components (services, handlers). */
export function showToast(input: ToastInput): string | null {
  return useToastStore.getState().show(input);
}

export function dismissToast(id: string): void {
  useToastStore.getState().dismiss(id);
}

export function clearToasts(): void {
  useToastStore.getState().clear();
}

export type ToastContentOptions = Omit<ToastInput, "message" | "tone">;

export const toast = {
  success(message: string, options?: ToastContentOptions): string | null {
    return showToast({ ...options, message, tone: "success" });
  },
  error(message: string, options?: ToastContentOptions): string | null {
    return showToast({ ...options, message, tone: "error" });
  },
  info(message: string, options?: ToastContentOptions): string | null {
    return showToast({ ...options, message, tone: "info" });
  },
  dismiss: dismissToast,
  clear: clearToasts,
};
