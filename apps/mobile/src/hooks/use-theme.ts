import { useColorScheme } from "react-native";

import { useThemeStore } from "@/store/theme-store";
import { darkColors, lightColors, type ThemeColors } from "@/theme/tokens";

export type ResolvedScheme = "light" | "dark";

export type AppTheme = {
  scheme: ResolvedScheme;
  colors: ThemeColors;
  isDark: boolean;
};

/**
 * Resolve the active token set from the stored mode and the OS appearance.
 * `mode === "system"` follows the device setting.
 */
export function useTheme(): AppTheme {
  const systemScheme = useColorScheme();
  const mode = useThemeStore((state) => state.mode);

  const scheme: ResolvedScheme =
    mode === "system" ? (systemScheme === "dark" ? "dark" : "light") : mode;

  return {
    scheme,
    colors: scheme === "dark" ? darkColors : lightColors,
    isDark: scheme === "dark",
  };
}
