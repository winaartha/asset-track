/**
 * Pure helpers for the Super Admin console screens (task 3.3).
 *
 * Badges, filter options, simulation actions, and plan-editor validation live
 * here so the screens stay declarative and the rules are unit tested in Node
 * (no React Native / API client imports).
 */

import { type BadgeToken } from "../theme/tokens.ts";
import { statusBadge, tierBadge } from "./subscription-format.ts";

export type CompanyStatus = "active" | "suspended";
export type SubscriptionOverrideStatus = "active" | "past_due" | "cancelled" | "expired";
export type BillingSimulationAction =
  | "advance_to_past_due"
  | "expire_grace_period"
  | "renew_period"
  | "apply_pending_downgrade";

export type CompanySummaryLike = {
  id: string;
  name: string;
  email: string;
  status: string;
  plan_code: string;
  plan_name: string;
  subscription_status: string;
  soft_locked: boolean;
  current_period_end: string | null;
  grace_period_ends_at: string | null;
};

export type PlanLike = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  price_monthly: string | number;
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

export type ChoiceOption<T extends string> = {
  value: T;
  label: string;
  description?: string;
};

/** Tenant company status (companies.status). */
export const COMPANY_STATUS_BADGE = {
  active: {
    label: "Aktif",
    color: "#16A34A",
    bg: "#DCFCE7",
    border: "#86EFAC",
  },
  suspended: {
    label: "Ditangguhkan",
    color: "#DC2626",
    bg: "#FEE2E2",
    border: "#FCA5A5",
  },
} as const satisfies Record<string, BadgeToken>;

export function companyStatusBadge(status: string): BadgeToken {
  return (
    COMPANY_STATUS_BADGE[status as keyof typeof COMPANY_STATUS_BADGE] ?? {
      label: status,
      color: "#64748B",
      bg: "#F1F5F9",
    }
  );
}

export type CompanyStatusFilter = "all" | CompanyStatus;

export const COMPANY_STATUS_FILTERS: readonly ChoiceOption<CompanyStatusFilter>[] = [
  { value: "all", label: "Semua" },
  { value: "active", label: "Aktif" },
  { value: "suspended", label: "Ditangguhkan" },
];

/** Every plan code offered by the platform; used by the plan filter chips. */
export const PLAN_FILTERS: readonly ChoiceOption<string>[] = [
  { value: "all", label: "Semua paket" },
  { value: "free", label: "Free" },
  { value: "pro", label: "Pro" },
  { value: "enterprise", label: "Enterprise" },
];

export type PlanCode = "free" | "pro" | "enterprise";

/** Tiers an operator may pin on a tenant from the override form. */
export const PLAN_TIER_OPTIONS: readonly ChoiceOption<PlanCode>[] = [
  { value: "free", label: "Free" },
  { value: "pro", label: "Pro" },
  { value: "enterprise", label: "Enterprise" },
];

export const SUBSCRIPTION_STATUS_OPTIONS: readonly ChoiceOption<SubscriptionOverrideStatus>[] = [
  { value: "active", label: "Active", description: "Langganan berjalan normal." },
  { value: "past_due", label: "Past Due", description: "Pembayaran gagal, masih dalam masa tenggang." },
  { value: "cancelled", label: "Cancelled", description: "Perpanjangan dibatalkan." },
  { value: "expired", label: "Expired", description: "Periode langganan sudah berakhir." },
];

export const BILLING_SIMULATION_ACTIONS: readonly ChoiceOption<BillingSimulationAction>[] = [
  {
    value: "advance_to_past_due",
    label: "Percepat Jatuh Tempo",
    description: "Memindahkan langganan ke past_due dengan masa tenggang 7 hari.",
  },
  {
    value: "expire_grace_period",
    label: "Akhiri Masa Tenggang",
    description: "Menjalankan job evaluasi sehingga langganan turun ke Free.",
  },
  {
    value: "renew_period",
    label: "Perpanjang Periode",
    description: "Mengaktifkan 30 hari baru pada paket yang sama.",
  },
  {
    value: "apply_pending_downgrade",
    label: "Terapkan Downgrade",
    description: "Menerapkan downgrade yang sudah dijadwalkan.",
  },
];

/** Short line under the company name: tier + lifecycle status. */
export function companyStatusLine(company: CompanySummaryLike): string {
  return `${company.plan_name} • ${statusBadge(company.subscription_status, company.soft_locked).label}`;
}

/** Badge for the tier column of the company row. */
export function companyTierBadge(code: string): BadgeToken {
  return tierBadge(code);
}

