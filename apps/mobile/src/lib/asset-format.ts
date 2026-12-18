/**
 * Pure display, filter, and quota helpers for the Asset List screen
 * (module 06, task 3.1).
 *
 * Everything here is framework-free so badge fallbacks, ownership/quota
 * formatting, and query mapping can be unit tested in Node.
 */

import {
  assetConditionBadge,
  assetStatusBadge,
  type BadgeToken,
} from "../theme/tokens.ts";
import { formatCurrency } from "./subscription-format.ts";

export type AssetConditionKey = keyof typeof assetConditionBadge;
export type AssetStatusKey = keyof typeof assetStatusBadge;

/** Canonical order used by filter chips and fallback rendering. */
export const ASSET_CONDITION_KEYS = [
  "good",
  "damaged",
  "under_repair",
] as const satisfies readonly AssetConditionKey[];

export const ASSET_STATUS_KEYS = [
  "available",
  "borrowed",
  "under_maintenance",
  "retired",
  "lost",
] as const satisfies readonly AssetStatusKey[];

const FALLBACK_BADGE = {
  color: "#64748B",
  bg: "#F1F5F9",
} as const;

/**
 * Physical-condition badge. The condition badge adds a solid dot in the UI;
 * the status badge stays text-only so the two states never read as one pill.
 */
export function conditionBadge(condition: string): BadgeToken {
  return (
    assetConditionBadge[condition as AssetConditionKey] ?? {
      label: condition || "—",
      ...FALLBACK_BADGE,
    }
  );
}

/** Operational-status badge (separate from physical condition). */
export function operationalStatusBadge(status: string): BadgeToken {
  return (
    assetStatusBadge[status as AssetStatusKey] ?? {
      label: status || "—",
      ...FALLBACK_BADGE,
    }
  );
}

/** Structural subset of `AssetSummaryResponse` consumed by the screen. */
export type AssetSummaryLike = {
  asset_code: string;
  asset_name: string;
  category_name: string;
  home_office_name: string;
  current_office_name: string;
  condition: string;
  operational_status: string;
  is_depreciable: boolean;
  purchase_price: string | null;
  current_book_value: string | null;
  primary_photo_url?: string | null;
};

/** `AST-BALI-0012 • Elektronik & IT` (degrades to whichever part exists). */
export function assetMetaLine(
  asset: Pick<AssetSummaryLike, "asset_code" | "category_name">,
): string {
  const code = asset.asset_code.trim();
  const category = asset.category_name.trim();
  if (code && category) return `${code} • ${category}`;
  return code || category || "—";
}

/** Ownership vs physical-location office names, with safe placeholders. */
export function ownershipParts(
  asset: Pick<AssetSummaryLike, "home_office_name" | "current_office_name">,
): { homeOffice: string; currentOffice: string } {
  return {
    homeOffice: asset.home_office_name.trim() || "—",
    currentOffice: asset.current_office_name.trim() || "—",
  };
}

/** Accessible text for the `Milik: <home> → Lokasi saat ini: <current>` row. */
export function ownershipSummary(
  asset: Pick<AssetSummaryLike, "home_office_name" | "current_office_name">,
): string {
  const { homeOffice, currentOffice } = ownershipParts(asset);
  return `Milik: ${homeOffice} → Lokasi saat ini: ${currentOffice}`;
}

/**
 * Rupiah book value for the tabular badge on the card. Falls back to the
 * purchase price for non-depreciable records, and to an em dash when the API
 * stores no financial value at all.
 */
export function bookValueLabel(
  asset: Pick<
    AssetSummaryLike,
    "current_book_value" | "purchase_price" | "is_depreciable"
  >,
): string {
  const current = asset.current_book_value?.trim() || null;
  const purchase = asset.purchase_price?.trim() || null;
  const raw = current ?? (asset.is_depreciable ? null : purchase);
  if (raw === null) return "—";
  return formatCurrency(raw);
}

export type AssetFilters = {
  search: string;
  homeOfficeId: string | null;
  categoryId: string | null;
  condition: AssetConditionKey | null;
  status: AssetStatusKey | null;
};

