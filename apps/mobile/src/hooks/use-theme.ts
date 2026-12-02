import { useColorScheme } from "react-native";

import { darkPalette, palette, type Palette } from "@/constants/theme";
import { useThemeStore } from "@/store/theme-store";

export type ResolvedScheme = "light" | "dark";

export type AppTheme = {
  scheme: ResolvedScheme;
  colors: Palette;
  isDark: boolean;
};

/**
 * Resolve the active palette from the stored mode and the OS appearance.
 * `mode === "system"` follows the device setting.
 */
export function useTheme(): AppTheme {
  const systemScheme = useColorScheme();
  const mode = useThemeStore((state) => state.mode);

  const scheme: ResolvedScheme =
    mode === "system" ? (systemScheme === "dark" ? "dark" : "light") : mode;

  return {
    scheme,
    colors: scheme === "dark" ? darkPalette : palette,
    isDark: scheme === "dark",
  };
}
