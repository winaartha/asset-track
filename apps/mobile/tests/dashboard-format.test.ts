import assert from "node:assert/strict";
import { test } from "node:test";

import {
  RECENT_ACTIVITIES_PREVIEW_LIMIT,
  activityActionLabel,
  activityDateLabel,
  bucketCount,
  canViewCompanyDashboard,
  companyBookValueModel,
  companyPendingBorrowingModel,
  dashboardQuotaItems,
  defaultDashboardScope,
  officeBookValueModel,
  officeDistributionRows,
  officePendingBorrowingModel,
  visibleRecentActivities,
  type CompanyOfficeBreakdownLike,
  type DashboardQuotaSummaryLike,
} from "../src/lib/dashboard-format.ts";
import { DEPRECIATION_DISCLAIMER_FALLBACK } from "../src/lib/depreciation-format.ts";

test("canViewCompanyDashboard and defaultDashboardScope restrict office roles to Office Dashboard", () => {
  assert.equal(canViewCompanyDashboard("company_owner"), true);
  assert.equal(canViewCompanyDashboard("company_admin"), true);
  assert.equal(canViewCompanyDashboard("office_admin"), false);
  assert.equal(canViewCompanyDashboard("inventory_manager"), false);

  assert.equal(defaultDashboardScope("company_owner"), "company");
  assert.equal(defaultDashboardScope("company_admin"), "company");
  assert.equal(defaultDashboardScope("office_admin"), "office");
  assert.equal(defaultDashboardScope("inventory_manager"), "office");
});

test("bucketCount returns the matching count or 0 for missing buckets", () => {
  const buckets = [
    { key: "available", label: "Tersedia", count: 48 },
    { key: "borrowed", label: "Dipinjam", count: 6 },
    { key: "negative", label: "Invalid", count: -3 },
  ];

  assert.equal(bucketCount(buckets, "available"), 48);
  assert.equal(bucketCount(buckets, "borrowed"), 6);
  assert.equal(bucketCount(buckets, "under_maintenance"), 0);
  assert.equal(bucketCount(buckets, "negative"), 0);
  assert.equal(bucketCount(null, "available"), 0);
});

test("dashboardQuotaItems maps offices, assets, and users into QuotaMeter items", () => {
  const quota: DashboardQuotaSummaryLike = {
    plan_code: "pro",
    plan_name: "Pro",
    soft_locked: false,
    offices_used: 3,
    offices_limit: 5,
    offices_unlimited: false,
    assets_used: 120,
    assets_limit: 100,
    assets_unlimited: false,
    users_used: 12,
    users_limit: null,
    users_unlimited: true,
  };

  const items = dashboardQuotaItems(quota);
  assert.equal(items.length, 3);

  assert.deepEqual(items[0], {
    resource: "offices",
    used: 3,
    limit: 5,
    remaining: 2,
    unlimited: false,
    exceeded: false,
  });

  assert.deepEqual(items[1], {
    resource: "assets",
    used: 120,
    limit: 100,
    remaining: 0,
    unlimited: false,
    exceeded: true,
  });

  assert.deepEqual(items[2], {
    resource: "users",
    used: 12,
    limit: null,
    remaining: null,
    unlimited: true,
    exceeded: false,
  });
});

test("officeDistributionRows sorts descending and computes share and bar widths", () => {
  const offices: CompanyOfficeBreakdownLike[] = [
    {
      office_id: "o-2",
      office_name: "Jakarta Office",
      office_code: "JKT",
      asset_count: 10,
      borrowed_out_count: 1,
      borrowed_in_count: 2,
      total_book_value: "50000000.00",
    },
    {
      office_id: "o-1",
      office_name: "Bali Office",
      office_code: "DPS",
      asset_count: 40,
      borrowed_out_count: 3,
      borrowed_in_count: 0,
      total_book_value: "180000000.00",
    },
    {
      office_id: "o-3",
      office_name: "Surabaya Office",
      office_code: "SBY",
      asset_count: 0,
      borrowed_out_count: 0,
      borrowed_in_count: 0,
      total_book_value: "0.00",
    },
  ];

  const rows = officeDistributionRows(offices, 50);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].officeCode, "DPS");
  assert.equal(rows[0].sharePercent, 80);
  assert.equal(rows[0].barWidthPercent, 100);
  assert.equal(rows[0].bookValueLabel, "Rp180.000.000");

  assert.equal(rows[1].officeCode, "JKT");
  assert.equal(rows[1].sharePercent, 20);
  assert.equal(rows[1].barWidthPercent, 25);

  assert.equal(rows[2].officeCode, "SBY");
  assert.equal(rows[2].sharePercent, 0);
  assert.equal(rows[2].barWidthPercent, 0);
});

