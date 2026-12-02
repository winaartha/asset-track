/**
 * Design tokens aligned with `docs/design/style-guide.html`.
 *
 * Only the primitives needed for routing scaffolding live here; task 3.4
 * expands this into the full theme used by the 6 mandatory UI states.
 */

export const palette = {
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
} as const;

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
