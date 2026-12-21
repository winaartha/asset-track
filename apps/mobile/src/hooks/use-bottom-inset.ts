import { useSafeAreaInsets } from "react-native-safe-area-context";

import { spacing } from "@/theme/tokens";

/**
 * Compute bottom padding that stays above Android 3-button / gesture navigation
 * bars and iOS home indicators without adding excess gap when `insets.bottom` is 0.
 */
export function useBottomInset(minPadding: number = spacing.lg): number {
  const insets = useSafeAreaInsets();
  return Math.max(minPadding, insets.bottom + spacing.sm);
}
