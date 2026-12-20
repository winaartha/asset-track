import assert from "node:assert/strict";
import { test } from "node:test";

import { DEPRECIATION_DISCLAIMER_FALLBACK } from "../src/lib/depreciation-format.ts";
import {
  buildReportExportUrl,
  buildReportFilterParams,
  countActiveReportFilters,
  EMPTY_REPORT_FILTERS,
  formatReportCellValue,
  friendlyReportErrorMessage,
  isAdvancedReport,
  isReportExportLocked,
  isReportPreviewLocked,
  REPORT_CATALOG,
  reportDisclaimerText,
  reportExportFileName,
  reportExportMimeType,
  validateReportDateFilters,
  type ReportFilters,
} from "../src/lib/report-format.ts";

test("REPORT_CATALOG covers all 10 PRD §22C reports with 4 basic and 6 advanced", () => {
  assert.equal(REPORT_CATALOG.length, 10);

  const basic = REPORT_CATALOG.filter((r) => r.tier === "basic").map(
    (r) => r.type,
  );
  const advanced = REPORT_CATALOG.filter((r) => r.tier === "advanced").map(
    (r) => r.type,
  );

  assert.deepEqual(basic, [
    "all_assets",
    "assets_by_office",
    "asset_conditions",
    "activity_logs",
  ]);
  assert.deepEqual(advanced, [
    "borrowing_history",
    "return_history",
    "physical_movements",
    "lost_or_damaged",
    "depreciation",
    "book_value",
  ]);

  assert.equal(isAdvancedReport("all_assets"), false);
  assert.equal(isAdvancedReport("depreciation"), true);
  assert.equal(isAdvancedReport("borrowing_history"), true);
});

test("entitlement lock helpers gate Free Tier advanced reports and exports", () => {
  assert.equal(isReportPreviewLocked("all_assets", "free"), false);
  assert.equal(isReportPreviewLocked("borrowing_history", "free"), true);
  assert.equal(isReportPreviewLocked("borrowing_history", "pro"), false);
  assert.equal(isReportPreviewLocked("depreciation", "pro", false), true);
  assert.equal(isReportPreviewLocked("depreciation", "free", true), false);

  assert.equal(isReportExportLocked("free"), true);
  assert.equal(isReportExportLocked("pro"), false);
  assert.equal(isReportExportLocked("pro", true, true), true);
  assert.equal(isReportExportLocked("enterprise", true, false), false);
});

test("validateReportDateFilters checks YYYY-MM-DD syntax, calendar validity, and range order", () => {
  assert.equal(
    validateReportDateFilters({
      dateFrom: "2026-01-01",
      dateTo: "2026-12-31",
      asOfDate: "2026-06-30",
    }).valid,
    true,
  );

  const badFormat = validateReportDateFilters({
    dateFrom: "01-01-2026",
    dateTo: "",
    asOfDate: "2026-02-30",
  });
  assert.equal(badFormat.valid, false);
  assert.ok(badFormat.errors.dateFrom);
  assert.ok(badFormat.errors.asOfDate);

  const reversed = validateReportDateFilters({
    dateFrom: "2026-08-10",
    dateTo: "2026-08-01",
    asOfDate: "",
  });
  assert.equal(reversed.valid, false);
  assert.ok(reversed.errors.dateTo);
});

test("buildReportFilterParams includes only filters supported by the selected report", () => {
  const filters: ReportFilters = {
    officeId: "office-1",
    categoryId: "cat-1",
    condition: "damaged",
    operationalStatus: "available",
    borrowingStatus: "overdue",
    returnCondition: "lost",
    dateFrom: "2026-01-01",
    dateTo: "2026-06-30",
    asOfDate: "2026-06-30",
  };

  assert.deepEqual(buildReportFilterParams("all_assets", filters), {
    office_id: "office-1",
    category_id: "cat-1",
    condition: "damaged",
    operational_status: "available",
  });

  assert.deepEqual(buildReportFilterParams("borrowing_history", filters), {
    office_id: "office-1",
    borrowing_status: "overdue",
    date_from: "2026-01-01",
    date_to: "2026-06-30",
  });

  assert.deepEqual(buildReportFilterParams("depreciation", filters), {
    office_id: "office-1",
    category_id: "cat-1",
    as_of_date: "2026-06-30",
  });

  assert.equal(countActiveReportFilters("depreciation", filters), 3);
  assert.equal(countActiveReportFilters("all_assets", EMPTY_REPORT_FILTERS), 0);
});

test("buildReportExportUrl constructs authenticated CSV/PDF URLs with active filters", () => {
  const url = buildReportExportUrl(
    "https://api.assettrack.id/",
    "/api/v1",
    "book_value",
    "pdf",
    {
      ...EMPTY_REPORT_FILTERS,
      officeId: "off-9",
      asOfDate: "2026-06-30",
    },
  );

  assert.equal(
    url,
    "https://api.assettrack.id/api/v1/reports/book_value?format=pdf&office_id=off-9&as_of_date=2026-06-30",
  );
});

test("reportExportFileName and reportExportMimeType produce deterministic download metadata", () => {
  const date = new Date("2026-12-20T09:00:00Z");
  assert.equal(
    reportExportFileName("all_assets", "csv", date),
    "assettrack-all-assets-2026-12-20.csv",
  );
  assert.equal(
    reportExportFileName("book_value", "pdf", date),
    "assettrack-book-value-2026-12-20.pdf",
  );

  assert.deepEqual(reportExportMimeType("csv"), {
    mimeType: "text/csv",
    uti: "public.comma-separated-values-text",
  });
  assert.deepEqual(reportExportMimeType("pdf"), {
    mimeType: "application/pdf",
    uti: "com.adobe.pdf",
  });
});

test("formatReportCellValue, reportDisclaimerText, and friendlyReportErrorMessage handle edge cases", () => {
  assert.equal(formatReportCellValue(null), "—");
  assert.equal(formatReportCellValue(""), "—");
  assert.equal(formatReportCellValue(true), "Ya");
  assert.equal(formatReportCellValue(false), "Tidak");
  assert.equal(formatReportCellValue(42), "42");
  assert.equal(formatReportCellValue("2026-06-15T10:00:00Z"), "15 Jun 2026");

  assert.equal(
    reportDisclaimerText("depreciation", null),
    DEPRECIATION_DISCLAIMER_FALLBACK,
  );
  assert.equal(reportDisclaimerText("all_assets", null), null);
  assert.equal(
    reportDisclaimerText("all_assets", "Catatan khusus"),
    "Catatan khusus",
  );

  assert.match(friendlyReportErrorMessage(403, "Forbidden"), /Pro dan Enterprise/);
  assert.equal(friendlyReportErrorMessage(500, "Server sibuk"), "Server sibuk");
});
