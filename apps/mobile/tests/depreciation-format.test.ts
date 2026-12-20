import assert from "node:assert/strict";
import { test } from "node:test";

import {
  accumulatedLabel,
  DEPRECIATION_DISCLAIMER_FALLBACK,
  DEPRECIATION_METHOD_LABEL,
  depreciationCardModel,
  depreciationMethodLabel,
  depreciationState,
  disclaimerText,
  moneyLabel,
  nextSummaryOffset,
  summaryTotalsModel,
  usefulLifeLabel,
  type AssetDepreciationLike,
  type DepreciationSummaryLike,
} from "../src/lib/depreciation-format.ts";

const DISCLAIMER =
  "Nilai buku adalah estimasi manajerial internal dan belum tentu sesuai PSAK atau ketentuan pajak.";

/** PRD Bagian 14 reference asset evaluated on day 180 (2025-06-30). */
function reference(
  overrides: Partial<AssetDepreciationLike> = {},
): AssetDepreciationLike {
  return {
    is_depreciable: true,
    method: "straight_line",
    purchase_price: "15000000.00",
    residual_value: "1000000.00",
    useful_life_months: 60,
    depreciation_start_date: "2025-01-01",
    depreciation_stopped_at: null,
    accumulated_depreciation: "1380065.72",
    current_book_value: "13619934.28",
    as_of_date: "2025-06-30",
    disclaimer: DISCLAIMER,
    ...overrides,
  };
}

function summary(
  overrides: Partial<DepreciationSummaryLike> = {},
): DepreciationSummaryLike {
  return {
    as_of_date: "2025-06-30",
    total_assets: 2,
    depreciable_assets: 1,
    total_acquisition_cost: "115000000.00",
    total_accumulated_depreciation: "1380065.72",
    total_book_value: "113619934.28",
    assets: [{}, {}],
    ...overrides,
  };
}

test("moneyLabel formats API decimals as whole Rupiah and keeps missing values explicit", () => {
  assert.equal(moneyLabel("13619934.28"), "Rp13.619.934");
  assert.equal(moneyLabel("0.00"), "Rp0");
  assert.equal(moneyLabel(null), "—");
  assert.equal(moneyLabel(""), "—");
});

test("accumulatedLabel shows a reduction sign except for zero or missing values", () => {
  assert.equal(accumulatedLabel("1380065.72"), "-Rp1.380.066");
  assert.equal(accumulatedLabel("0.00"), "Rp0");
  assert.equal(accumulatedLabel(null), "—");
});

test("usefulLifeLabel spells months and whole years without ambiguity", () => {
  assert.equal(usefulLifeLabel(60), "60 bulan (5 tahun)");
  assert.equal(usefulLifeLabel(18), "18 bulan (1 tahun 6 bulan)");
  assert.equal(usefulLifeLabel(6), "6 bulan");
  assert.equal(usefulLifeLabel(null), "—");
  assert.equal(usefulLifeLabel(0), "—");
  assert.equal(usefulLifeLabel(2.5), "—");
});

test("depreciationMethodLabel maps straight_line to the style guide label", () => {
  assert.equal(
    depreciationMethodLabel("straight_line"),
    DEPRECIATION_METHOD_LABEL,
  );
  assert.equal(depreciationMethodLabel("declining"), "declining");
});

test("disclaimerText prefers the backend wording and falls back when it is blank", () => {
  assert.equal(disclaimerText(DISCLAIMER), DISCLAIMER);
  assert.equal(disclaimerText("   "), DEPRECIATION_DISCLAIMER_FALLBACK);
  assert.equal(disclaimerText(null), DEPRECIATION_DISCLAIMER_FALLBACK);
});

