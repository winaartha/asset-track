/**
 * Design tokens for the AssetTrack mobile app.
 *
 * Source of truth: `docs/design/style-guide.html` (section 09, "Token Siap
 * Pakai untuk React Native"). Components read colors through `useTheme()` so
 * light/dark mode stays consistent; this module itself has no React Native
 * imports so it can be unit tested in Node.
 */

export type ThemeColors = {
  background: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  primaryHover: string;
  primarySoft: string;
  primaryBorder: string;
  secondary: string;
  secondarySoft: string;
  accentIndigo: string;
  success: string;
  successBg: string;
  successBorder: string;
  warning: string;
  warningBg: string;
  warningBorder: string;
  danger: string;
  dangerBg: string;
  dangerBorder: string;
  info: string;
  infoBg: string;
  infoBorder: string;
  neutral: string;
  neutralBg: string;
  neutralBorder: string;
  /** Text/icon color on top of a filled primary/danger button. */
  onPrimary: string;
  onDanger: string;
  /** Modal scrim. */
  overlay: string;
};

/**
 * Raw brand + semantic values (light mode). Kept separate from `lightColors`
 * so the domain badge maps can reference them without a theme hook.
 */
export const palette = {
  primary: "#2563EB",
  primaryDark: "#1D4ED8",
  primarySoft: "#EFF6FF",
  secondary: "#0D9488",
  accentIndigo: "#4F46E5",

  success: "#16A34A",
  successBg: "#DCFCE7",
  warning: "#D97706",
  warningBg: "#FEF3C7",
  danger: "#DC2626",
  dangerBg: "#FEE2E2",
  info: "#0284C7",
  infoBg: "#E0F2FE",
  neutral: "#64748B",
  neutralBg: "#F1F5F9",
  purple: "#7C3AED",
  purpleBg: "#EDE9FE",
} as const;

export const lightColors: ThemeColors = {
  background: "#F8FAFC",
  surface: "#FFFFFF",
  surfaceAlt: "#F1F5F9",
  border: "#E2E8F0",
  borderStrong: "#CBD5E1",
  textPrimary: "#0F172A",
  textSecondary: "#475569",
  textMuted: "#94A3B8",

  primary: palette.primary,
  primaryHover: palette.primaryDark,
  primarySoft: palette.primarySoft,
  primaryBorder: "#BFDBFE",
  secondary: palette.secondary,
  secondarySoft: "#F0FDFA",
  accentIndigo: palette.accentIndigo,

  success: palette.success,
  successBg: palette.successBg,
  successBorder: "#86EFAC",
  warning: palette.warning,
  warningBg: palette.warningBg,
  warningBorder: "#FCD34D",
  danger: palette.danger,
  dangerBg: palette.dangerBg,
  dangerBorder: "#FCA5A5",
  info: palette.info,
  infoBg: palette.infoBg,
  infoBorder: "#7DD3FC",
  neutral: palette.neutral,
  neutralBg: palette.neutralBg,
  neutralBorder: "#CBD5E1",

  onPrimary: "#FFFFFF",
  onDanger: "#FFFFFF",
  overlay: "rgba(15, 23, 42, 0.45)",
};

export const darkColors: ThemeColors = {
  background: "#0B1120",
  surface: "#111827",
  surfaceAlt: "#1E293B",
  border: "#1F2937",
  borderStrong: "#334155",
  textPrimary: "#F8FAFC",
  textSecondary: "#CBD5E1",
  textMuted: "#64748B",

  primary: "#3B82F6",
  primaryHover: "#60A5FA",
  primarySoft: "rgba(59, 130, 246, 0.16)",
  primaryBorder: "rgba(59, 130, 246, 0.35)",
  secondary: "#14B8A6",
  secondarySoft: "rgba(20, 184, 166, 0.15)",
  accentIndigo: palette.accentIndigo,

  success: "#22C55E",
  successBg: "rgba(34, 197, 94, 0.16)",
  successBorder: "rgba(34, 197, 94, 0.35)",
  warning: "#F59E0B",
  warningBg: "rgba(245, 158, 11, 0.16)",
  warningBorder: "rgba(245, 158, 11, 0.35)",
  danger: "#EF4444",
  dangerBg: "rgba(239, 68, 68, 0.16)",
  dangerBorder: "rgba(239, 68, 68, 0.35)",
  info: "#38BDF8",
  infoBg: "rgba(56, 189, 248, 0.16)",
  infoBorder: "rgba(56, 189, 248, 0.35)",
  neutral: "#94A3B8",
  neutralBg: "rgba(148, 163, 184, 0.14)",
  neutralBorder: "rgba(148, 163, 184, 0.3)",

  // Dark mode uses brighter accent fills, so buttons switch to dark ink to
  // keep WCAG AA contrast (white on #3B82F6/#EF4444 would not pass).
  onPrimary: "#0B1120",
  onDanger: "#0B1120",
  overlay: "rgba(0, 0, 0, 0.6)",
};

