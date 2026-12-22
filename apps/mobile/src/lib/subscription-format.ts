/**
 * Pure display helpers for the Subscription Management screen (task 3.2).
 *
 * Everything here is framework-free (no React Native, no API client) so the
 * quota math, currency/date formatting, and tier comparison can be unit tested
 * in Node. Screens import these helpers to keep the JSX declarative.
 */

import {
  type BadgeToken,
  subscriptionStatusBadge,
  subscriptionTierBadge,
} from "../theme/tokens.ts";

/** Tier order used by the comparison cards and upgrade/downgrade detection. */
export const PLAN_ORDER = ["free", "pro", "enterprise"] as const;
export type PlanCode = (typeof PLAN_ORDER)[number];

/** Structural subset of `PlanResponse` used by the UI helpers. */
export type PlanLike = {
  code: string;
  name: string;
  price_monthly: string | number;
  currency: string;
  max_offices: number;
  max_offices_unlimited: boolean;
  max_assets: number;
  max_assets_unlimited: boolean;
  max_users: number;
  max_users_unlimited: boolean;
  inter_office_borrowing: boolean;
  company_dashboard: boolean;
  full_reports: boolean;
  export_reports: boolean;
  email_alerts: boolean;
};

/** Structural subset of `QuotaUsageResponse` used by the quota cards. */
export type QuotaLike = {
  resource: string;
  used: number;
  limit?: number | null;
  remaining?: number | null;
  unlimited: boolean;
  exceeded: boolean;
};

/** Structural subset of `SubscriptionStateResponse` used by the summary card. */
export type SubscriptionStateLike = {
  status: string;
  current_period_end: string | null;
  grace_period_ends_at: string | null;
  pending_downgrade_plan: { code: string; name: string } | null;
  cancel_at_period_end: boolean;
  soft_locked: boolean;
};

export type PlanRelationship = "current" | "upgrade" | "downgrade" | "unknown";

export type PlanFeature = {
  label: string;
  included: boolean;
};

export type QuotaTone = "success" | "warning" | "danger";

const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

function planRank(code: string): number {
  const index = PLAN_ORDER.indexOf(code as PlanCode);
  return index === -1 ? PLAN_ORDER.length : index;
}

/** Relationship of `targetCode` to the currently active `currentCode`. */
export function planRelationship(currentCode: string, targetCode: string): PlanRelationship {
  const current = PLAN_ORDER.indexOf(currentCode as PlanCode);
  const target = PLAN_ORDER.indexOf(targetCode as PlanCode);
  if (current === -1 || target === -1) return "unknown";
  if (current === target) return "current";
  return target > current ? "upgrade" : "downgrade";
}

/** Badge for a tier, falling back to a neutral label for unknown codes. */
export function tierBadge(code: string): BadgeToken {
  return (
    subscriptionTierBadge[code as keyof typeof subscriptionTierBadge] ?? {
      label: code,
      color: "#64748B",
      bg: "#F1F5F9",
    }
  );
}

/**
 * Badge for the lifecycle status. A Soft Lock takes precedence over the raw
 * status because it is the state the user must act on.
 */
export function statusBadge(status: string, softLocked = false): BadgeToken {
  if (softLocked) return subscriptionStatusBadge.soft_locked;
  return (
    subscriptionStatusBadge[status as keyof typeof subscriptionStatusBadge] ?? {
      label: status,
      color: "#64748B",
      bg: "#F1F5F9",
    }
  );
}

/** Percentage of the quota consumed, clamped to 0-100 (0 when unlimited). */
export function quotaPercent(quota: QuotaLike): number {
  if (quota.unlimited || quota.limit == null || quota.limit <= 0) return 0;
  const percent = (quota.used / quota.limit) * 100;
  return Math.min(100, Math.max(0, Math.round(percent)));
}

/** `used / limit` label shown on the meter; unlimited plans show an infinity. */
export function quotaLabel(quota: QuotaLike): string {
  if (quota.unlimited || quota.limit == null) return `${quota.used} / ∞`;
  return `${quota.used} / ${quota.limit}`;
}

/** Color tone for the progress bar: exhausted > 80% > comfortable. */
export function quotaTone(quota: QuotaLike): QuotaTone {
  if (quota.exceeded) return "danger";
  if (quotaPercent(quota) >= 80) return "warning";
  return "success";
}

/** Indonesian rupiah formatting without fractional digits (`Rp179.000`). */
export function formatCurrency(amount: string | number, currency = "IDR"): string {
  const value = typeof amount === "number" ? amount : Number.parseFloat(amount);
  if (!Number.isFinite(value)) return "—";
  const grouped = Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return currency === "IDR" ? `Rp${grouped}` : `${grouped} ${currency}`;
}