test("companyPendingBorrowingModel highlights pending approvals and overdue borrowings", () => {
  const pending = companyPendingBorrowingModel({
    pending_approvals: 2,
    overdue_borrowings: 1,
    active_borrowings: 5,
  });
  assert.equal(pending.badgeLabel, "Pending");
  assert.equal(pending.badgeTone, "warning");
  assert.equal(pending.title, "Butuh Persetujuan (2)");
  assert.match(pending.description, /2 permintaan menunggu persetujuan/);
  assert.match(pending.description, /1 peminjaman melewati jatuh tempo/);

  const overdueOnly = companyPendingBorrowingModel({
    pending_approvals: 0,
    overdue_borrowings: 3,
    active_borrowings: 4,
  });
  assert.equal(overdueOnly.badgeLabel, "Overdue");
  assert.equal(overdueOnly.badgeTone, "danger");

  const clear = companyPendingBorrowingModel({
    pending_approvals: 0,
    overdue_borrowings: 0,
    active_borrowings: 3,
  });
  assert.equal(clear.badgeLabel, "Aman");
  assert.equal(clear.badgeTone, "success");
  assert.match(clear.description, /3 peminjaman aktif/);
});

test("officePendingBorrowingModel combines incoming approvals and return requests", () => {
  const active = officePendingBorrowingModel({
    pending_incoming_borrowings: 2,
    pending_outgoing_borrowings: 1,
    pending_return_requests: 1,
    overdue_borrowings: 0,
  });
  assert.equal(active.pendingCount, 3);
  assert.equal(active.badgeLabel, "Pending");
  assert.equal(active.title, "Butuh Persetujuan (3)");
  assert.match(active.description, /2 permintaan masuk/);
  assert.match(active.description, /1 pengembalian perlu konfirmasi/);

  const clear = officePendingBorrowingModel({
    pending_incoming_borrowings: 0,
    pending_outgoing_borrowings: 0,
    pending_return_requests: 0,
    overdue_borrowings: 0,
  });
  assert.equal(clear.badgeLabel, "Aman");
  assert.equal(clear.totalAttention, 0);
});

test("companyBookValueModel and officeBookValueModel format Rupiah and disclaimer", () => {
  const company = companyBookValueModel({
    total_acquisition_cost: "150000000.00",
    total_accumulated_depreciation: "15000000.00",
    total_book_value: "135000000.00",
    disclaimer: "Disclaimer resmi dari API.",
  });
  assert.deepEqual(company, {
    bookValue: "Rp135.000.000",
    acquisitionCost: "Rp150.000.000",
    accumulatedDepreciation: "-Rp15.000.000",
    disclaimer: "Disclaimer resmi dari API.",
  });

  const office = officeBookValueModel({ total_book_value: "42500000.00" });
  assert.equal(office.bookValue, "Rp42.500.000");
  assert.equal(office.disclaimer, DEPRECIATION_DISCLAIMER_FALLBACK);
});

test("activityActionLabel and activityDateLabel format activity log items", () => {
  assert.equal(activityActionLabel("created"), "Aset Dibuat");
  assert.equal(activityActionLabel("borrowed"), "Dipinjam");
  assert.equal(activityActionLabel("custom_event"), "Custom Event");
  assert.equal(activityActionLabel(""), "Aktivitas");
  assert.equal(activityDateLabel("2026-06-15T08:30:00Z"), "15 Jun 2026");
  assert.equal(activityDateLabel(null), "—");
});

test("visibleRecentActivities shows 4 items by default and expands to all items", () => {
  assert.equal(RECENT_ACTIVITIES_PREVIEW_LIMIT, 4);

  const four = ["a1", "a2", "a3", "a4"];
  assert.deepEqual(visibleRecentActivities(four, false), {
    items: four,
    hasMore: false,
    remainingCount: 0,
  });

  const seven = ["a1", "a2", "a3", "a4", "a5", "a6", "a7"];
  assert.deepEqual(visibleRecentActivities(seven, false), {
    items: ["a1", "a2", "a3", "a4"],
    hasMore: true,
    remainingCount: 3,
  });
  assert.deepEqual(visibleRecentActivities(seven, true), {
    items: seven,
    hasMore: true,
    remainingCount: 3,
  });
});