test("depreciationState distinguishes active, frozen, non-depreciable and incomplete assets", () => {
  assert.equal(depreciationState(reference()), "active");
  assert.equal(
    depreciationState(reference({ depreciation_stopped_at: "2025-06-30" })),
    "frozen",
  );
  assert.equal(
    depreciationState(reference({ is_depreciable: false })),
    "not_depreciable",
  );
  assert.equal(
    depreciationState(reference({ useful_life_months: null })),
    "incomplete",
  );
  assert.equal(
    depreciationState(reference({ purchase_price: null })),
    "incomplete",
  );
});

test("depreciationCardModel renders the PRD reference case on day 180", () => {
  const model = depreciationCardModel(reference());

  assert.equal(model.state, "active");
  assert.equal(model.methodLabel, "Straight-Line");
  assert.equal(model.bookValue, "Rp13.619.934");
  assert.equal(model.acquisitionCost, "Rp15.000.000");
  assert.equal(model.accumulated, "-Rp1.380.066");
  assert.equal(model.usefulLife, "60 bulan (5 tahun)");
  assert.equal(model.residualValue, "Rp1.000.000");
  assert.equal(model.startDate, "1 Jan 2025");
  assert.equal(model.asOfDate, "30 Jun 2025");
  assert.equal(model.stateNote, null);
  assert.equal(model.disclaimer, DISCLAIMER);
  assert.match(
    model.accessibilityLabel,
    /Nilai buku saat ini Rp13\.619\.934 per 30 Jun 2025/,
  );
  assert.match(model.accessibilityLabel, /PSAK/);
});

test("depreciationCardModel explains a frozen asset and names its terminal status", () => {
  const frozen = reference({ depreciation_stopped_at: "2025-06-30" });

  assert.equal(
    depreciationCardModel(frozen, "lost").stateNote,
    "Penyusutan dihentikan sejak 30 Jun 2025 karena status Lost; nilai buku tidak berkurang lagi.",
  );
  assert.equal(
    depreciationCardModel(frozen).stateNote,
    "Penyusutan dihentikan sejak 30 Jun 2025; nilai buku tidak berkurang lagi.",
  );
});

test("depreciationCardModel keeps the acquisition cost for non-depreciable assets", () => {
  const model = depreciationCardModel(
    reference({
      is_depreciable: false,
      purchase_price: "100000000.00",
      residual_value: "0.00",
      useful_life_months: null,
      accumulated_depreciation: "0.00",
      current_book_value: "100000000.00",
    }),
  );

  assert.equal(model.state, "not_depreciable");
  assert.equal(model.bookValue, "Rp100.000.000");
  assert.equal(model.accumulated, "Rp0");
  assert.equal(model.usefulLife, "—");
  assert.match(model.stateNote ?? "", /tidak disusutkan/);
});

test("nextSummaryOffset pages by received asset rows and stops at the total", () => {
  assert.equal(
    nextSummaryOffset([
      summary({ total_assets: 45, assets: Array(20).fill({}) }),
    ]),
    20,
  );
  assert.equal(
    nextSummaryOffset([
      summary({ total_assets: 45, assets: Array(20).fill({}) }),
      summary({ total_assets: 45, assets: Array(20).fill({}) }),
      summary({ total_assets: 45, assets: Array(5).fill({}) }),
    ]),
    undefined,
  );
  assert.equal(
    nextSummaryOffset([summary({ total_assets: 0, assets: [] })]),
    undefined,
  );
});

test("nextSummaryOffset stops when a page comes back empty before the total", () => {
  assert.equal(
    nextSummaryOffset([
      summary({ total_assets: 45, assets: Array(20).fill({}) }),
      summary({ total_assets: 45, assets: [] }),
    ]),
    undefined,
  );
});

test("summaryTotalsModel formats company totals with the evaluation date", () => {
  assert.deepEqual(summaryTotalsModel(summary()), {
    acquisitionCost: "Rp115.000.000",
    accumulated: "-Rp1.380.066",
    bookValue: "Rp113.619.934",
    assetCountLabel: "2 aset • 1 disusutkan",
    asOfLabel: "Per 30 Jun 2025",
  });
});
