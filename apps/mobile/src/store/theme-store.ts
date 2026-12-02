/**
 * Theme mode (light / dark / follow system) as a Zustand store.
 *
 * Kept in memory only: the OS setting is the sensible default and persisting a
 * preference is a product decision for a later module.
 */

import { create } from "zustand";
import type { StateCreator } from "zustand";
import { createStore } from "zustand/vanilla";

export type ThemeMode = "light" | "dark" | "system";

export type ThemeState = {
  mode: ThemeMode;
  setMode(mode: ThemeMode): void;
  toggle(): void;
};

const createThemeState =
  (initial: ThemeMode): StateCreator<ThemeState> =>
  (set, get) => ({
    mode: initial,
    setMode: (mode) => set({ mode }),
    toggle: () => set({ mode: get().mode === "dark" ? "light" : "dark" }),
  });

/** Framework-agnostic store (used by tests). */
export function createThemeStore(initial: ThemeMode = "system") {
  return createStore<ThemeState>()(createThemeState(initial));
}

/** React store used by the app. */
export const useThemeStore = create<ThemeState>()(createThemeState("system"));