export const EMPTY_ASSET_FILTERS: AssetFilters = {
  search: "",
  homeOfficeId: null,
  categoryId: null,
  condition: null,
  status: null,
};

/** Number of active search/filter controls (used for the reset affordance). */
export function countActiveAssetFilters(filters: AssetFilters): number {
  let count = 0;
  if (filters.search.trim()) count += 1;
  if (filters.homeOfficeId) count += 1;
  if (filters.categoryId) count += 1;
  if (filters.condition) count += 1;
  if (filters.status) count += 1;
  return count;
}

export function hasActiveAssetFilters(filters: AssetFilters): boolean {
  return countActiveAssetFilters(filters) > 0;
}

/** Structural subset of the generated `AssetListQuery` DTO. */
export type AssetListQueryParams = {
  limit: number;
  offset: number;
  search?: string;
  home_office_id?: string;
  category_id?: string;
  condition?: AssetConditionKey;
  operational_status?: AssetStatusKey;
};

/** Maps UI filter state to `GET /api/v1/assets` query params. */
export function assetListQuery(
  filters: AssetFilters,
  offset: number,
  limit: number,
): AssetListQueryParams {
  const query: AssetListQueryParams = { limit, offset };
  const search = filters.search.trim();
  if (search) query.search = search;
  if (filters.homeOfficeId) query.home_office_id = filters.homeOfficeId;
  if (filters.categoryId) query.category_id = filters.categoryId;
  if (filters.condition) query.condition = filters.condition;
  if (filters.status) query.operational_status = filters.status;
  return query;
}

/** Structural subset of `SubscriptionStateResponse` used by the quota lock. */
export type AssetUsageLike = {
  resource: string;
  used: number;
  limit?: number | null;
  remaining?: number | null;
  unlimited: boolean;
  exceeded: boolean;
};

export type AssetLockSourceLike = {
  soft_locked: boolean;
  plan?: { name?: string } | null;
  usage: readonly AssetUsageLike[];
};

export type AssetLockState = {
  locked: boolean;
  reason: "soft_locked" | "quota" | null;
  title: string;
  message: string;
  used: number | null;
  limit: number | null;
  unlimited: boolean;
};

const UNLOCKED: AssetLockState = {
  locked: false,
  reason: null,
  title: "",
  message: "",
  used: null,
  limit: null,
  unlimited: false,
};

/**
 * Derives the add-asset lock from the subscription snapshot.
 *
 * The banner is advisory: the backend still enforces `max_assets` and Soft
 * Lock, but disabling the CTA early explains the restriction before the user
 * fills out the add form. Existing assets remain readable in both states.
 */
export function assetLockFromSubscription(
  source: AssetLockSourceLike | null | undefined,
): AssetLockState {
  if (!source) return UNLOCKED;

  const usage = source.usage.find((entry) => entry.resource === "assets") ?? null;
  const base = {
    used: usage?.used ?? null,
    limit: usage?.limit ?? null,
    unlimited: usage?.unlimited ?? false,
  };

  if (source.soft_locked) {
    return {
      ...base,
      locked: true,
      reason: "soft_locked",
      title: "Soft Lock Aktif",
      message:
        "Perusahaan melebihi kuota paket aktif. Semua data lama tetap dapat dibaca, tetapi penambahan aset baru dibatasi sampai pemakaian kembali di bawah kuota.",
    };
  }

  if (!usage) return UNLOCKED;

  const atLimit =
    !usage.unlimited &&
    usage.limit != null &&
    (usage.remaining != null
      ? usage.remaining <= 0
      : usage.used >= usage.limit);

  if (!usage.unlimited && (usage.exceeded || atLimit)) {
    const planName = source.plan?.name?.trim() || "aktif";
    const quota = usage.limit != null ? ` (${usage.used}/${usage.limit})` : "";
    return {
      ...base,
      locked: true,
      reason: "quota",
      title: "Kuota Aset Penuh",
      message: `Kuota aset paket ${planName}${quota} sudah habis. Upgrade paket langganan untuk menambah aset baru.`,
    };
  }

  return {
    ...base,
    locked: false,
    reason: null,
    title: "",
    message: "",
  };
}