export type PlanFormValues = {
  name: string;
  description: string;
  price_monthly: string;
  max_offices: string;
  max_assets: string;
  max_users: string;
  inter_office_borrowing: boolean;
  company_dashboard: boolean;
  full_reports: boolean;
  export_reports: boolean;
  email_alerts: boolean;
};

export type PlanFormErrors = Partial<Record<keyof PlanFormValues, string>>;

const MAX_NAME_LENGTH = 80;

export function planToForm(plan: PlanLike): PlanFormValues {
  return {
    name: plan.name,
    description: plan.description ?? "",
    price_monthly: String(plan.price_monthly),
    max_offices: String(plan.max_offices),
    max_assets: String(plan.max_assets),
    max_users: String(plan.max_users),
    inter_office_borrowing: plan.inter_office_borrowing,
    company_dashboard: plan.company_dashboard,
    full_reports: plan.full_reports,
    export_reports: plan.export_reports,
    email_alerts: plan.email_alerts,
  };
}

function parseNonNegative(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  const parsed = Number(trimmed.replace(/,/g, "."));
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return parsed;
}

export function validatePlanForm(values: PlanFormValues): PlanFormErrors {
  const errors: PlanFormErrors = {};

  if (values.name.trim().length === 0) errors.name = "Nama paket wajib diisi.";
  else if (values.name.trim().length > MAX_NAME_LENGTH) {
    errors.name = `Nama paket maksimal ${MAX_NAME_LENGTH} karakter.`;
  }

  const price = parseNonNegative(values.price_monthly);
  if (price === null) errors.price_monthly = "Harga harus berupa angka ≥ 0.";

  for (const field of ["max_offices", "max_assets", "max_users"] as const) {
    const parsed = parseNonNegative(values[field]);
    if (parsed === null) {
      errors[field] = "Kuota harus berupa bilangan bulat ≥ 0.";
    } else if (!Number.isInteger(parsed)) {
      errors[field] = "Kuota harus berupa bilangan bulat.";
    }
  }

  return errors;
}

export function hasPlanErrors(errors: PlanFormErrors): boolean {
  return Object.keys(errors).length > 0;
}

/**
 * Request body for `PATCH /super-admin/plans/{id}`. Numbers are parsed so the
 * backend receives real JSON numbers instead of strings.
 */
export function buildPlanUpdatePayload(values: PlanFormValues): {
  name: string;
  description: string | null;
  price_monthly: number;
  max_offices: number;
  max_assets: number;
  max_users: number;
  inter_office_borrowing: boolean;
  company_dashboard: boolean;
  full_reports: boolean;
  export_reports: boolean;
  email_alerts: boolean;
} {
  const description = values.description.trim();
  return {
    name: values.name.trim(),
    description: description.length > 0 ? description : null,
    price_monthly: parseNonNegative(values.price_monthly) ?? 0,
    max_offices: parseNonNegative(values.max_offices) ?? 0,
    max_assets: parseNonNegative(values.max_assets) ?? 0,
    max_users: parseNonNegative(values.max_users) ?? 0,
    inter_office_borrowing: values.inter_office_borrowing,
    company_dashboard: values.company_dashboard,
    full_reports: values.full_reports,
    export_reports: values.export_reports,
    email_alerts: values.email_alerts,
  };
}

/** Request body for the subscription override form. */
export function buildOverridePayload(payload: {
  plan_code?: PlanCode | null;
  status?: SubscriptionOverrideStatus | null;
  soft_locked?: boolean | null;
  extend_days?: string;
}): {
  plan_code?: PlanCode;
  status?: SubscriptionOverrideStatus;
  soft_locked?: boolean;
  extend_days?: number;
} {
  const body: {
    plan_code?: PlanCode;
    status?: SubscriptionOverrideStatus;
    soft_locked?: boolean;
    extend_days?: number;
  } = {};

  if (payload.plan_code) body.plan_code = payload.plan_code;
  if (payload.status) body.status = payload.status;
  if (payload.soft_locked !== null && payload.soft_locked !== undefined) {
    body.soft_locked = payload.soft_locked;
  }
  if (payload.extend_days !== undefined && payload.extend_days.trim().length > 0) {
    const days = Number(payload.extend_days);
    if (Number.isInteger(days) && days >= 1 && days <= 365) body.extend_days = days;
  }

  return body;
}

/** One-line description of a simulated transition, shown in the dialog. */
export function describeSimulation(action: BillingSimulationAction): string {
  return (
    BILLING_SIMULATION_ACTIONS.find((option) => option.value === action)?.description ??
    "Menjalankan simulasi billing."
  );
}
