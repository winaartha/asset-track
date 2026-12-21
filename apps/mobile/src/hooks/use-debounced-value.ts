import { useEffect, useState } from "react";

/** Default debounce interval for live search inputs (350ms). */
export const SEARCH_DEBOUNCE_MS = 350;

/**
 * Debounce a rapidly changing value (e.g. search keyword).
 * When an empty string is passed, it updates immediately so pressing the clear
 * button restores the full list without waiting for the timer.
 */
export function useDebouncedValue<T>(value: T, delayMs: number = SEARCH_DEBOUNCE_MS): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    if (typeof value === "string" && value.length === 0) {
      setDebounced(value);
      return;
    }
    const timer = setTimeout(() => {
      setDebounced(value);
    }, delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
