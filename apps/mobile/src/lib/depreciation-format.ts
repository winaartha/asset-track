/**
 * Pure display helpers for the depreciation views (module 07, tasks 2.1–2.2).
 *
 * The API owns every number: it returns `Decimal` strings already rounded with
 * `ROUND_HALF_UP`, so the app never re-computes depreciation. These helpers
 * only format those values (Rupiah, useful life, dates) and derive the card
 * state, staying framework-free so they can be unit tested in Node.
 */

import { operationalStatusBadge } from "./asset-format.ts";
import { formatCurrency, formatDate } from "./subscription-format.ts";

/**
 * Label shown in JetBrains Mono on the card (style guide Bagian 06).
 */
export const DEPRECIATION_METHOD_LABEL = "Straight-Line";

/**
 * Used only when the API returns an empty disclaimer. The backend's
 * `disclaimer` field is the source of truth and is always preferred.
 */
export const DEPRECIATION_DISCLAIMER_FALLBACK =
  "Estimasi manajerial internal; bukan laporan akuntansi/pajak resmi.";

/**
 * Asset rows per Depreciation Overview page; the API caps `limit` at 100.
 */
export const DEPRECIATION_PAGE_SIZE = 20;

/**
 * Structural subset of `AssetDepreciationResponse` used by the card.
 */
export type AssetDepreciationLike = {
  is_depreciable: boolean;
  method: string;
  purchase_price: string | null;
  residual_value: string;
  useful_life_months: number | null;
  depreciation_start_date: string | null;
  depreciation_stopped_at: string | null;
  accumulated_depreciation: string;
  current_book_value: string;
  as_of_date: string;
  disclaimer: string;
};

/**
 * - `active`: depreciating normally.
 * - `frozen`: `depreciation_stopped_at` is set (asset is `retired` / `lost`).
 * - `not_depreciable`: `is_depreciable = false`; book value = acquisition cost.
 * - `incomplete`: depreciable but missing price or useful life.
 */
export type DepreciationState =
  | "active"
  | "frozen"
  | "not_depreciable"
  | "incomplete";

export type DepreciationCardModel = {
  state: DepreciationState;
  methodLabel: string;
  bookValue: string;
  acquisitionCost: string;
  accumulated: string;
  usefulLife: string;
  residualValue: string;
  startDate: string;
  asOfDate: string;
  /** Explains a non-`active` state; `null` while depreciating normally. */
  stateNote: string | null;
  disclaimer: string;
  accessibilityLabel: string;
};

/**
 * API money string → `Rp15.000.000`; `null` (no price recorded) → `—`.
 */
export function moneyLabel(amount: string | null | undefined): string {
  if (amount === null || amount === undefined || !amount.trim()) return "—";
  return formatCurrency(amount);
}

/**
 * Accumulated depreciation is a reduction: `-Rp1.380.066`, but `Rp0` stays unsigned.
 */
export function accumulatedLabel(amount: string | null | undefined): string {
  const label = moneyLabel(amount);
  if (label === "—" || label === "Rp0") return label;
  return `-${label}`;
}

/**
 * `60` → `60 bulan (5 tahun)`, `18` → `18 bulan (1 tahun 6 bulan)`, `6` → `6 bulan`.
 */
export function usefulLifeLabel(months: number | null | undefined): string {
  if (
    months === null ||
    months === undefined ||
    !Number.isInteger(months) ||
    months <= 0
  ) {
    return "—";
  }

  const years = Math.floor(months / 12);
  const rest = months % 12;

  if (years === 0) return `${months} bulan`;
  const span = rest === 0 ? `${years} tahun` : `${years} tahun ${rest} bulan`;

  return `${months} bulan (${span})`;
}

/**
 * API `method` code → display label; unknown methods are shown as-is.
 */
export function depreciationMethodLabel(method: string): string {
  return method === "straight_line"
    ? DEPRECIATION_METHOD_LABEL
    : method.trim() || "—";
}

/**
 * Prefer the backend disclaimer so the wording stays identical everywhere.
 */
export function disclaimerText(disclaimer: string | null | undefined): string {
  return disclaimer?.trim() || DEPRECIATION_DISCLAIMER_FALLBACK;
}

export function depreciationState(
  depreciation: AssetDepreciationLike,
): DepreciationState {
  if (!depreciation.is_depreciable) return "not_depreciable";
  if (depreciation.depreciation_stopped_at) return "frozen";
  if (!depreciation.purchase_price || !depreciation.useful_life_months)
    return "incomplete";
  return "active";
}