/** 4px base scale: xs 4, sm 8, md 12, lg 16, xl 24, xxl 32. */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radii = {
  xs: 6,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 9999,
} as const;

/** Font-size scale; screens use these instead of raw numbers. */
export const fontSizes = {
  xxs: 10,
  xs: 11,
  caption: 11.5,
  sm: 12,
  mono: 12.5,
  bodySm: 13,
  bodySmPlus: 13.5,
  md: 14,
  label: 14.5,
  body: 15,
  h3: 16,
  header: 17,
  h2: 18,
  xl: 20,
  xlPlus: 21,
  h1: 22,
  stat: 24,
  display: 28,
} as const;

export type TypographyToken = {
  fontSize: number;
  lineHeight: number;
  fontWeight: "400" | "500" | "600" | "700" | "800";
  /** Loaded via `expo-font` in the root layout (style guide sections 03/04). */
  fontFamily: string;
};

/**
 * Font family names registered by `useFonts` in `app/_layout.tsx`.
 *
 * Each weight gets its own family because `@expo-google-fonts` ships one file
 * per weight; this keeps iOS/Android from synthesising a faux-bold face.
 */
export const fontFamilies = {
  display: "PlusJakartaSans_700Bold",
  displayExtra: "PlusJakartaSans_800ExtraBold",
  displaySemi: "PlusJakartaSans_600SemiBold",
  body: "Inter_400Regular",
  bodyMedium: "Inter_500Medium",
  bodySemi: "Inter_600SemiBold",
  bodyBold: "Inter_700Bold",
  mono: "JetBrainsMono_400Regular",
  monoMedium: "JetBrainsMono_500Medium",
  monoSemi: "JetBrainsMono_600SemiBold",
} as const;

export const typography = {
  display: {
    fontSize: fontSizes.display,
    lineHeight: 34,
    fontWeight: "800",
    fontFamily: fontFamilies.displayExtra,
  },
  h1: { fontSize: fontSizes.h1, lineHeight: 28, fontWeight: "700", fontFamily: fontFamilies.display },
  h2: { fontSize: fontSizes.h2, lineHeight: 24, fontWeight: "700", fontFamily: fontFamilies.display },
  h3: { fontSize: fontSizes.h3, lineHeight: 22, fontWeight: "600", fontFamily: fontFamilies.displaySemi },
  body: { fontSize: fontSizes.body, lineHeight: 22, fontWeight: "400", fontFamily: fontFamilies.body },
  bodySm: { fontSize: fontSizes.bodySm, lineHeight: 18, fontWeight: "500", fontFamily: fontFamilies.bodyMedium },
  caption: {
    fontSize: fontSizes.caption,
    lineHeight: 16,
    fontWeight: "600",
    fontFamily: fontFamilies.bodySemi,
  },
  mono: {
    fontSize: fontSizes.mono,
    lineHeight: 18,
    fontWeight: "500",
    fontFamily: fontFamilies.monoMedium,
  },
} as const satisfies Record<string, TypographyToken>;

/**
 * Numeric text helper for money/quota figures (style guide `.tabular` class):
 * fixed-width digits keep counters from shifting as values change.
 */
export const tabularNums: { fontVariant: "tabular-nums"[] } = {
  fontVariant: ["tabular-nums"],
};

/** Minimum touch target from the style guide (buttons, inputs). */
export const minTouchTarget = 44;

/** Visual height of compact controls such as chips (style guide `.btn-sm`). */
export const compactControlHeight = 36;

/** Extends a compact control's touch area to `minTouchTarget`. */
export const compactHitSlop = {
  top: (minTouchTarget - compactControlHeight) / 2,
  bottom: (minTouchTarget - compactControlHeight) / 2,
  left: 0,
  right: 0,
} as const;

/** Pill badge box (style guide `.badge`); every badge shares it so sizes match. */
export const badgeLayout = {
  borderRadius: radii.full,
  borderWidth: 1,
  paddingHorizontal: spacing.sm,
  paddingVertical: 2,
} as const;

/** Badge label: caption type without Android's extra font padding. */
export const badgeText = {
  ...typography.caption,
  includeFontPadding: false,
} as const;

export type BadgeToken = {
  label: string;
  color: string;
  bg: string;
  border?: string;
};

/** Physical condition (`condition`). */
export const assetConditionBadge = {
  good: { label: "Good", color: palette.success, bg: palette.successBg },
  damaged: { label: "Damaged", color: palette.danger, bg: palette.dangerBg },
  under_repair: { label: "Under Repair", color: palette.warning, bg: palette.warningBg },
} as const satisfies Record<string, BadgeToken>;

