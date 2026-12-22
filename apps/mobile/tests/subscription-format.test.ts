import assert from "node:assert/strict";
import { test } from "node:test";

import {
  formatCurrency,
  formatDate,
  formatDateRange,
  invoiceBadge,
  nextPlanCode,
  periodSummary,
  planFeatures,
  planRelationship,
  quotaLabel,
  quotaPercent,
  quotaTone,
  resolveCheckoutFlow,
  statusBadge,
  tierBadge,
  type PlanLike,
  type QuotaLike,
  type SubscriptionStateLike,
} from "../src/lib/subscription-format.ts";
import { subscriptionStatusBadge, subscriptionTierBadge } from "../src/theme/tokens.ts";

const PLAN: PlanLike = {
  code: "pro",
  name: "Pro",
  price_monthly: "179000.00",
  currency: "IDR",
  max_offices: 3,
  max_offices_unlimited: false,
  max_assets: 500,
  max_assets_unlimited: false,
  max_users: 15,
  max_users_unlimited: false,
  inter_office_borrowing: true,
  company_dashboard: true,
  full_reports: true,
  export_reports: true,
  email_alerts: false,
};

function quota(overrides: Partial<QuotaLike> = {}): QuotaLike {
  return {
    resource: "offices",
    used: 1,
    limit: 3,
    remaining: 2,
    unlimited: false,
    exceeded: false,
    ...overrides,
  };
}

function state(overrides: Partial<SubscriptionStateLike> = {}): SubscriptionStateLike {
  return {
    status: "active",
    current_period_end: "2026-12-30T10:00:00Z",
    grace_period_ends_at: null,
    pending_downgrade_plan: null,
    cancel_at_period_end: false,
    soft_locked: false,
    ...overrides,
  };
}

test("tier and status badges cover every documented key", () => {
  assert.deepEqual(Object.keys(subscriptionTierBadge).sort(), ["enterprise", "free", "pro"]);
  assert.deepEqual(Object.keys(subscriptionStatusBadge).sort(), [
    "active",
    "cancelled",
    "expired",
    "past_due",
    "soft_locked",
  ]);

  assert.equal(tierBadge("pro").label, "Pro");
  assert.equal(tierBadge("custom").label, "custom");
  assert.equal(statusBadge("past_due").label, "Past Due");
  // Soft Lock is the state the user must act on, so it wins over the status.
  assert.equal(statusBadge("active", true).label, "Soft Lock");
  assert.equal(statusBadge("unknown").label, "unknown");
});

test("plan relationship and recommendation follow the tier order", () => {
  assert.equal(planRelationship("free", "pro"), "upgrade");
  assert.equal(planRelationship("pro", "enterprise"), "upgrade");
  assert.equal(planRelationship("enterprise", "pro"), "downgrade");
  assert.equal(planRelationship("free", "free"), "current");
  assert.equal(planRelationship("free", "platinum"), "unknown");

  assert.equal(nextPlanCode("free"), "pro");
  assert.equal(nextPlanCode("pro"), "enterprise");
  assert.equal(nextPlanCode("enterprise"), null);
  assert.equal(nextPlanCode("platinum"), null);
});

test("quota meters clamp percentages and pick a tone", () => {
  assert.equal(quotaPercent(quota({ used: 1, limit: 3 })), 33);
  assert.equal(quotaPercent(quota({ used: 9, limit: 3 })), 100);
  assert.equal(quotaPercent(quota({ used: 999, limit: null, unlimited: true })), 0);

  assert.equal(quotaLabel(quota({ used: 4, limit: 25 })), "4 / 25");
  assert.equal(quotaLabel(quota({ used: 4, limit: null, unlimited: true })), "4 / ∞");

  assert.equal(quotaTone(quota({ used: 1, limit: 10 })), "success");
  assert.equal(quotaTone(quota({ used: 9, limit: 10 })), "warning");
  assert.equal(quotaTone(quota({ used: 11, limit: 10, exceeded: true })), "danger");
  assert.equal(quotaTone(quota({ unlimited: true, used: 500, limit: null })), "success");
});

test("currency formatting drops decimals and groups thousands", () => {
  assert.equal(formatCurrency("179000.00"), "Rp179.000");
  assert.equal(formatCurrency(1500000), "Rp1.500.000");
  assert.equal(formatCurrency(0), "Rp0");
  assert.equal(formatCurrency("not-a-number"), "—");
  assert.equal(formatCurrency(1200, "USD"), "1.200 USD");
});

test("dates render as Indonesian short months", () => {
  assert.equal(formatDate("2026-12-30T10:00:00Z"), "30 Des 2026");
  assert.equal(formatDate("2026-01-01T00:00:00Z"), "1 Jan 2026");
  assert.equal(formatDate(null), "—");
  assert.equal(formatDate("nonsense"), "—");
  assert.equal(
    formatDateRange("2026-12-01T00:00:00Z", "2026-12-30T10:00:00Z"),
    "1 Des 2026 – 30 Des 2026",
  );
  assert.equal(formatDateRange(null, null), "—");
});

test("invoice badges map the three simulator statuses with a fallback", () => {
  assert.equal(invoiceBadge("paid").label, "Lunas");
  assert.equal(invoiceBadge("pending").label, "Menunggu");
  assert.equal(invoiceBadge("failed").label, "Gagal");
  assert.equal(invoiceBadge("refunded").label, "refunded");
});

test("plan features mark included and unlimited rows", () => {
  const features = planFeatures({ ...PLAN, max_assets: 0, max_assets_unlimited: true });
  const byLabel = new Map(features.map((feature) => [feature.label, feature.included]));

  assert.equal(byLabel.get("3 kantor"), true);
  assert.equal(byLabel.get("aset tanpa batas"), true);
  assert.equal(byLabel.get("Pinjam antar-kantor"), true);
  assert.equal(byLabel.get("Email alert"), false);
});

test("period summary prioritises soft lock, grace period, and scheduled changes", () => {
  assert.match(periodSummary(state({ soft_locked: true }), "Pro"), /Soft Lock aktif/);
  assert.match(
    periodSummary(
      state({ status: "past_due", grace_period_ends_at: "2026-12-20T00:00:00Z" }),
      "Pro",
    ),
    /Masa tenggang berakhir 20 Des 2026/,
  );
  assert.match(
    periodSummary(
      state({ pending_downgrade_plan: { code: "free", name: "Free" } }),
      "Pro",
    ),
    /turun ke Free pada 30 Des 2026/,
  );
  assert.match(
    periodSummary(state({ cancel_at_period_end: true }), "Pro"),
    /Perpanjangan dibatalkan/,
  );
  assert.match(periodSummary(state(), "Pro"), /diperpanjang 30 Des 2026/);
  assert.match(
    periodSummary(state({ current_period_end: null }), "Free"),
    /Belum ada periode/,
  );
});

test("resolveCheckoutFlow routes midtrans to snap flow and defaults to internal simulator", () => {
  assert.equal(resolveCheckoutFlow("midtrans"), "midtrans");
  assert.equal(resolveCheckoutFlow("internal_simulator"), "internal_simulator");
  assert.equal(resolveCheckoutFlow(null), "internal_simulator");
  assert.equal(resolveCheckoutFlow(undefined), "internal_simulator");
});
