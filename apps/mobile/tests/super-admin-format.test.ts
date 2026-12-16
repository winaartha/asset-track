import assert from "node:assert/strict";
import { test } from "node:test";

import {
  BILLING_SIMULATION_ACTIONS,
  buildOverridePayload,
  buildPlanUpdatePayload,
  companyStatusBadge,
  companyStatusLine,
  companyTierBadge,
  describeSimulation,
  hasPlanErrors,
  planToForm,
  validatePlanForm,
  type CompanySummaryLike,
  type PlanLike,
} from "../src/lib/super-admin-format.ts";

const PLAN: PlanLike = {
  id: "plan-pro",
  code: "pro",
  name: "Pro",
  description: "Untuk tim yang bertumbuh",
  price_monthly: "179000.00",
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

const COMPANY: CompanySummaryLike = {
  id: "company-1",
  name: "PT Sinar",
  email: "owner@sinar.test",
  status: "active",
  plan_code: "pro",
  plan_name: "Pro",
  subscription_status: "active",
  soft_locked: false,
  current_period_end: "2026-12-30T10:00:00Z",
  grace_period_ends_at: null,
};

test("company status badges map active/suspended with a fallback", () => {
  assert.equal(companyStatusBadge("active").label, "Aktif");
  assert.equal(companyStatusBadge("suspended").label, "Ditangguhkan");
  assert.equal(companyStatusBadge("unknown").label, "unknown");
});

test("company status line combines tier and lifecycle status", () => {
  assert.equal(companyStatusLine(COMPANY), "Pro • Active");
  assert.equal(
    companyStatusLine({ ...COMPANY, plan_code: "free", plan_name: "Free", soft_locked: true }),
    "Free • Soft Lock",
  );
  assert.equal(companyTierBadge("enterprise").label, "Enterprise");
});

test("planToForm converts a plan into editable strings", () => {
  const form = planToForm(PLAN);
  assert.equal(form.name, "Pro");
  assert.equal(form.price_monthly, "179000.00");
  assert.equal(form.max_assets, "500");
  assert.equal(form.inter_office_borrowing, true);
  assert.equal(form.email_alerts, false);
});

test("validatePlanForm rejects blank names and non-numeric quotas", () => {
  const valid = planToForm(PLAN);
  assert.deepEqual(validatePlanForm(valid), {});
  assert.equal(hasPlanErrors(validatePlanForm(valid)), false);

  const blank = validatePlanForm({ ...valid, name: "   " });
  assert.match(blank.name ?? "", /wajib diisi/);

  const tooLong = validatePlanForm({ ...valid, name: "x".repeat(81) });
  assert.match(tooLong.name ?? "", /maksimal 80/);

  const badPrice = validatePlanForm({ ...valid, price_monthly: "abc" });
  assert.match(badPrice.price_monthly ?? "", /angka/);

  const negative = validatePlanForm({ ...valid, max_offices: "-1" });
  assert.match(negative.max_offices ?? "", /bilangan bulat/);

  const fraction = validatePlanForm({ ...valid, max_assets: "1.5" });
  assert.match(fraction.max_assets ?? "", /bilangan bulat/);

  const empty = validatePlanForm({ ...valid, max_users: " " });
  assert.match(empty.max_users ?? "", /bilangan bulat/);

  assert.equal(hasPlanErrors({ name: "x" }), true);
});

test("buildPlanUpdatePayload parses numbers and trims text", () => {
  const form = planToForm(PLAN);
  const payload = buildPlanUpdatePayload({ ...form, name: "  Pro Plus  ", description: "  " });

  assert.equal(payload.name, "Pro Plus");
  assert.equal(payload.description, null);
  assert.equal(payload.price_monthly, 179000);
  assert.equal(payload.max_offices, 3);
  assert.equal(payload.max_assets, 500);
  assert.equal(payload.max_users, 15);
  assert.equal(payload.export_reports, true);
});

test("buildOverridePayload only sends changed fields", () => {
  assert.deepEqual(buildOverridePayload({}), {});
  assert.deepEqual(
    buildOverridePayload({
      plan_code: "enterprise",
      status: "past_due",
      soft_locked: true,
      extend_days: "30",
    }),
    { plan_code: "enterprise", status: "past_due", soft_locked: true, extend_days: 30 },
  );
  assert.deepEqual(buildOverridePayload({ soft_locked: false }), { soft_locked: false });
  // Out-of-range or non-numeric extensions are dropped instead of failing the form.
  assert.deepEqual(buildOverridePayload({ extend_days: "0" }), {});
  assert.deepEqual(buildOverridePayload({ extend_days: "400" }), {});
  assert.deepEqual(buildOverridePayload({ extend_days: "abc" }), {});
});

test("simulation actions expose labels and descriptions", () => {
  assert.equal(BILLING_SIMULATION_ACTIONS.length, 4);
  assert.match(describeSimulation("advance_to_past_due"), /past_due/);
  assert.match(describeSimulation("renew_period"), /30 hari/);
});