/** Operational status (`operational_status`). */
export const assetStatusBadge = {
  available: { label: "Available", color: palette.success, bg: palette.successBg },
  borrowed: { label: "Borrowed", color: palette.info, bg: palette.infoBg },
  under_maintenance: {
    label: "Under Maintenance",
    color: palette.warning,
    bg: palette.warningBg,
  },
  retired: { label: "Retired", color: palette.neutral, bg: palette.neutralBg },
  lost: { label: "Lost", color: palette.danger, bg: palette.dangerBg },
} as const satisfies Record<string, BadgeToken>;

export type AssetCondition = keyof typeof assetConditionBadge;
export type AssetStatus = keyof typeof assetStatusBadge;

/** RBAC role badges (style guide section 03). */
export const roleBadge = {
  super_admin: {
    label: "Super Admin",
    color: palette.purple,
    bg: palette.purpleBg,
    border: "#C4B5FD",
  },
  company_owner: {
    label: "Company Owner",
    color: palette.primary,
    bg: palette.primarySoft,
    border: "#BFDBFE",
  },
  company_admin: {
    label: "Company Admin",
    color: palette.info,
    bg: palette.infoBg,
    border: "#7DD3FC",
  },
  office_admin: {
    label: "Office Admin",
    color: palette.success,
    bg: palette.successBg,
    border: "#86EFAC",
  },
  inventory_manager: {
    label: "Inventory Manager",
    color: palette.neutral,
    bg: palette.neutralBg,
    border: "#CBD5E1",
  },
} as const satisfies Record<string, BadgeToken>;

/** Task 3.4 naming alias for the same RBAC badge map. */
export const rbacRoleBadge = roleBadge;

export type RoleKey = keyof typeof roleBadge;

/** Subscription tier badges (module 04, task 3.2). */
export const subscriptionTierBadge = {
  free: {
    label: "Free",
    color: palette.neutral,
    bg: palette.neutralBg,
    border: "#CBD5E1",
  },
  pro: {
    label: "Pro",
    color: palette.primary,
    bg: palette.primarySoft,
    border: "#BFDBFE",
  },
  enterprise: {
    label: "Enterprise",
    color: palette.purple,
    bg: palette.purpleBg,
    border: "#C4B5FD",
  },
} as const satisfies Record<string, BadgeToken>;

/** Subscription lifecycle badges (module 04, task 3.2). */
export const subscriptionStatusBadge = {
  active: {
    label: "Active",
    color: palette.success,
    bg: palette.successBg,
    border: "#86EFAC",
  },
  past_due: {
    label: "Past Due",
    color: palette.warning,
    bg: palette.warningBg,
    border: "#FCD34D",
  },
  cancelled: {
    label: "Cancelled",
    color: palette.neutral,
    bg: palette.neutralBg,
    border: "#CBD5E1",
  },
  expired: {
    label: "Expired",
    color: palette.danger,
    bg: palette.dangerBg,
    border: "#FCA5A5",
  },
  soft_locked: {
    label: "Soft Lock",
    color: palette.danger,
    bg: palette.dangerBg,
    border: "#FCA5A5",
  },
} as const satisfies Record<string, BadgeToken>;

export type SubscriptionTierKey = keyof typeof subscriptionTierBadge;
export type SubscriptionStatusKey = keyof typeof subscriptionStatusBadge;

/** Borrowing workflow status badges (module 08; style guide section 03). */
export const borrowingStatusBadge = {
  pending_approval: {
    label: "Pending Approval",
    color: palette.warning,
    bg: palette.warningBg,
    border: "#FCD34D",
  },
  approved: {
    label: "Approved",
    color: palette.primary,
    bg: palette.primarySoft,
    border: "#BFDBFE",
  },
  ready_for_handover: {
    label: "Ready for Handover",
    color: palette.info,
    bg: palette.infoBg,
    border: "#7DD3FC",
  },
  borrowed: {
    label: "Borrowed",
    color: palette.info,
    bg: palette.infoBg,
    border: "#7DD3FC",
  },
  partially_returned: {
    label: "Partially Returned",
    color: palette.purple,
    bg: palette.purpleBg,
    border: "#C4B5FD",
  },
  return_requested: {
    label: "Return Requested",
    color: palette.warning,
    bg: palette.warningBg,
    border: "#FCD34D",
  },
  overdue: {
    label: "Overdue",
    color: palette.danger,
    bg: palette.dangerBg,
    border: "#FCA5A5",
  },
  completed: {
    label: "Completed",
    color: palette.success,
    bg: palette.successBg,
    border: "#86EFAC",
  },
  rejected: {
    label: "Rejected",
    color: palette.neutral,
    bg: palette.neutralBg,
    border: "#CBD5E1",
  },
  cancelled: {
    label: "Cancelled",
    color: palette.neutral,
    bg: palette.neutralBg,
    border: "#CBD5E1",
  },
  expired: {
    label: "Expired",
    color: palette.neutral,
    bg: palette.neutralBg,
    border: "#CBD5E1",
  },
} as const satisfies Record<string, BadgeToken>;

export type BorrowingStatusKey = keyof typeof borrowingStatusBadge;
