/**
 * Global Toast/Alert helpers (issue #161).
 *
 * Pure, framework-free module: toast copy, auto-dismiss rules, and the
 * TanStack Query mutation-meta contract live here so Node tests can import the
 * same code that Metro bundles. React Native rendering lives in
 * `components/ui/toast.tsx`; state lives in `store/toast.ts`.
 */

export type ToastTone = "success" | "error" | "info";

export type ToastInput = {
  message: string;
  tone?: ToastTone;
  title?: string;
  /** Auto-dismiss delay in ms; `null` keeps the toast until explicitly closed. */
  duration?: number | null;
};

export type ToastItem = {
  id: string;
  tone: ToastTone;
  title: string;
  message: string;
  duration: number | null;
  createdAt: number;
};

/** Success feedback disappears on its own after a few seconds. */
export const TOAST_SUCCESS_DURATION_MS = 3500;

/** Neutral confirmations/notices stay slightly longer. */
export const TOAST_INFO_DURATION_MS = 4000;

/** Cap the stack so rapid mutations never cover the screen. */
export const TOAST_MAX_VISIBLE = 3;

export const TOAST_TITLES: Record<ToastTone, string> = {
  success: "Berhasil",
  error: "Gagal",
  info: "Informasi",
};

/**
 * Errors are sticky (`null`) so the user always gets an explicit close button
 * and no server failure disappears before it is read.
 */
export function defaultToastDuration(tone: ToastTone): number | null {
  if (tone === "success") return TOAST_SUCCESS_DURATION_MS;
  if (tone === "info") return TOAST_INFO_DURATION_MS;
  return null;
}

export function createToastItem(
  input: ToastInput,
  options: { id: string; now?: number },
): ToastItem | null {
  const message = input.message.trim();
  if (!message) return null;

  const tone = input.tone ?? "info";
  const title = input.title?.trim();

  return {
    id: options.id,
    tone,
    title: title && title.length > 0 ? title : TOAST_TITLES[tone],
    message,
    duration:
      input.duration === undefined
        ? defaultToastDuration(tone)
        : input.duration,
    createdAt: options.now ?? Date.now(),
  };
}

/**
 * Append a toast and keep only the newest `maxVisible` entries.
 * A repeated identical toast replaces the older one so retries do not stack.
 */
export function appendToast(
  toasts: readonly ToastItem[],
  item: ToastItem,
  maxVisible: number = TOAST_MAX_VISIBLE,
): ToastItem[] {
  const deduped = toasts.filter(
    (toast) =>
      !(
        toast.tone === item.tone &&
        toast.title === item.title &&
        toast.message === item.message
      ),
  );
  const next = [...deduped, item];
  return next.slice(-Math.max(1, maxVisible));
}

export function removeToast(
  toasts: readonly ToastItem[],
  id: string,
): ToastItem[] {
  return toasts.filter((toast) => toast.id !== id);
}

/**
 * Mutation `meta.toast` contract read by the global `MutationCache`.
 *
 * - `success`: copy for the success toast, or `false` to suppress it.
 * - `error`: fallback copy when the thrown error carries no message, or
 *   `false` to suppress the error toast (e.g. a lookup with inline feedback).
 * - `toast: false`: concise opt-out for both outcomes.
 */
export type ToastMutationOptions = {
  success?: string | false;
  error?: string | false;
  successTitle?: string;
  errorTitle?: string;
};

export type ToastMutationMeta = {
  toast?: ToastMutationOptions | false;
  [key: string]: unknown;
};

export const DEFAULT_MUTATION_SUCCESS_MESSAGE = "Perubahan berhasil disimpan.";
export const DEFAULT_MUTATION_ERROR_MESSAGE =
  "Perubahan gagal diproses. Silakan coba lagi.";

export type ResolvedMutationToast = {
  success: string | false;
  error: string | false;
  successTitle?: string;
  errorTitle?: string;
};

/**
 * Normalize `mutation.meta` into concrete toast copy. Unknown/omitted meta
 * still gets a generic success/error toast so every server mutation reports
 * its outcome globally.
 */
export function resolveMutationToast(meta: unknown): ResolvedMutationToast {
  const raw =
    meta && typeof meta === "object"
      ? (meta as ToastMutationMeta).toast
      : undefined;

  if (raw === false) {
    return { success: false, error: false };
  }

  if (!raw || typeof raw !== "object") {
    return {
      success: DEFAULT_MUTATION_SUCCESS_MESSAGE,
      error: DEFAULT_MUTATION_ERROR_MESSAGE,
    };
  }

  return {
    success:
      raw.success === undefined
        ? DEFAULT_MUTATION_SUCCESS_MESSAGE
        : typeof raw.success === "string"
          ? raw.success
          : false,
    error:
      raw.error === undefined
        ? DEFAULT_MUTATION_ERROR_MESSAGE
        : typeof raw.error === "string"
          ? raw.error
          : false,
    successTitle: raw.successTitle,
    errorTitle: raw.errorTitle,
  };
}

declare module "@tanstack/react-query" {
  interface Register {
    mutationMeta: ToastMutationMeta;
  }
}
