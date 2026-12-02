/**
 * Design tokens aligned with `docs/design/style-guide.html`.
 *
 * Only the primitives needed for routing scaffolding live here; task 3.4
 * expands this into the full theme used by the 6 mandatory UI states.
 */

export type Palette = {
  primary: string;
  primaryHover: string;
  primarySoft: string;
  primaryBorder: string;
  background: string;
  surface: string;
  border: string;
  text: string;
  textMuted: string;
  danger: string;
};

export const palette: Palette = {
  primary: "#2563EB",
  primaryHover: "#1D4ED8",
  primarySoft: "#EFF6FF",
  primaryBorder: "#BFDBFE",
  background: "#F8FAFC",
  surface: "#FFFFFF",
  border: "#E2E8F0",
  text: "#0F172A",
  textMuted: "#64748B",
  danger: "#DC2626",
};

/** Dark counterpart: same roles, contrast-adjusted values. */
export const darkPalette: Palette = {
  primary: "#60A5FA",
  primaryHover: "#93C5FD",
  primarySoft: "rgba(96, 165, 250, 0.16)",
  primaryBorder: "rgba(96, 165, 250, 0.35)",
  background: "#0B1220",
  surface: "#111827",
  border: "#1F2937",
  text: "#F8FAFC",
  textMuted: "#94A3B8",
  danger: "#F87171",
};

/** 4px spacing scale: xs 4, sm 8, md 12, lg 16, xl 24, 2xl 32. */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  sm: 6,
  md: 10,
  lg: 16,
  pill: 999,
} as const;

export const fontSize = {
  sm: 13,
  md: 15,
  lg: 18,
  xl: 22,
  xxl: 28,
} as const;