function stateNote(
  state: DepreciationState,
  depreciation: AssetDepreciationLike,
  operationalStatus: string | null,
): string | null {
  switch (state) {
    case "frozen": {
      const since = formatDate(depreciation.depreciation_stopped_at);
      const status = operationalStatus
        ? ` karena status ${operationalStatusBadge(operationalStatus).label}`
        : "";
      return `Penyusutan dihentikan sejak ${since}${status}; nilai buku tidak berkurang lagi.`;
    }
    case "not_depreciable":
      return "Aset ini tidak disusutkan; nilai buku sama dengan harga perolehan.";
    case "incomplete":
      return "Parameter penyusutan belum lengkap; nilai buku mengikuti harga perolehan.";
    case "active":
      return null;
  }
}

/**
 * Everything `DepreciationCard` renders, derived from the API snapshot.
 *
 * `operationalStatus` is optional: when the detail screen passes it, the
 * frozen note names the terminal status (`Retired` / `Lost`).
 */
export function depreciationCardModel(
  depreciation: AssetDepreciationLike,
  operationalStatus: string | null = null,
): DepreciationCardModel {
  const state = depreciationState(depreciation);
  const model = {
    state,
    methodLabel: depreciationMethodLabel(depreciation.method),
    bookValue: moneyLabel(depreciation.current_book_value),
    acquisitionCost: moneyLabel(depreciation.purchase_price),
    accumulated: accumulatedLabel(depreciation.accumulated_depreciation),
    usefulLife: usefulLifeLabel(depreciation.useful_life_months),
    residualValue: moneyLabel(depreciation.residual_value),
    startDate: formatDate(depreciation.depreciation_start_date),
    asOfDate: formatDate(depreciation.as_of_date),
    stateNote: stateNote(state, depreciation, operationalStatus),
    disclaimer: disclaimerText(depreciation.disclaimer),
  };

  const parts = [
    `Penyusutan ${model.methodLabel}`,
    `Nilai buku saat ini ${model.bookValue} per ${model.asOfDate}`,
    `Harga perolehan ${model.acquisitionCost}`,
    `Akumulasi penyusutan ${model.accumulated}`,
    `Umur ekonomis ${model.usefulLife}`,
    `Nilai residu ${model.residualValue}`,
    model.stateNote,
    model.disclaimer,
  ].filter((part): part is string => Boolean(part));

  return { ...model, accessibilityLabel: parts.join(". ") };
}

/**
 * Structural subset of `DepreciationSummaryResponse` used by the overview.
 */
export type DepreciationSummaryLike = {
  as_of_date: string;
  total_assets: number;
  depreciable_assets: number;
  total_acquisition_cost: string;
  total_accumulated_depreciation: string;
  total_book_value: string;
  assets: readonly unknown[];
};

/**
 * Offset of the next overview page, or `undefined` when every asset in scope
 * is loaded. The summary response has no `offset` field, so the offset is the
 * number of asset rows already received across pages.
 */
export function nextSummaryOffset(
  pages: readonly Pick<DepreciationSummaryLike, "total_assets" | "assets">[],
): number | undefined {
  const loaded = pages.reduce((count, page) => count + page.assets.length, 0);
  const total = pages[0]?.total_assets ?? 0;
  const lastPage = pages[pages.length - 1];
  // An empty page means the scope shrank mid-scroll; stop instead of looping.
  if (!lastPage || lastPage.assets.length === 0) return undefined;
  return loaded < total ? loaded : undefined;
}

export type SummaryTotalsModel = {
  acquisitionCost: string;
  accumulated: string;
  bookValue: string;
  assetCountLabel: string;
  asOfLabel: string;
};

/**
 * Company/office totals for the hero card of the Depreciation Overview.
 */
export function summaryTotalsModel(
  summary: DepreciationSummaryLike,
): SummaryTotalsModel {
  return {
    acquisitionCost: moneyLabel(summary.total_acquisition_cost),
    accumulated: accumulatedLabel(summary.total_accumulated_depreciation),
    bookValue: moneyLabel(summary.total_book_value),
    assetCountLabel: `${summary.total_assets} aset • ${summary.depreciable_assets} disusutkan`,
    asOfLabel: `Per ${formatDate(summary.as_of_date)}`,
  };
}