/** `16 Des 2026` in UTC so tests and devices agree on the calendar day. */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return `${date.getUTCDate()} ${MONTHS_SHORT[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** `1 Jan 2026 – 31 Jan 2026`, tolerating a missing start or end. */
export function formatDateRange(
  start: string | null | undefined,
  end: string | null | undefined,
): string {
  if (!start && !end) return "—";
  return `${formatDate(start)} – ${formatDate(end)}`;
}

/** Invoice status badge (the billing simulator only emits these three). */
export const invoiceStatusBadge = {
  pending: {
    label: "Menunggu",
    color: "#D97706",
    bg: "#FEF3C7",
    border: "#FCD34D",
  },
  paid: {
    label: "Lunas",
    color: "#16A34A",
    bg: "#DCFCE7",
    border: "#86EFAC",
  },
  failed: {
    label: "Gagal",
    color: "#DC2626",
    bg: "#FEE2E2",
    border: "#FCA5A5",
  },
} as const satisfies Record<string, BadgeToken>;

export function invoiceBadge(status: string): BadgeToken {
  return (
    invoiceStatusBadge[status as keyof typeof invoiceStatusBadge] ?? {
      label: status,
      color: "#64748B",
      bg: "#F1F5F9",
    }
  );
}

function quotaText(limit: number, unlimited: boolean, unit: string): string {
  return unlimited ? `${unit} tanpa batas` : `${limit} ${unit}`;
}

/** Feature rows for the three-tier comparison cards. */
export function planFeatures(plan: PlanLike): PlanFeature[] {
  return [
    { label: quotaText(plan.max_offices, plan.max_offices_unlimited, "kantor"), included: true },
    { label: quotaText(plan.max_assets, plan.max_assets_unlimited, "aset"), included: true },
    { label: quotaText(plan.max_users, plan.max_users_unlimited, "pengguna"), included: true },
    { label: "Pinjam antar-kantor", included: plan.inter_office_borrowing },
    { label: "Dashboard perusahaan", included: plan.company_dashboard },
    { label: "Laporan lengkap", included: plan.full_reports },
    { label: "Ekspor laporan", included: plan.export_reports },
    { label: "Email alert", included: plan.email_alerts },
  ];
}

/**
 * One-line description of the next billing event. Ordered by urgency so the
 * screen never shows a stale renewal date while a downgrade is scheduled.
 */
export function periodSummary(
  state: SubscriptionStateLike,
  planName: string,
): string {
  if (state.soft_locked) {
    return "Soft Lock aktif: pembuatan data baru dibatasi sampai pemakaian kembali di bawah kuota paket.";
  }
  if (state.status === "past_due") {
    return state.grace_period_ends_at
      ? `Pembayaran gagal. Masa tenggang berakhir ${formatDate(state.grace_period_ends_at)}.`
      : "Pembayaran gagal. Segera selesaikan pembayaran sebelum masa tenggang berakhir.";
  }
  if (state.pending_downgrade_plan) {
    return `Paket turun ke ${state.pending_downgrade_plan.name} pada ${formatDate(
      state.current_period_end,
    )}.`;
  }
  if (state.cancel_at_period_end) {
    return `Perpanjangan dibatalkan. Paket ${planName} tetap aktif sampai ${formatDate(
      state.current_period_end,
    )}.`;
  }
  if (state.current_period_end) {
    return `Periode berikutnya diperpanjang ${formatDate(state.current_period_end)}.`;
  }
  return "Belum ada periode langganan aktif.";
}

export type CheckoutFlowKind = "midtrans" | "internal_simulator";

/** Select the checkout modal flow from the backend payment provider identifier. */
export function resolveCheckoutFlow(provider: string | null | undefined): CheckoutFlowKind {
  return provider === "midtrans" ? "midtrans" : "internal_simulator";
}

/** Recommendation shown on the primary upgrade CTA ("upgrade terbaik"). */
export function nextPlanCode(currentCode: string): PlanCode | null {
  const next = planRank(currentCode) + 1;
  return next < PLAN_ORDER.length ? PLAN_ORDER[next] : null;
}

export const QUOTA_RESOURCE_LABEL: Record<string, string> = {
  offices: "Kantor",
  assets: "Aset",
  users: "Pengguna",
};

export function quotaResourceLabel(resource: string): string {
  return QUOTA_RESOURCE_LABEL[resource] ?? resource;
}
